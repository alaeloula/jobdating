<?php

namespace App\Services\Evaluations;

use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\OpportunityType;

/**
 * Valeurs lisibles d'une rubrique pour le journal d'audit (RG-EVA-06) : libellés plutôt qu'identifiants,
 * ensembles triés (un ordre différent n'est jamais une modification).
 */
final class EvaluationLabels
{
    public function describe(string $field, mixed $value): mixed
    {
        return match (true) {
            $value === null || $value === [] => null,
            $field === 'outcome' => Evaluation::OUTCOMES[$value] ?? $value,
            array_key_exists($field, Evaluation::CRITERIA) => $value.' – '.(Evaluation::CRITERIA[$field][1][$value] ?? '?'),
            $field === 'followup_requested' => $value ? 'Oui' : 'Non',
            $field === 'recruiter_id' => CompanyRecruiter::query()->whereKey($value)->value('name'),
            $field === 'opportunity_ids' => OpportunityType::query()->whereIn('id', $value)->orderBy('label')->pluck('label')->all(),
            $field === 'strength_ids', $field === 'improvement_ids' => EvaluationTag::query()->whereIn('id', $value)->orderBy('label')->pluck('label')->all(),
            default => $value,
        };
    }
}
