<?php

namespace App\Services\Cv;

use App\Enums\AuditAction;
use App\Jobs\ProcessCvImportBatch;
use App\Models\CvImport;
use App\Models\Learner;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Imports\LearnerImportService;
use App\Support\PrivateTemp;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Traitement d'UN paquet d'un import de groupe (plan T-22 v1.2, § 2.5). Pas de reprise (décision 12) :
 * un arrêt laisse l'import au nettoyage, qui le passe en échec avec rapport partiel.
 *
 * 0. interrupteur relu ; 1. réservation exclusive du paquet ; 2. auteur relu ; 3. appel du lot et
 * réconciliation ; 4. un résultat UNIQUE par apprenant, sous la garde ; 5. avancement ou fin, sous la
 * garde ; 6. indisponibilité → échec de l'import. Fichiers temporaires propres à la tâche.
 */
final class CvImportRunner
{
    public const REASON_MISSING = 'Aucun CV validé sur la plateforme CME ou apprenant introuvable';

    public const REASON_INCOMPLETE = 'Réponse incomplète de la plateforme CME';

    public const REASON_INCOHERENT = 'Réponse incohérente de la plateforme CME';

    public const REASON_DELETED = 'Apprenant supprimé';

    public const REASON_CONCURRENT = 'Opération concurrente sur ce CV, relancez l’import';

    public const ABANDONED = 'Import interrompu';

    public const AUTHOR_FORBIDDEN = 'Auteur sans droits';

    public function __construct(
        private readonly CmeCvClient $client,
        private readonly CmeZipReader $reader,
        private readonly CvService $cvs,
        private readonly AuditLogger $audit,
    ) {}

    public function runBatch(int $importId, int $batch): void
    {
        // 0. Interrupteur (contre-revue, N3) : rien n'est envoyé si l'import n'est plus activé.
        if (! (bool) config('services.cme_cv.enabled')) {
            $this->failActive($importId, CmeUnavailable::REASONS[CmeUnavailable::DISABLED]);

            return;
        }

        // 1. Réservation exclusive : un second message du même paquet ne peut pas réussir (N1).
        $reservation = (string) Str::uuid();
        $claimed = CvImport::query()->whereKey($importId)->where('batch', $batch)
            ->where('batch_state', CvImport::BATCH_AVAILABLE)
            ->whereIn('status', [CvImport::PENDING, CvImport::PROCESSING])
            ->update(['status' => CvImport::PROCESSING, 'batch_state' => CvImport::BATCH_RESERVED, 'reservation' => $reservation, 'progress_at' => now()]);
        if ($claimed !== 1) {
            return;
        }
        $import = CvImport::query()->findOrFail($importId);
        if ($import->started_at === null) {
            CvImport::query()->whereKey($importId)->update(['started_at' => now()]);
        }
        $guard = new DbCvImportGuard($importId, $batch, $reservation);

        // 2. Auteur relu.
        $author = User::withTrashed()->find($import->user_id);
        if (! CvImportService::authorAllowed($author)) {
            $this->failOwned($guard, self::AUTHOR_FORBIDDEN);

            return;
        }
        /** @var User $author */
        try {
            $this->processBatch($import, $batch, $author, $guard);
        } catch (CvImportStopped) {
            return;
        } catch (CmeUnavailable $e) {
            $this->failOwned($guard, $e->getMessage());

            return;
        }

        $this->advance($import, $batch, $guard);
    }

    /**
     * Imports sans progression depuis `STALE_MINUTES` → échec « Import interrompu » (nettoyage). Même
     * condition pour la sélection et la mise à jour : un import qui vient de progresser n'est pas
     * arrêté ; seule la ligne `cv_imports` est touchée (aucun verrou de compte, fiche ou CV).
     */
    public function abandonStale(): int
    {
        $limit = now()->subMinutes(self::STALE_MINUTES);
        $stale = fn ($q) => $q->whereIn('status', [CvImport::PENDING, CvImport::PROCESSING])
            ->whereRaw('coalesce(progress_at, created_at) < ?', [$limit]);
        $count = 0;
        foreach (CvImport::query()->where($stale)->pluck('id') as $id) {
            $changed = CvImport::query()->whereKey($id)->where($stale)
                ->update(['status' => CvImport::FAILED, 'error' => self::ABANDONED, 'reservation' => null, 'finished_at' => now()]);
            if ($changed === 1) {
                $count++;
                $this->auditFailure(CvImport::query()->findOrFail($id));
            }
        }

        return $count;
    }

    public const STALE_MINUTES = 15;

