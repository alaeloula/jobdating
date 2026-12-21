<?php

namespace App\Services\Audit;

use App\Enums\AuditCategory;
use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * Filtres du journal d'audit (TRA-01) : UNE seule définition pour l'écran (paginé) et l'export
 * (plan T-61 v1.4, § 2.2). Tri fixe : date décroissante, puis identifiant décroissant.
 */
final class AuditLogQuery
{
    /**
     * @param  array<string, mixed>  $filters  paramètres VALIDÉS par `AuditLogIndexRequest`
     * @return Builder<AuditLog>
     */
    public static function build(array $filters): Builder
    {
        return AuditLog::query()
            ->when($filters['category'] ?? null, fn ($q, $c) => $q->where('category', $c))
            ->when($filters['user_id'] ?? null, fn ($q, $id) => $q->where('user_id', $id))
            ->when($filters['from'] ?? null, fn ($q, $d) => $q->where('created_at', '>=', Carbon::parse($d)->startOfDay()))
            ->when($filters['to'] ?? null, fn ($q, $d) => $q->where('created_at', '<=', Carbon::parse($d)->endOfDay()))
            ->when($filters['subject_type'] ?? null, fn ($q, $t) => $q->where('subject_type', $t)->where('subject_id', $filters['subject_id']))
            ->orderByDesc('created_at')
            ->orderByDesc('id');
    }

    /**
     * Résumé lisible des filtres (mentions et journal des exports).
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{label: string, values: list<string>}>
     */
    public static function summary(array $filters): array
    {
        $parts = [];
        if (! empty($filters['category'])) {
            $category = AuditCategory::tryFrom((string) $filters['category']);
            $parts[] = ['label' => 'Catégorie', 'values' => [$category?->label() ?? (string) $filters['category']]];
        }
        if (! empty($filters['user_id'])) {
            $label = AuditLog::query()->where('user_id', $filters['user_id'])->max('actor_label');
            $parts[] = ['label' => 'Auteur', 'values' => [is_string($label) && $label !== '' ? $label : 'Compte n° '.$filters['user_id']]];
        }
        if (! empty($filters['from'])) {
            $parts[] = ['label' => 'Du', 'values' => [Carbon::parse((string) $filters['from'])->format('d/m/Y')]];
        }
        if (! empty($filters['to'])) {
            $parts[] = ['label' => 'Au', 'values' => [Carbon::parse((string) $filters['to'])->format('d/m/Y')]];
        }
        if (! empty($filters['subject_type'])) {
            $parts[] = ['label' => 'Élément', 'values' => [$filters['subject_type'].' n° '.$filters['subject_id']]];
        }

        return $parts;
    }
}
