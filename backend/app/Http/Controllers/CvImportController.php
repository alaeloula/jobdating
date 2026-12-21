<?php

namespace App\Http\Controllers;

use App\Enums\Role;
use App\Models\CvHistoryEntry;
use App\Models\CvImport;
use App\Models\CvImportResult;
use App\Models\Learner;
use App\Models\User;
use App\Services\Cv\CmeCvClient;
use App\Services\Cv\CmeUnavailable;
use App\Services\Cv\CvImportConflict;
use App\Services\Cv\CvImportRunner;
use App\Services\Cv\CvImportService;
use App\Services\Cv\CvRuleException;
use App\Services\Cv\CvService;
use App\Services\Learners\LearnerFilters;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Import du CV depuis la plateforme CME (CV-02 ; plan T-22 v1.2). Administrateur et CME (`cv.upload`).
 * Interrupteur désactivé (décision 11) : les LANCEMENTS répondent 503 `cme_disabled`, les rapports
 * restent lisibles avec `enabled: false`. Aucune réponse ne contient la CNIE, l'e-mail, le jeton ni un
 * contenu renvoyé par la plateforme.
 */
class CvImportController extends Controller
{
    private const REPORT_PER_PAGE = 20;

    public function __construct(private readonly CvImportService $imports, private readonly CvService $cvs) {}

    /** Import immédiat d'un apprenant (décision 2). */
    public function importOne(Request $request, int $id, CmeCvClient $client): JsonResponse
    {
        $actor = $this->actor($request);
        $learner = Learner::query()->with('user')->findOrFail($id);
        $isAdmin = $actor->currentRole() === Role::Administrateur;
        abort_if($learner->user->trashed() && ! $isAdmin, 404);
        if ($learner->user->trashed()) {
            return $this->refusal(CvRuleException::learnerDeleted()->getMessage(), 'learner_deleted', 409);
        }
        if (! self::enabled()) {
            return $this->disabled();
        }

        try {
            $pdf = $client->fetchOne($learner->cnie, (string) $learner->user->email);
        } catch (CmeUnavailable $e) {
            return $this->unavailable($e);
        }
        try {
            if ($pdf === null) {
                $this->cvs->recordImportFailure($learner, CvImportRunner::REASON_MISSING, $actor);

                return response()->json(['status' => 'missing', 'data' => null]);
            }
            $result = $this->cvs->import($learner, $pdf, $actor);
        } catch (CvRuleException $e) {
            if ($e->errorCode === 'learner_deleted' && ! $isAdmin) {
                abort(404);
            }

            return $this->refusal($e->getMessage(), $e->errorCode, $e->status);
        }

        return response()->json([
            'status' => $result['status'],
            'data' => $result['document'] === null ? null : CvController::state($result['document']),
        ]);
    }

    /** Nombre d'apprenants qu'importerait une demande (confirmation, comptage serveur). */
    public function count(Request $request): JsonResponse
    {
        if (! self::enabled()) {
            return $this->disabled();
        }

        return response()->json(['data' => ['count' => count($this->imports->resolve($this->selection($request), $this->actor($request)))]]);
    }

    public function store(Request $request): JsonResponse
    {
        if (! self::enabled()) {
            return $this->disabled();
        }
        $request->validate(['request_key' => ['required', 'uuid']]);
        try {
            $result = $this->imports->create($this->selection($request), (string) $request->input('request_key'), $this->actor($request));
        } catch (CvImportConflict $e) {
            return $this->refusal($e->getMessage(), 'import_running', 409);
        }

        return response()->json(['data' => $this->present($result['import'])], $result['created'] ? 201 : 200);
    }

