<?php

namespace Tests\Feature\Stats;

/**
 * Volet d'une entreprise (vue « Par entreprise », demande du 07/12) : apprenants rencontrés et passages
 * correspondants. Valeurs attendues écrites à la main à partir de StatsReference.
 */
class StatsCompanyDetailTest extends StatsTestCase
{
    /** @param list<array<string, mixed>> $learners @return list<array{0: int, 1: list<int>}> */
    private static function passagesByLearner(array $learners): array
    {
        return array_map(fn (array $l) => [$l['id'], array_column($l['passages'], 'id')], $learners);
    }

    public function test_apprenants_rencontres_par_x_sur_deux_evenements(): void
    {
        $r = $this->ref;
        $json = $this->stats("companies/{$r->x->id}", $this->both())->assertOk()->json();

        self::assertSame(['id' => $r->x->id, 'name' => 'Entreprise X fictive'], $json['company']);
        self::assertSame(4, $json['passages']);
        // A (3 passages, ordre chronologique : E2 d'abord) puis B ; le passage annulé de F n'apparaît pas.
        self::assertSame([[$r->a->id, [$r->p['p5']->id, $r->p['p1']->id, $r->p['p2']->id]], [$r->b->id, [$r->p['p3']->id]]], self::passagesByLearner($json['learners']));

        $a = $json['learners'][0];
        self::assertSame(['Fictif-A', 'JAV', 'Campus Nord', 'actif', true], [$a['last_name'], $a['filiere'], $a['campus'], $a['account'], $a['retained']]);
        self::assertSame(['JobDating 2025/2026', 'evalue', 'retenu', 'Adéquat'], [$a['passages'][0]['event'], $a['passages'][0]['status'], $a['passages'][0]['outcome'], $a['passages'][0]['outcome_label']]);
        self::assertSame('a_evaluer', $a['passages'][2]['status']);
        self::assertSame([false, 'À l’étude'], [$json['learners'][1]['retained'], $json['learners'][1]['passages'][0]['outcome_label']]);
    }

    public function test_evenement_courant_autres_entreprises_et_filtres(): void
    {
        $r = $this->ref;

        self::assertSame([[$r->a->id, [$r->p['p1']->id, $r->p['p2']->id]], [$r->b->id, [$r->p['p3']->id]]], self::passagesByLearner($this->stats("companies/{$r->x->id}")->json('learners')));
        self::assertSame([[$r->a->id, [$r->p['p4']->id]]], self::passagesByLearner($this->stats("companies/{$r->y->id}")->json('learners')));
        // Participante sans passage : 200 et liste vide.
        $this->stats("companies/{$r->z->id}")->assertOk()->assertJsonPath('learners', [])->assertJsonPath('passages', 0);

        // Filtres de passage et d'apprenant (décision 9).
        self::assertSame([[$r->b->id, [$r->p['p3']->id]]], self::passagesByLearner($this->stats("companies/{$r->x->id}", $this->both() + ['outcomes' => ['a_l_etude']])->json('learners')));
        self::assertSame([[$r->a->id, [$r->p['p2']->id]]], self::passagesByLearner($this->stats("companies/{$r->x->id}", ['statuses' => ['a_evaluer']])->json('learners')));
        self::assertSame([], $this->stats("companies/{$r->x->id}", ['filiere_ids' => [999999]])->assertOk()->json('learners'));
    }

    public function test_hors_population(): void
    {
        $r = $this->ref;
        // Z ne participe pas à E2 ; Y exclue par le filtre entreprise ; identifiant inconnu.
        $this->stats("companies/{$r->z->id}", ['event_ids' => [$r->e2->id]])->assertNotFound();
        $this->stats("companies/{$r->x->id}", ['company_ids' => [$r->y->id]])->assertNotFound();
        $this->stats('companies/999999')->assertNotFound();
        // Identifiant trop long pour un entier : 404, jamais une erreur 500 (revue du code T-60, constat 3).
        $this->stats('companies/99999999999999999999')->assertNotFound();
        $this->stats('learners/99999999999999999999')->assertNotFound();
        // Identifiant inconnu de onze chiffres dans un filtre : reste un filtre (aucun passage).
        $this->stats('overview', ['company_ids' => [10000000000]])->assertOk()->assertJsonPath('counters.passages', 0);
    }
}
