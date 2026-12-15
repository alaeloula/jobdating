<?php

namespace App\Http\Requests;

use App\Models\PassageFollowUp;
use App\Services\FollowUps\FollowUpFilters;
use App\Services\FollowUps\FollowUpService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Filtres, tri et page du suivi des passages (T-44 ; plan v1.2, § 2.2). Rôle et permission vérifiés par la route.
 */
class FollowUpRequest extends FormRequest
{
    public const MAX_VALUES = 200;

    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $ids = fn (string $key) => [
            $key => ['nullable', 'array', 'max:'.self::MAX_VALUES],
            "{$key}.*" => ['integer', 'min:1', 'distinct'],
        ];

        return [
            ...$ids('event_ids'),
            ...$ids('opportunity_type_ids'),
            ...$ids('company_ids'),
            ...$ids('filiere_ids'),
            ...$ids('campus_ids'),
            'statuses' => ['nullable', 'array', 'max:3'],
            'statuses.*' => ['string', 'distinct', Rule::in(array_keys(PassageFollowUp::STATUSES))],
            'day_choices' => ['nullable', 'array', 'max:5'],
            'day_choices.*' => ['string', 'distinct', Rule::in(FollowUpFilters::dayChoiceValues())],
            'followup' => ['nullable', Rule::in([FollowUpFilters::YES, FollowUpFilters::NO])],
            'with_comments' => ['nullable', Rule::in([FollowUpFilters::YES, FollowUpFilters::NO])],
            'sort' => ['nullable', Rule::in(FollowUpService::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
            'page' => ['nullable', 'integer', 'min:1', 'max:100000'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            '*.array' => 'Format de filtre invalide.',
            '*.max' => 'Trop de valeurs sélectionnées.',
            '*.*.integer' => 'Identifiant invalide.',
            '*.*.min' => 'Identifiant invalide.',
            '*.*.distinct' => 'Valeur en double.',
            'statuses.*.in' => 'Statut de suivi inconnu.',
            'day_choices.*.in' => 'Choix du jour J inconnu.',
            'followup.in' => 'Valeur invalide pour l’entretien complémentaire.',
            'with_comments.in' => 'Valeur invalide pour les commentaires.',
            'sort.in' => 'Tri non autorisé.',
            'direction.in' => 'Sens de tri invalide.',
            'page.*' => 'Numéro de page invalide.',
        ];
    }

    public function filters(): FollowUpFilters
    {
        return FollowUpFilters::fromValidated($this->validated());
    }
}
