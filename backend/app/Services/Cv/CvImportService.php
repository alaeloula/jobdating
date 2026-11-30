<?php

namespace App\Services\Cv;

use App\Enums\Permission;
use App\Enums\Role;
use App\Jobs\ProcessCvImportBatch;
use App\Models\CvImport;
use App\Models\CvImportResult;
use App\Models\Learner;
use App\Models\User;
use App\Services\Imports\LearnerImportService;
use App\Services\Learners\LearnerFilters;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * Création et lecture des imports de groupe (CV-02 ; plan T-22 v1.2, § 2.5). Sélection figée en
 * identifiants (supprimés exclus) ; 2 000 au plus ; un seul import actif ; création idempotente par
 * `request_key` (même auteur, même demande).
 */
final class CvImportService
{
    private const CREATE_LOCK = 'cv-import-create';

    /**
     * Identifiants des apprenants d'une demande `{ids}` ou `{filters}` (règles de T-12), supprimés exclus.
     *
     * @param  array{ids?: list<int>, filters?: array<string, mixed>}  $request
     * @return list<int>
     */
    public function resolve(array $request, User $viewer): array
    {
        if (isset($request['ids'])) {
            $query = Learner::query()->whereIn('learners.id', $request['ids']);
        } else {
            /** @var array{search?: string, status?: string, cv?: string, campus_id?: int, promotion_id?: int, class_id?: int, filiere_id?: int, competence_id?: int} $filters */
            $filters = $request['filters'] ?? [];
            $query = (new LearnerFilters($filters, $viewer))->query();
        }

        return $query->whereHas('user', fn ($u) => $u->whereNull('deleted_at'))
            ->orderBy('learners.id')->pluck('learners.id')->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    /**
     * @param  array{ids?: list<int>, filters?: array<string, mixed>}  $request
     * @return array{import: CvImport, created: bool}
     */
    public function create(array $request, string $requestKey, User $author): array
    {
        $hash = self::requestHash($request);
        $result = $this->locked(function () use ($request, $requestKey, $author, $hash): array {
            // (1) Clé déjà connue : même auteur et même demande → l'import existant, sélection non recalculée.
            $existing = CvImport::query()->where('request_key', $requestKey)->first();
            if ($existing !== null) {
                if ($existing->user_id !== $author->id || ! hash_equals($existing->request_hash, $hash)) {
                    throw ValidationException::withMessages(['request_key' => ['Cette demande d’import a déjà été utilisée pour une autre sélection.']]);
                }

                return ['import' => $existing, 'created' => false];
            }
            // (2) Un seul import actif.
            if (CvImport::query()->whereIn('status', [CvImport::PENDING, CvImport::PROCESSING])->exists()) {
                throw new CvImportConflict;
            }
            // (3) Sélection figée.
            $ids = $this->resolve($request, $author);
            if ($ids === []) {
                throw ValidationException::withMessages(['selection' => ['Aucun apprenant à importer.']]);
            }
            if (count($ids) > CvImport::MAX_LEARNERS) {
                throw ValidationException::withMessages(['selection' => ['Réduisez la sélection : '.CvImport::MAX_LEARNERS.' apprenants au plus par import.']]);
            }

            $import = CvImport::query()->forceCreate([
                'request_key' => $requestKey,
                'request_hash' => $hash,
                'user_id' => $author->id,
                'user_name' => mb_substr(trim($author->first_name.' '.$author->last_name), 0, 255),
                'status' => CvImport::PENDING,
                'learner_ids' => $ids,
                'total' => count($ids),
                'batch' => 0,
                'batch_state' => CvImport::BATCH_AVAILABLE,
                'created_at' => now(),
            ]);

            return ['import' => $import, 'created' => true];
        });

        if ($result['created']) {
            ProcessCvImportBatch::dispatch($result['import']->id, 0)
                ->onConnection(LearnerImportService::QUEUE_CONNECTION)->onQueue(LearnerImportService::QUEUE);
        }

        return $result;
    }

    /**
     * Compteurs calculés depuis les résultats (reconstructibles).
     *
     * @return array{imported: int, unchanged: int, failed: int, not_processed: int}
     */
    public static function counts(CvImport $import): array
    {
        $rows = CvImportResult::query()->where('cv_import_id', $import->id)
            ->selectRaw('outcome, count(*) as n')->groupBy('outcome')->pluck('n', 'outcome');
        $imported = (int) ($rows['importe'] ?? 0);
        $unchanged = (int) ($rows['inchange'] ?? 0);
        $failed = (int) ($rows['echec'] ?? 0);

        return [
            'imported' => $imported,
            'unchanged' => $unchanged,
            'failed' => $failed,
            'not_processed' => max(0, $import->total - $imported - $unchanged - $failed),
        ];
    }

    /** L'auteur peut-il encore lancer des imports (supprimé, désactivé ou sans `cv.upload` → non) ? */
    public static function authorAllowed(?User $author): bool
    {
        return $author !== null && ! $author->trashed() && ! $author->isDeactivated()
            && in_array($author->currentRole(), [Role::Administrateur, Role::Cme], true)
            && $author->can(Permission::CvUpload->value);
    }

    /**
     * @param  array{ids?: list<int>, filters?: array<string, mixed>}  $request
     */
    public static function requestHash(array $request): string
    {
        if (isset($request['ids'])) {
            $ids = array_values(array_unique(array_map('intval', $request['ids'])));
            sort($ids);
            $normalized = ['ids' => $ids];
        } else {
            $filters = $request['filters'] ?? [];
            ksort($filters);
            $normalized = ['filters' => $filters];
        }

        return hash('sha256', (string) json_encode($normalized));
    }

    /**
     * Verrou MySQL nommé, efficace même sur une table vide (contre-revue, précision).
     *
     * @template T
     *
     * @param  callable(): T  $operation
     * @return T
     */
    private function locked(callable $operation): mixed
    {
        if ((int) DB::selectOne('select get_lock(?, 10) as acquired', [self::CREATE_LOCK])?->acquired !== 1) {
            throw new RuntimeException('Verrou de création d’import indisponible.');
        }
        try {
            return $operation();
        } finally {
            DB::selectOne('select release_lock(?) as released', [self::CREATE_LOCK]);
        }
    }
}
