<?php

namespace App\Services\Stats;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Sélection « par apprenant » (STAT-03 ; plan T-60 v1.2, § 2.2) : UN calcul, deux sorties.
 * `page(n)` pour l'écran (50 lignes) ; `all()` pour l'export de T-61 (toutes les lignes de la sélection,
 * jamais seulement la page affichée). Tri stable, départage par identifiant.
 */
final class LearnerSelection
{
    public const PAGE_SIZE = 50;

    public function __construct(
        private readonly Builder $rows,
        private readonly Builder $withoutQuick,
        public readonly string $sort,
        public readonly string $direction,
    ) {}

    /** @return array{data: list<array<string, mixed>>, page: int, per_page: int, total: int, last_page: int} */
    public function page(int $page): array
    {
        $total = (clone $this->rows)->count();
        $last = max(1, (int) ceil($total / self::PAGE_SIZE));
        $page = min(max(1, $page), $last);
        $data = $this->sorted()->offset(($page - 1) * self::PAGE_SIZE)->limit(self::PAGE_SIZE)->get()
            ->map(fn (object $row) => StatsService::learnerRow($row))->all();

        return ['data' => $data, 'page' => $page, 'per_page' => self::PAGE_SIZE, 'total' => $total, 'last_page' => $last];
    }

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        return $this->sorted()->get()->map(fn (object $row) => StatsService::learnerRow($row))->all();
    }

    /**
     * Nombres des raccourcis, calculés sur la sélection SANS raccourci (passages filtrés, avant pagination).
     *
     * @return array{all: int, sans_passage: int, retenus: int}
     */
    public function quickCounts(): array
    {
        $counts = DB::query()->fromSub(clone $this->withoutQuick, 's')
            ->selectRaw('COUNT(*) AS total, SUM(s.passages = 0) AS none, SUM(s.retained_by > 0) AS retained')->first();

        return [
            'all' => (int) ($counts->total ?? 0),
            StatsFilters::QUICK_NO_PASSAGE => (int) ($counts->none ?? 0),
            StatsFilters::QUICK_RETAINED => (int) ($counts->retained ?? 0),
        ];
    }

    private function sorted(): Builder
    {
        $q = clone $this->rows;
        $d = $this->direction;
        match ($this->sort) {
            'passages' => $q->orderBy('passages', $d),
            'companies' => $q->orderBy('companies', $d),
            'retained_by' => $q->orderBy('retained_by', $d),
            'cv' => $q->orderBy('has_cv', $d),
            'account' => $q->orderBy('account_rank', $d),
            default => $q->orderBy('u.last_name', $d)->orderBy('u.first_name', $d),
        };
        if ($this->sort !== 'name') {
            $q->orderBy('u.last_name')->orderBy('u.first_name');
        }

        return $q->orderBy('l.id');
    }
}
