<?php

namespace Tests\Feature\Stats;

/**
 * Jeu de référence (décision 8 ; CDC 5.1, RG-STAT-01 à 10). Valeurs attendues ÉCRITES À LA MAIN à partir
 * de la description de StatsReference, jamais recalculées par le code testé.
 */
class StatsReferenceTest extends StatsTestCase
{
    /** @param array<string, mixed> $expected @param array<string, mixed> $actual */
    private static function assertValues(array $expected, array $actual): void
    {
        foreach ($expected as $key => $value) {
            self::assertArrayHasKey($key, $actual);
            self::assertSame($value, $actual[$key], "Valeur de « {$key} »");
        }
    }

    public function test_exemple_du_cdc_5_1(): void
    {
        $r = $this->ref;
        $cases = [
            'Entreprise X' => [['company_ids' => [$r->x->id]], 4, 2, 1],
            'Entreprise Y' => [['company_ids' => [$r->y->id]], 1, 1, 1],
            'Apprenant A' => [['learner_ids' => [$r->a->id]], 4, 1, 2],
            'Apprenant B' => [['learner_ids' => [$r->b->id]], 1, 1, 1],
            'Global' => [[], 5, 2, 2],
        ];
        foreach ($cases as $label => [$filters, $passages, $learners, $companies]) {
            $counters = $this->stats('overview', $this->both() + $filters)->assertOk()->json('counters');
            self::assertSame([$passages, $learners, $companies], [$counters['passages'], $counters['learners'], $counters['companies']], $label);
        }
    }

    public function test_vue_globale_deux_evenements(): void
    {
        $json = $this->stats('overview', $this->both())->assertOk()->json();

        self::assertValues([
            'passages' => 5, 'learners' => 2, 'companies' => 2,
            'evaluated' => 4, 'to_evaluate' => 1, 'evaluation_rate' => 80,
            'retained' => 4, 'considering' => 1, 'rejected' => 0, 'no_outcome' => 0,
            'retained_learners' => 1, 'retained_passages' => 4,
            'interested_learners' => 2, 'interested_passages' => 5,
            'enrolled_learners' => 5, 'participating_companies' => 3,
        ], $json['counters']);

        self::assertSame([
            ['key' => 'retenu', 'label' => 'Retenu', 'passages' => 4],
            ['key' => 'a_l_etude', 'label' => 'À l’étude', 'passages' => 1],
            ['key' => 'non_retenu', 'label' => 'Non retenu', 'passages' => 0],
            ['key' => 'none', 'label' => 'Non renseignée', 'passages' => 0],
        ], $json['outcomes']);

        self::assertSame([
            ['id' => $this->ref->stage->id, 'label' => 'Stage fictif', 'passages' => 2],
            ['id' => $this->ref->emploi->id, 'label' => 'Emploi fictif', 'passages' => 2],
        ], $json['opportunities']);

        [$technical, $communication, $motivation, $fit] = $json['levels'];
        self::assertSame(['level_technical', 3, 3, [0, 1, 1, 1]], [$technical['key'], $technical['average'], $technical['count'], array_column($technical['distribution'], 'passages')]);
        self::assertSame(['level_communication', 2.5, 2, [0, 1, 1, 0]], [$communication['key'], $communication['average'], $communication['count'], array_column($communication['distribution'], 'passages')]);
        self::assertSame([null, 0], [$motivation['average'], $motivation['count']]);
        self::assertSame([null, 0], [$fit['average'], $fit['count']]);

        self::assertSame([['Rigueur fictive', 2], ['Curiosité fictive', 1]], array_map(fn ($t) => [$t['label'], $t['passages']], $json['tags']['strengths']));
        self::assertSame([['Oral fictif', 2]], array_map(fn ($t) => [$t['label'], $t['passages']], $json['tags']['improvements']));

        self::assertSame([['JAV – Java fictif', 4, 1], ['PHP – PHP fictif', 1, 1]], array_map(fn ($r) => [$r['label'], $r['passages'], $r['learners']], $json['by_filiere']));
        self::assertSame([['Campus Nord', 4, 1], ['Campus Sud', 1, 1]], array_map(fn ($r) => [$r['label'], $r['passages'], $r['learners']], $json['by_campus']));
        self::assertSame([[$this->ref->e1->id, 4, 2, 2], [$this->ref->e2->id, 1, 1, 1]], array_map(fn ($r) => [$r['id'], $r['passages'], $r['learners'], $r['companies']], $json['by_event']));
        self::assertSame([['Entreprise X fictive', 4, 2], ['Entreprise Y fictive', 1, 1]], array_map(fn ($r) => [$r['name'], $r['passages'], $r['learners']], $json['top_companies']));
        self::assertSame([['Fictif-A', 4, 2], ['Fictif-B', 1, 1]], array_map(fn ($r) => [$r['last_name'], $r['passages'], $r['companies']], $json['top_learners']));
    }