    private function processBatch(CvImport $import, int $batch, User $author, DbCvImportGuard $guard): void
    {
        $ids = array_slice($import->learner_ids, $batch * CvImport::BATCH_SIZE, CvImport::BATCH_SIZE);
        $learners = Learner::query()->with('user')->whereIn('id', $ids)->get()->keyBy('id');

        /** @var array<string, Learner> $sendable */
        $sendable = [];
        $students = [];
        foreach ($ids as $id) {
            $learner = $learners->get($id);
            if ($learner === null) {
                continue;
            }
            if ($learner->user->trashed()) {
                $this->fail($learner, self::REASON_DELETED, $author, $guard);

                continue;
            }
            $key = CmeZipReader::key($learner->cnie, $learner->user->email ?? '');
            if (isset($sendable[$key])) {
                $this->fail($learner, self::REASON_INCOHERENT, $author, $guard);

                continue;
            }
            $sendable[$key] = $learner;
            $students[] = ['cnie' => $learner->cnie, 'email' => (string) $learner->user->email];
        }
        if ($sendable === []) {
            return;
        }

        PrivateTemp::run(function (string $dir) use ($students, $sendable, $author, $guard): void {
            try {
                $zip = $this->client->fetchMany($students, $dir);
            } catch (CmeUnavailable $e) {
                if ($e->reasonCode !== CmeUnavailable::TOO_LARGE) {
                    throw $e;
                }
                // Revue Codex T-22, constat 1 : dépassement détecté PENDANT la réception → chaque apprenant
                // du paquet en échec, puis avancement normal (décision 13). Les autres erreurs arrêtent l'import.
                foreach ($sendable as $learner) {
                    $this->fail($learner, $e->getMessage(), $author, $guard);
                }

                return;
            }
            if ($zip === null) {
                // 404 du contrat : personne ne correspond, tous absents, sans nouvel essai (constat 6).
                foreach ($sendable as $learner) {
                    $this->fail($learner, self::REASON_MISSING, $author, $guard);
                }

                return;
            }
            try {
                $map = $this->reader->reconcile($zip, array_keys($sendable));
            } catch (CmeUnavailable $e) {
                // Réponse incohérente ou trop volumineuse : chaque apprenant du paquet en échec,
                // AUCUNE adoption, et l'import continue (décision 13 ; constat 2).
                $reason = $e->reasonCode === CmeUnavailable::TOO_LARGE ? $e->getMessage() : self::REASON_INCOHERENT;
                foreach ($sendable as $learner) {
                    $this->fail($learner, $reason, $author, $guard);
                }

                return;
            }
            foreach ($sendable as $key => $learner) {
                if (! array_key_exists($key, $map)) {
                    $this->fail($learner, self::REASON_INCOMPLETE, $author, $guard);

                    continue;
                }
                if ($map[$key] === null) {
                    $this->fail($learner, self::REASON_MISSING, $author, $guard);

                    continue;
                }
                try {
                    $pdf = $this->reader->read($zip, $map[$key]);
                } catch (CmeUnavailable) {
                    $this->fail($learner, CvService::REASON_INVALID, $author, $guard);

                    continue;
                }
                try {
                    $this->cvs->import($learner, $pdf, $author, $guard);
                } catch (CvRuleException $e) {
                    $this->fail($learner, $e->errorCode === 'learner_deleted' ? self::REASON_DELETED : self::REASON_CONCURRENT, $author, $guard);
                }
            }
        });
    }

    private function fail(Learner $learner, string $reason, User $author, CvImportGuard $guard): void
    {
        $this->cvs->recordImportFailure($learner, $reason, $author, $guard);
    }

    /** 5. Avancement sous la garde : paquet suivant rendu disponible, ou fin de l'import (une seule fois). */
    private function advance(CvImport $import, int $batch, DbCvImportGuard $guard): void
    {
        $last = ($batch + 1) * CvImport::BATCH_SIZE >= $import->total;
        DB::transaction(function () use ($guard, $batch, $last): void {
            $locked = $guard->lockOwned();
            $locked->forceFill($last
                ? ['status' => CvImport::DONE, 'batch_state' => CvImport::BATCH_AVAILABLE, 'reservation' => null, 'progress_at' => now(), 'finished_at' => now()]
                : ['batch' => $batch + 1, 'batch_state' => CvImport::BATCH_AVAILABLE, 'reservation' => null, 'progress_at' => now()])->save();
        }, 1);

        $fresh = CvImport::query()->findOrFail($import->id);
        if ($last) {
            $this->audit->record(AuditAction::CvImportCompleted, null, new: CvImportService::counts($fresh) + ['total' => $fresh->total], actor: User::query()->find($fresh->user_id));

            return;
        }
        ProcessCvImportBatch::dispatch($import->id, $batch + 1)
            ->onConnection(LearnerImportService::QUEUE_CONNECTION)->onQueue(LearnerImportService::QUEUE);
    }

    /** 6. Échec par la tâche qui détient la réservation (pas par une tâche périmée). */
    private function failOwned(DbCvImportGuard $guard, string $reason): void
    {
        $done = DB::transaction(function () use ($guard, $reason): ?CvImport {
            try {
                $locked = $guard->lockOwned();
            } catch (CvImportStopped) {
                return null;
            }
            $locked->forceFill(['status' => CvImport::FAILED, 'error' => mb_substr($reason, 0, 255), 'reservation' => null, 'finished_at' => now()])->save();

            return $locked;
        }, 1);
        if ($done !== null) {
            $this->auditFailure($done);
        }
    }

    private function failActive(int $importId, string $reason): int
    {
        $changed = CvImport::query()->whereKey($importId)->whereIn('status', [CvImport::PENDING, CvImport::PROCESSING])
            ->update(['status' => CvImport::FAILED, 'error' => mb_substr($reason, 0, 255), 'reservation' => null, 'finished_at' => now()]);
        if ($changed === 1) {
            $this->auditFailure(CvImport::query()->findOrFail($importId));
        }

        return $changed;
    }

    private function auditFailure(CvImport $import): void
    {
        $this->audit->record(AuditAction::CvImportFailed, null, new: CvImportService::counts($import) + ['motif' => (string) $import->error], actor: User::query()->find($import->user_id));
    }
}
