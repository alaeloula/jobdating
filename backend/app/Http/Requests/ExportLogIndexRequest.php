<?php

namespace App\Http\Requests;

use App\Models\ExportLog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Filtres du journal des exports (TRA-02 ; plan T-61 v1.4, décision 5) : auteur, type, dates. Pagination
 * bornée (EXI-SEC-06) ; tri fixe par date décroissante.
 */
class ExportLogIndexRequest extends FormRequest
{
    public const MAX_PER_PAGE = 100;

    public function authorize(): bool
    {
        return true; // Droit vérifié par le middleware permission:audit.view.
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'user_id' => ['nullable', 'integer', 'min:1'],
            'type' => ['nullable', Rule::in(array_keys(ExportLog::TYPES))],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:'.self::MAX_PER_PAGE],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'type.*' => 'Type d’export inconnu.',
            'to.after_or_equal' => 'La date de fin doit suivre la date de début.',
            'from.*' => 'Date de début invalide (format AAAA-MM-JJ).',
            'to.*' => 'Date de fin invalide (format AAAA-MM-JJ).',
            'per_page.max' => 'Au plus '.self::MAX_PER_PAGE.' lignes par page.',
            'per_page.*' => 'Nombre de lignes par page invalide.',
            'page.*' => 'Numéro de page invalide.',
            'user_id.*' => 'Auteur invalide.',
        ];
    }
}
