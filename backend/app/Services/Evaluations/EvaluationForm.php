<?php

namespace App\Services\Evaluations;

use App\Enums\EvaluationTagType;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\OpportunityType;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Forme de la grille, commune à l'entreprise (T-31) et à l'administrateur (T-43) : contrôle des champs reçus et
 * valeurs proposées. Les règles métier restent dans `EvaluationService`.
 */
final class EvaluationForm
{
    /**
     * @return array{save_id: string, changes: array<string, mixed>}
     */
    public static function validated(Request $request): array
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

        return ['save_id' => strtolower((string) $data['save_id']), 'changes' => $changes];
    }

    /**
     * Référentiels ACTIFS (ordre CME), recruteurs de l'entreprise, dernier recruteur choisi.
     *
     * @return array<string, mixed>
     */
    public static function options(Company $company): array
    {
        $item = fn (OpportunityType|EvaluationTag $m) => ['id' => $m->id, 'label' => $m->label];
        $tags = fn (EvaluationTagType $type) => EvaluationTag::query()->where('type', $type->value)->where('active', true)
            ->orderBy('position')->orderBy('id')->get()->map($item)->values()->all();

        return [
            'opportunities' => OpportunityType::query()->where('active', true)->orderBy('position')->orderBy('id')->get()
                ->map(fn (OpportunityType $o) => $item($o) + ['is_other' => $o->isOther()])->values()->all(),
            'strengths' => $tags(EvaluationTagType::Strength),
            'improvements' => $tags(EvaluationTagType::Improvement),
            'recruiters' => CompanyRecruiter::query()->where('company_id', $company->id)
                ->orderByRaw('COALESCE(name, email, phone, job_title)')->orderBy('id')->get()
                ->map(fn (CompanyRecruiter $r) => RecruiterView::of($r))->values()->all(),
            'last_recruiter_id' => $company->last_recruiter_id,
        ];
    }
}
