<?php

namespace Tests\Feature\Stats;

use App\Models\Passage;
use App\Services\Stats\StatsFilters;
use App\Services\Stats\StatsService;
use Illuminate\Support\Facades\DB;

/**
 * Vue croisée apprenant × entreprise (décisions 11 et 14) : données pour l'export de T-61.
 * Valeurs attendues écrites à la main à partir de StatsReference.
 */
class StatsCrossTest extends StatsTestCase
{
    /** @param array<string, mixed> $data @return array{learners: list<array<string, mixed>>, companies: list<array{id: int, name: string}>, cells: list<array{learner_id: int, company_id: int, passages: int}>} */
    private function cross(array $data = []): array
    {
        return app(StatsService::class)->cross(StatsFilters::fromValidated($data));
    }

    /** @param list<array{learner_id: int, company_id: int, passages: int}> $cells @return list<array{0: int, 1: int, 2: int}> */
    private static function cells(array $cells): array
    {
        return array_map(fn (array $c) => [$c['learner_id'], $c['company_id'], $c['passages']], $cells);
    }

    public function test_exemple_du_cdc_sur_deux_evenements(): void
    {
        $r = $this->ref;
        $cross = $this->cross($this->both());

        self::assertSame([$r->a->id, $r->b->id, $r->c->id, $r->d->id, $r->f->id], self::ids($cross['learners']));
        self::assertSame([[$r->x->id, 'Entreprise X fictive'], [$r->y->id, 'Entreprise Y fictive'], [$r->z->id, 'Entreprise Z fictive']],
            array_map(fn ($c) => [$c['id'], $c['name']], $cross['companies']));
        // Le passage annulé de F chez X ne crée aucune case.
        self::assertSame([[$r->a->id, $r->x->id, 3], [$r->a->id, $r->y->id, 1], [$r->b->id, $r->x->id, 1]], self::cells($cross['cells']));
        // Les lignes gardent ce qu'il faut pour un onglet par campus.
        self::assertSame('Campus Nord', $cross['learners'][0]['campus']);
    }

    public function test_evenement_courant_et_filtres(): void
    {
        $r = $this->ref;

        self::assertSame([[$r->a->id, $r->x->id, 2], [$r->a->id, $r->y->id, 1], [$r->b->id, $r->x->id, 1]], self::cells($this->cross()['cells']));

        $x = $this->cross($this->both() + ['company_ids' => [$r->x->id]]);
        self::assertSame([$r->x->id], self::ids($x['companies']));
        self::assertSame([[$r->a->id, $r->x->id, 3], [$r->b->id, $r->x->id, 1]], self::cells($x['cells']));

        $considering = $this->cross($this->both() + ['outcomes' => ['a_l_etude']]);
        self::assertSame([5, 3], [count($considering['learners']), count($considering['companies'])]);
        self::assertSame([[$r->b->id, $r->x->id, 1]], self::cells($considering['cells']));

        // Raccourci : seules les cases des apprenants listés.
        $retained = $this->cross($this->both() + ['quick' => 'retenus']);
        self::assertSame([$r->a->id], self::ids($retained['learners']));
        self::assertSame([[$r->a->id, $r->x->id, 3], [$r->a->id, $r->y->id, 1]], self::cells($retained['cells']));

        self::assertSame([], $this->cross(['event_ids' => [999999]])['cells']);
    }

    public function test_coherence_avec_les_autres_vues(): void
    {
        foreach ([$this->both(), [], ['statuses' => ['evalue']], ['campus_ids' => [$this->ref->campus['Nord']->id]]] as $filters) {
            $cross = $this->cross($filters);
            $overview = $this->stats('overview', $filters)->json('counters');
            self::assertSame($overview['passages'], array_sum(array_column($cross['cells'], 'passages')));

            $perLearner = [];
            foreach ($cross['cells'] as $cell) {
                $perLearner[$cell['learner_id']] = ($perLearner[$cell['learner_id']] ?? 0) + $cell['passages'];
            }
            foreach ($cross['learners'] as $learner) {
                self::assertSame($learner['passages'], $perLearner[$learner['id']] ?? 0);
            }
        }
    }

    public function test_budget_de_requetes_constant(): void
    {
        $r = $this->ref;
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->cross($this->both());
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        $before = $count();
        for ($i = 0; $i < 40; $i++) {
            $learner = $r->learner("W{$i}", 'PHP', 'Sud', [$r->e1]);
            $r->passage($learner, [$r->x, $r->y, $r->z][$i % 3], $r->e1, sprintf('%02d:%02d', 9 + intdiv($i, 12), ($i % 12) * 5), Passage::EVALUATED);
        }
        self::assertSame($before, $count());
    }
}
