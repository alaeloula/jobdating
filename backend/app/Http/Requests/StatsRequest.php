<?php

namespace App\Http\Requests;

use App\Models\Passage;
use App\Services\Stats\StatsFilters;
use App\Services\Stats\StatsService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Paramètres des statistiques (STAT-04 ; plan T-60 v1.2, § 2.3). Mêmes règles pour toutes les vues et pour
 * l'export de T-61. Aucun paramètre n'élargit le périmètre (RG-FIL-04) : le rôle est vérifié par la route.
 */
class StatsRequest extends FormRequest
{
    public const MAX_VALUES = 200;

    public function authorize(): bool
    {
        return true; // Rôle et permission vérifiés par les middlewares de la route.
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
            ...$ids('company_ids'),
            ...$ids('learner_ids'),
            ...$ids('filiere_ids'),
            ...$ids('campus_ids'),
            ...$ids('class_ids'),
            ...$ids('opportunity_ids'),
            'outcomes' => ['nullable', 'array', 'max:4'],
            'outcomes.*' => ['string', 'distinct', Rule::in(StatsFilters::outcomeValues())],
            'statuses' => ['nullable', 'array', 'max:2'],
            'statuses.*' => ['string', 'distinct', Rule::in([Passage::TO_EVALUATE, Passage::EVALUATED])],
            'quick' => ['nullable', 'string', Rule::in(array_keys(StatsFilters::QUICKS))],
            'sort' => ['nullable', 'string', Rule::in(array_values(array_unique([...StatsService::COMPANY_SORTS, ...StatsService::LEARNER_SORTS])))],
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
            'outcomes.*.in' => 'Suite envisagée inconnue.',
            'statuses.*.in' => 'Statut inconnu.',
            'quick.in' => 'Raccourci inconnu.',
            'sort.in' => 'Tri non autorisé.',
            'direction.in' => 'Sens de tri invalide.',
            'page.*' => 'Numéro de page invalide.',
        ];
    }

    public function filters(): StatsFilters
    {
        return StatsFilters::fromValidated($this->validated());
    }
}