    public function latest(): JsonResponse
    {
        $import = CvImport::query()->latest('id')->first();

        return response()->json(['data' => $import === null ? null : $this->present($import), 'enabled' => self::enabled()]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $import = CvImport::query()->findOrFail($id);
        $failures = CvImportResult::query()->where('cv_import_id', $import->id)->where('outcome', CvHistoryEntry::IMPORT_FAILED)
            ->with('learner.user')->orderBy('id')
            ->paginate(self::REPORT_PER_PAGE, page: max(1, (int) $request->query('page', '1')));

        return response()->json([
            'data' => $this->present($import),
            'enabled' => self::enabled(),
            'failures' => $failures->getCollection()->map(fn (CvImportResult $r) => [
                'learner_id' => $r->learner_id,
                'name' => trim(($r->learner?->user->first_name ?? '').' '.($r->learner?->user->last_name ?? '')),
                'reason' => $r->reason,
            ])->values(),
            'meta' => ['current_page' => $failures->currentPage(), 'last_page' => $failures->lastPage(), 'total' => $failures->total()],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function present(CvImport $import): array
    {
        return [
            'id' => $import->id,
            'status' => $import->status,
            'error' => $import->error,
            'total' => $import->total,
            'counts' => CvImportService::counts($import),
            'author' => $import->user_name,
            'created_at' => $import->created_at->toIso8601String(),
            'finished_at' => $import->finished_at?->toIso8601String(),
        ];
    }

    /**
     * `{ids}` OU `{filters}` (mêmes filtres que la liste des apprenants, T-12).
     *
     * @return array{ids?: list<int>, filters?: array<string, mixed>}
     */
    private function selection(Request $request): array
    {
        $statuses = $this->actor($request)->currentRole() === Role::Administrateur ? LearnerFilters::STATUSES : ['actif', 'desactive'];
        $data = $request->validate([
            'ids' => ['required_without:filters', 'prohibits:filters', 'array', 'max:'.CvImport::MAX_LEARNERS],
            'ids.*' => ['integer'],
            'filters' => ['required_without:ids', 'array'],
            'filters.search' => ['nullable', 'string', 'max:100'],
            'filters.status' => ['nullable', Rule::in($statuses)],
            'filters.cv' => ['nullable', Rule::in(LearnerFilters::CV_STATES)],
            'filters.campus_id' => ['nullable', 'integer'],
            'filters.promotion_id' => ['nullable', 'integer'],
            'filters.class_id' => ['nullable', 'integer'],
            'filters.filiere_id' => ['nullable', 'integer'],
            'filters.competence_id' => ['nullable', 'integer'],
        ], [
            'ids.required_without' => 'Choisissez des apprenants ou un filtre.',
            'ids.max' => 'Réduisez la sélection : '.CvImport::MAX_LEARNERS.' apprenants au plus par import.',
        ]);
        if (isset($data['ids'])) {
            return ['ids' => array_values(array_map('intval', $data['ids']))];
        }
        $filters = [];
        foreach (['search', 'status', 'cv'] as $key) {
            if (isset($data['filters'][$key]) && $data['filters'][$key] !== '') {
                $filters[$key] = (string) $data['filters'][$key];
            }
        }
        foreach (['campus_id', 'promotion_id', 'class_id', 'filiere_id', 'competence_id'] as $key) {
            if (isset($data['filters'][$key])) {
                $filters[$key] = (int) $data['filters'][$key];
            }
        }

        return ['filters' => $filters];
    }

    private static function enabled(): bool
    {
        return (bool) config('services.cme_cv.enabled');
    }

    private function disabled(): JsonResponse
    {
        return $this->refusal(CmeUnavailable::REASONS[CmeUnavailable::DISABLED], 'cme_disabled', 503);
    }

    private function unavailable(CmeUnavailable $e): JsonResponse
    {
        $code = $e->reasonCode === CmeUnavailable::DISABLED ? 'cme_disabled' : 'cme_unavailable';
        $message = in_array($e->reasonCode, [CmeUnavailable::DISABLED, CmeUnavailable::NOT_CONFIGURED], true)
            ? $e->getMessage() : CmeUnavailable::REASONS[CmeUnavailable::UNAVAILABLE];

        return $this->refusal($message, $code, 503);
    }

    private function refusal(string $message, string $code, int $status): JsonResponse
    {
        return response()->json(['message' => $message, 'code' => $code], $status);
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