    public function test_vue_globale_evenement_courant_par_defaut(): void
    {
        $json = $this->stats('overview')->assertOk()->json();

        self::assertSame([$this->ref->e1->id], $json['event_ids']);
        self::assertValues([
            'passages' => 4, 'learners' => 2, 'companies' => 2, 'evaluated' => 3, 'to_evaluate' => 1, 'evaluation_rate' => 75,
            'retained' => 3, 'considering' => 1, 'retained_learners' => 1, 'interested_learners' => 2,
            'enrolled_learners' => 5, 'participating_companies' => 3,
        ], $json['counters']);
        self::assertSame('Événement', $json['filters'][0]['label']);
        self::assertStringContainsString('(courant)', $json['filters'][0]['values'][0]);
    }

    public function test_par_entreprise_toutes_les_participantes_et_total_recalcule(): void
    {
        $json = $this->stats('companies', $this->both())->assertOk()->json();
        $r = $this->ref;

        self::assertSame([$r->x->id, $r->y->id, $r->z->id], self::ids($json['rows']));
        self::assertValues([
            'passages' => 4, 'evaluated' => 3, 'to_evaluate' => 1, 'retained' => 3, 'considering' => 1, 'rejected' => 0,
            'no_outcome' => 0, 'learners' => 2, 'retained_learners' => 1, 'interested_learners' => 2,
            'retained_passages' => 3, 'interested_passages' => 4,
        ], self::row($json['rows'], $r->x->id));
        self::assertValues([
            'passages' => 1, 'evaluated' => 1, 'to_evaluate' => 0, 'retained' => 1, 'learners' => 1,
            'retained_learners' => 1, 'interested_learners' => 1,
        ], self::row($json['rows'], $r->y->id));
        self::assertValues(['passages' => 0, 'learners' => 0, 'retained_learners' => 0], self::row($json['rows'], $r->z->id));

        // RG-STAT-10 : 2 + 1 apprenants par entreprise, mais 2 apprenants distincts au total.
        self::assertSame(3, array_sum(array_column($json['rows'], 'learners')));
        self::assertValues(['passages' => 5, 'learners' => 2, 'retained_learners' => 1, 'interested_learners' => 2], $json['total']);
    }

    public function test_par_entreprise_tri(): void
    {
        $r = $this->ref;
        $order = fn (array $q) => self::ids($this->stats('companies', $this->both() + $q)->assertOk()->json('rows'));

        self::assertSame([$r->x->id, $r->y->id, $r->z->id], $order(['sort' => 'name', 'direction' => 'asc']));
        self::assertSame([$r->z->id, $r->y->id, $r->x->id], $order(['sort' => 'learners', 'direction' => 'asc']));
        // Égalité (0 considering pour Y et Z) : départage par identifiant.
        self::assertSame([$r->x->id, $r->y->id, $r->z->id], $order(['sort' => 'considering', 'direction' => 'desc']));
    }

    public function test_par_apprenant_tous_les_inscrits_et_etat_des_comptes(): void
    {
        $json = $this->stats('learners', $this->both())->assertOk()->json();
        $r = $this->ref;

        // G est retiré : jamais listé ni compté. D (désactivé) et F (supprimé) restent (décision 10).
        self::assertSame([$r->a->id, $r->b->id, $r->c->id, $r->d->id, $r->f->id], self::ids($json['data']));
        self::assertSame(5, $json['total']);
        self::assertValues(['passages' => 4, 'companies' => 2, 'retained_by' => 2, 'retained_passages' => 4, 'has_cv' => true,
            'account' => 'actif', 'filiere' => 'JAV', 'campus' => 'Campus Nord'], self::row($json['data'], $r->a->id));
        self::assertValues(['passages' => 1, 'companies' => 1, 'retained_by' => 0, 'has_cv' => false], self::row($json['data'], $r->b->id));
        self::assertValues(['passages' => 0, 'account' => 'desactive'], self::row($json['data'], $r->d->id));
        // F : un passage ANNULÉ seulement → 0.
        self::assertValues(['passages' => 0, 'account' => 'supprime'], self::row($json['data'], $r->f->id));
        self::assertSame(['all' => 5, 'sans_passage' => 3, 'retenus' => 1], $json['quick_counts']);
    }

