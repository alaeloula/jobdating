<?php

namespace App\Http\Controllers;

use App\Enums\EvaluationTagType;
use App\Http\Resources\EvaluationResource;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\OpportunityType;
use App\Models\User;
use App\Services\Companies\CompanyLearnerScope;
use App\Services\Evaluations\EvaluationService;
use App\Services\Evaluations\OutdatedClientException;
use App\Services\Evaluations\RecruiterService;
use App\Services\Evaluations\RecruiterView;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Grille d'évaluation et recruteurs de l'entreprise connectée (ENT-05, plan T-31 v1.2, § 2.5). L'entreprise
 * et l'événement sont TOUJOURS déduits du compte ; tout autre champ reçu est ignoré.
 */
class MyEvaluationController extends Controller
{
    public function __construct(
        private readonly EvaluationService $evaluations,
        private readonly RecruiterService $recruiters,
        private readonly CompanyLearnerScope $scope,
    ) {}

    /** Sauvegarde automatique d'une ou plusieurs rubriques (valeurs absolues). */
    public function save(Request $request, int $id): JsonResponse
    {
        // Ancien format (page ouverte avant T-65) : refusé avant toute validation, lecture ou écriture (plan § 2.5).
        if ($request->exists('opportunity_ids')) {
            throw new OutdatedClientException;
        }
        $levels = ['sometimes', 'nullable', 'integer'];
        $ids = ['sometimes', 'array', 'max:50'];
        $data = $request->validate([
            'save_id' => ['required', 'uuid'],
            'outcome' => ['sometimes', 'nullable', 'string', Rule::in(array_keys(Evaluation::OUTCOMES))],
            'level_technical' => $levels, 'level_communication' => $levels, 'level_motivation' => $levels, 'level_fit' => $levels,
            'comment' => ['sometimes', 'nullable', 'string', 'max:'.Evaluation::COMMENT_MAX],
            'opportunity_id' => ['sometimes', 'nullable', 'integer'],
            'opportunity_other' => ['sometimes', 'nullable', 'string', 'max:'.Evaluation::OPPORTUNITY_OTHER_MAX],
            'strength_ids' => $ids, 'strength_ids.*' => ['integer', 'distinct'],
            'improvement_ids' => $ids, 'improvement_ids.*' => ['integer', 'distinct'],
            'followup_requested' => ['sometimes', 'boolean'],
            'recruiter_id' => ['sometimes', 'nullable', 'integer'],
        ]);
        $changes = array_intersect_key($data, array_flip(EvaluationService::FIELDS));
        abort_if($changes === [], 422, 'Aucune rubrique à enregistrer.');

        $result = $this->evaluations->save($this->actor($request), $id, strtolower((string) $data['save_id']), $changes);
        $evaluation = $result['evaluation'];

        return response()->json([
            'data' => $evaluation === null ? null : (new EvaluationResource($evaluation->fresh() ?? $evaluation))->resolve($request),
            'saved_at' => now()->toIso8601String(),
            'replayed' => $result['replayed'],
        ]);
    }

    /** Valeurs proposées : référentiels ACTIFS (ordre CME), recruteurs de l'entreprise, dernier recruteur choisi. */
    public function options(Request $request): JsonResponse
    {
        $company = $this->scope->company($this->actor($request));
        abort_if($company === null, 403);
        abort_if($this->scope->context($company) === null, 404);

        $item = fn (OpportunityType|EvaluationTag $m) => ['id' => $m->id, 'label' => $m->label];
        $tags = fn (EvaluationTagType $type) => EvaluationTag::query()->where('type', $type->value)->where('active', true)
            ->orderBy('position')->orderBy('id')->get()->map($item)->values()->all();

        return response()->json(['data' => [
            'opportunities' => OpportunityType::query()->where('active', true)->orderBy('position')->orderBy('id')->get()
                ->map(fn (OpportunityType $o) => $item($o) + ['is_other' => $o->isOther()])->values()->all(),
            'strengths' => $tags(EvaluationTagType::Strength),
            'improvements' => $tags(EvaluationTagType::Improvement),
            'recruiters' => CompanyRecruiter::query()->where('company_id', $company->id)
                ->orderByRaw('COALESCE(name, email, phone, job_title)')->orderBy('id')->get()
                ->map(fn (CompanyRecruiter $r) => RecruiterView::of($r))->values()->all(),
            'last_recruiter_id' => $company->last_recruiter_id,
        ]]);
    }

    public function addRecruiter(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:150'],
            'email' => ['nullable', 'string', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'job_title' => ['nullable', 'string', 'max:150'],
        ]);
        $recruiter = $this->recruiters->create($this->actor($request), $data);

        return response()->json(['data' => RecruiterView::of($recruiter)], 201);
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