    public function test_par_apprenant_raccourcis(): void
    {
        $r = $this->ref;

        $none = $this->stats('learners', $this->both() + ['quick' => 'sans_passage'])->assertOk();
        self::assertSame([$r->c->id, $r->d->id, $r->f->id], self::ids($none->json('data')));
        // Les nombres des raccourcis ne dépendent pas du raccourci choisi.
        $none->assertJsonPath('quick_counts', ['all' => 5, 'sans_passage' => 3, 'retenus' => 1]);
        self::assertSame('Sans passage correspondant', collect($none->json('filters'))->firstWhere('key', 'quick')['values'][0]);

        self::assertSame([$r->a->id], self::ids($this->stats('learners', $this->both() + ['quick' => 'retenus'])->json('data')));
    }

    public function test_par_apprenant_tri(): void
    {
        $r = $this->ref;
        $order = fn (array $q) => self::ids($this->stats('learners', $this->both() + $q)->assertOk()->json('data'));

        self::assertSame([$r->a->id, $r->b->id, $r->c->id, $r->d->id, $r->f->id], $order(['sort' => 'passages', 'direction' => 'desc']));
        self::assertSame([$r->f->id, $r->d->id, $r->c->id, $r->b->id, $r->a->id], $order(['sort' => 'name', 'direction' => 'desc']));
        // Actif (A, B, C) → désactivé (D) → supprimé (F), départage par nom.
        self::assertSame([$r->a->id, $r->b->id, $r->c->id, $r->d->id, $r->f->id], $order(['sort' => 'account', 'direction' => 'asc']));
        self::assertSame($r->a->id, $order(['sort' => 'cv', 'direction' => 'desc'])[0]);
    }

    public function test_detail_d_un_apprenant(): void
    {
        $r = $this->ref;
        $json = $this->stats("learners/{$r->a->id}", $this->both())->assertOk()->json();

        self::assertSame('Fictif-A', $json['learner']['last_name']);
        self::assertSame([['Entreprise X fictive', 3], ['Entreprise Y fictive', 1]], array_map(fn ($c) => [$c['name'], $c['passages']], $json['companies']));
        // Ordre chronologique : E2 (2025) d'abord.
        self::assertSame([$r->p['p5']->id, $r->p['p1']->id, $r->p['p4']->id, $r->p['p2']->id], self::ids($json['passages']));

        $p1 = $json['passages'][1];
        self::assertValues([
            'status' => 'evalue', 'outcome' => 'retenu', 'outcome_label' => 'Retenu',
            'opportunities' => ['Stage fictif', 'Emploi fictif'],
            'strengths' => ['Curiosité fictive', 'Rigueur fictive'], 'improvements' => ['Oral fictif'],
            'comment' => 'Commentaire fictif', 'followup_requested' => true,
        ], $p1);
        self::assertSame(['Entreprise X fictive', $r->e1->id], [$p1['company']['name'], $p1['event']['id']]);
        self::assertSame([4, 'Autonome'], [$p1['levels'][0]['value'], $p1['levels'][0]['value_label']]);
        self::assertSame([null, null], [$p1['levels'][2]['value'], $p1['levels'][2]['value_label']]);
        // « À évaluer » avec une suite (décision 12).
        self::assertSame(['a_evaluer', 'retenu'], [$json['passages'][3]['status'], $json['passages'][3]['outcome']]);
        self::assertSame([], $json['events_without_passage']);
    }

    public function test_detail_inscrit_sans_passage_supprime_et_retire(): void
    {
        $r = $this->ref;

        $c = $this->stats("learners/{$r->c->id}", ['event_ids' => [$r->e1->id, $r->e3->id]])->assertOk();
        $c->assertJsonPath('passages', [])->assertJsonPath('companies', []);
        self::assertSame([$r->e1->id, $r->e3->id], self::ids($c->json('events_without_passage')));

        // F : compte supprimé, passage annulé jamais montré.
        $this->stats("learners/{$r->f->id}")->assertOk()
            ->assertJsonPath('learner.account', 'supprime')->assertJsonPath('passages', []);

        // G : retiré, hors population ; inscrit à aucun événement choisi : 404.
        $this->stats("learners/{$r->g->id}")->assertNotFound();
        $this->stats("learners/{$r->c->id}", ['event_ids' => [$r->e2->id]])->assertNotFound();
        $this->stats('learners/999999')->assertNotFound();
    }
}
