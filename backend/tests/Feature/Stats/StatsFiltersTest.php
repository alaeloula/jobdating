<?php

namespace Tests\Feature\Stats;

use App\Models\Evaluation;
use App\Models\Event;
use App\Models\Passage;
use App\Models\Referentials\OpportunityType;
use App\Services\Stats\StatsFilters;
use App\Services\Stats\StatsService;

/**
 * Filtres (STAT-04, RG-FIL-01 à 06) et matrice de portée (décision 9), populations (décision 10).
 * Valeurs attendues écrites à la main à partir de StatsReference.
 */
class StatsFiltersTest extends StatsTestCase
{
    /** @param array<string, mixed> $query @return array<string, mixed> */
    private function counters(array $query): array
    {
        return $this->stats('overview', $query)->assertOk()->json('counters');
    }

    /** @param array<string, mixed> $query @return array{0: int, 1: int, 2: int, 3: int, 4: int} passages, apprenants, entreprises, inscrits, participantes */
    private function key(array $query): array
    {
        $c = $this->counters($query);

        return [$c['passages'], $c['learners'], $c['companies'], $c['enrolled_learners'], $c['participating_companies']];
    }

    public function test_filtres_seuls_et_portee_de_la_matrice(): void
    {
        $r = $this->ref;
        $cases = [
            // Entreprise : réduit les passages ET les entreprises, jamais les apprenants.
            'entreprise X' => [['company_ids' => [$r->x->id]], [4, 2, 1, 5, 1]],
            // Apprenant, filière, campus, classe : réduisent les passages ET les apprenants, jamais les entreprises.
            'apprenant B' => [['learner_ids' => [$r->b->id]], [1, 1, 1, 1, 3]],
            'filière PHP' => [['filiere_ids' => [$r->filiere['PHP']->id]], [1, 1, 1, 2, 3]],
            'campus Nord' => [['campus_ids' => [$r->campus['Nord']->id]], [4, 1, 2, 3, 3]],
            'classe JAV' => [['class_ids' => [$r->class['JAV']->id]], [4, 1, 2, 3, 3]],
            // Suite, opportunité, statut : réduisent seulement les passages.
            'suite À l’étude' => [['outcomes' => ['a_l_etude']], [1, 1, 1, 5, 3]],
            'suite Adéquat' => [['outcomes' => ['retenu']], [4, 1, 2, 5, 3]],
            'opportunité Stage' => [['opportunity_ids' => [$r->stage->id]], [2, 1, 1, 5, 3]],
            'statut À évaluer' => [['statuses' => ['a_evaluer']], [1, 1, 1, 5, 3]],
            'statut Évalué' => [['statuses' => ['evalue']], [4, 2, 2, 5, 3]],
        ];
        foreach ($cases as $label => [$filters, $expected]) {
            self::assertSame($expected, $this->key($this->both() + $filters), $label);
        }
    }

    public function test_evenement_seul_et_identifiants_distincts(): void
    {
        $r = $this->ref;
        // E2 : A et D inscrits, X seule ; A compté une fois avec les deux événements (5 et non 7 inscrits).
        self::assertSame([1, 1, 1, 2, 1], $this->key(['event_ids' => [$r->e2->id]]));
        self::assertSame([0, 0, 0, 1, 1], $this->key(['event_ids' => [$r->e3->id]]));
        self::assertSame([5, 2, 2, 5, 3], $this->key(['event_ids' => [$r->e1->id, $r->e2->id, $r->e3->id]]));
    }

    public function test_filtres_par_paires_et_combines(): void
    {
        $r = $this->ref;
        // OU entre les valeurs d'un filtre, ET entre les filtres (RG-FIL-01).
        self::assertSame([5, 2, 2, 5, 2], $this->key($this->both() + ['company_ids' => [$r->x->id, $r->y->id]]));
        self::assertSame([3, 1, 1, 5, 1], $this->key($this->both() + ['company_ids' => [$r->x->id], 'outcomes' => ['retenu']]));
        self::assertSame([0, 0, 0, 2, 1], $this->key($this->both() + ['company_ids' => [$r->y->id], 'filiere_ids' => [$r->filiere['PHP']->id]]));
        self::assertSame([2, 1, 1, 3, 3], $this->key($this->both() + ['campus_ids' => [$r->campus['Nord']->id], 'opportunity_ids' => [$r->stage->id]]));
        self::assertSame([1, 1, 1, 5, 3], $this->key($this->both() + ['statuses' => ['a_evaluer'], 'outcomes' => ['retenu']]));

        // Exemple de 5.6 : apprenant A × entreprise X × événement E1.
        self::assertSame([2, 1, 1, 1, 1], $this->key(['event_ids' => [$r->e1->id], 'learner_ids' => [$r->a->id], 'company_ids' => [$r->x->id]]));
    }

    public function test_opportunites_sans_multiplication_de_lignes(): void
    {
        $r = $this->ref;
        // p1 a deux opportunités : 3 passages (p1, p2, p3), jamais 4.
        self::assertSame(3, $this->counters($this->both() + ['opportunity_ids' => [$r->stage->id, $r->emploi->id]])['passages']);
        $company = self::row($this->stats('companies', $this->both() + ['opportunity_ids' => [$r->stage->id, $r->emploi->id]])->json('rows'), $r->x->id);
        self::assertSame([3, 2], [$company['passages'], $company['learners']]);
    }

    public function test_par_entreprise_et_par_apprenant_suivent_la_matrice(): void
    {
        $r = $this->ref;

        // Entreprise X : seules ses lignes ; apprenants tous listés, comptés chez X seulement.
        $companies = $this->stats('companies', $this->both() + ['company_ids' => [$r->x->id]])->json();
        self::assertSame([$r->x->id], self::ids($companies['rows']));
        $learners = $this->stats('learners', $this->both() + ['company_ids' => [$r->x->id]])->json();
        self::assertSame(5, $learners['total']);
        self::assertSame([3, 1, 1], [self::row($learners['data'], $r->a->id)['passages'], self::row($learners['data'], $r->a->id)['companies'], self::row($learners['data'], $r->a->id)['retained_by']]);
        // Raccourci « sans passage » porté par les passages filtrés : sans passage CHEZ X.
        self::assertSame(['all' => 5, 'sans_passage' => 3, 'retenus' => 1], $learners['quick_counts']);

        // Filière PHP : toutes les entreprises listées, avec 0 si besoin ; apprenants réduits.
        $companies = $this->stats('companies', $this->both() + ['filiere_ids' => [$r->filiere['PHP']->id]])->json();
        self::assertSame([$r->x->id, $r->y->id, $r->z->id], self::ids($companies['rows']));
        self::assertSame([1, 0], [self::row($companies['rows'], $r->x->id)['passages'], self::row($companies['rows'], $r->y->id)['passages']]);
        self::assertSame([$r->b->id, $r->d->id], self::ids($this->stats('learners', $this->both() + ['filiere_ids' => [$r->filiere['PHP']->id]])->json('data')));

        // Suite À l'étude : toutes les lignes restent, à 0 sauf B (et X).
        $learners = $this->stats('learners', $this->both() + ['outcomes' => ['a_l_etude']])->json();
        self::assertSame(5, $learners['total']);
        self::assertSame([0, 1], [self::row($learners['data'], $r->a->id)['passages'], self::row($learners['data'], $r->b->id)['passages']]);
        self::assertSame(['all' => 5, 'sans_passage' => 4, 'retenus' => 0], $learners['quick_counts']);

        // CDC 5.3 : entreprise filtrée → ses passages par événement.
        $byEvent = $this->stats('overview', $this->both() + ['company_ids' => [$r->x->id]])->json('by_event');
        self::assertSame([[$r->e1->id, 3], [$r->e2->id, 1]], array_map(fn ($e) => [$e['id'], $e['passages']], $byEvent));
    }

    public function test_suite_non_renseignee_et_evalue_vide(): void
    {
        $r = $this->ref;
        // Évalué sans aucune évaluation enregistrée ; À évaluer avec une évaluation vide.
        $r->passage($r->b, $r->y, $r->e1, '16:00', Passage::EVALUATED);
        $r->passage($r->c, $r->z, $r->e1, '16:30', Passage::TO_EVALUATE, ['outcome' => null]);

        $c = $this->counters([]);
        self::assertSame([6, 4, 2, 2], [$c['passages'], $c['evaluated'], $c['to_evaluate'], $c['no_outcome']]);
        self::assertSame([2, 2, 2], array_slice($this->key(['outcomes' => ['none']]), 0, 3));
        self::assertSame(3, $this->counters(['outcomes' => ['none', 'a_l_etude']])['passages']);
        $overview = $this->stats('overview', ['outcomes' => ['none']])->json();
        self::assertSame('Non renseignée', $overview['filters'][1]['values'][0]);
        self::assertSame([null, 0], [$overview['levels'][0]['average'], $overview['levels'][0]['count']]);
        self::assertSame(0, array_sum(array_column($overview['opportunities'], 'passages')));
    }

    public function test_aucun_passage_zeros_et_null(): void
    {
        $r = $this->ref;
        $json = $this->stats('overview', ['event_ids' => [$r->e3->id]])->assertOk()->json();

        // RG-STAT-09 : 0 pour les nombres, null pour un taux ou une moyenne sans valeur.
        self::assertSame([0, 0, null, 0, 0], [$json['counters']['passages'], $json['counters']['evaluated'], $json['counters']['evaluation_rate'], $json['counters']['retained_learners'], $json['counters']['interested_passages']]);
        self::assertSame([null, null, null, null], array_column($json['levels'], 'average'));
        self::assertSame([], $json['by_event']);
        self::assertSame([], $json['top_companies']);
        self::assertSame(['strengths' => [], 'improvements' => []], $json['tags']);
        $total = $this->stats('companies', ['event_ids' => [$r->e3->id]])->json('total');
        self::assertSame([0, 0, null], [$total['passages'], $total['learners'], $total['evaluation_rate']]);
    }

    public function test_identifiants_inconnus_par_famille(): void
    {
        $r = $this->ref;
        $unknown = 999999;

        // Événement inconnu : populations vides ; jamais de retour à l'événement courant.
        $json = $this->stats('overview', ['event_ids' => [$unknown]])->json();
        self::assertSame([$unknown], $json['event_ids']);
        self::assertSame([0, 0, 0, 0, 0], $this->key(['event_ids' => [$unknown]]));
        self::assertSame(['Inconnu (n° 999999)'], $json['filters'][0]['values']);

        // Entreprise inconnue : plus aucune entreprise, apprenants inchangés (lignes à 0, détail 200).
        $q = $this->both() + ['company_ids' => [$unknown]];
        self::assertSame([0, 0, 0, 5, 0], $this->key($q));
        self::assertSame([], $this->stats('companies', $q)->json('rows'));
        $learners = $this->stats('learners', $q)->json();
        self::assertSame(5, $learners['total']);
        self::assertSame([0], array_values(array_unique(array_column($learners['data'], 'passages'))));
        $this->stats("learners/{$r->c->id}", $q)->assertOk()->assertJsonPath('passages', []);
        $this->stats("learners/{$r->a->id}", $q)->assertOk()->assertJsonPath('passages', []);

        // Apprenant / filière / campus / classe inconnus : plus aucun apprenant, entreprises inchangées.
        foreach (['learner_ids', 'filiere_ids', 'campus_ids', 'class_ids'] as $family) {
            $q = $this->both() + [$family => [$unknown]];
            self::assertSame([0, 0, 0, 0, 3], $this->key($q), $family);
            $rows = $this->stats('companies', $q)->json('rows');
            self::assertSame([$r->x->id, $r->y->id, $r->z->id], self::ids($rows), $family);
            self::assertSame([0], array_values(array_unique(array_column($rows, 'passages'))), $family);
            self::assertSame(0, $this->stats('learners', $q)->json('total'), $family);
            $this->stats("learners/{$r->a->id}", $q)->assertNotFound();
        }

        // Opportunité inconnue : listes et dénominateurs inchangés, lignes à 0, détail sans passage.
        $q = $this->both() + ['opportunity_ids' => [$unknown]];
        self::assertSame([0, 0, 0, 5, 3], $this->key($q));
        self::assertSame(3, count($this->stats('companies', $q)->json('rows')));
        self::assertSame(5, $this->stats('learners', $q)->json('total'));
        $this->stats("learners/{$r->a->id}", $q)->assertOk()->assertJsonPath('passages', []);
        self::assertContains('Inconnu (n° 999999)', collect($this->stats('overview', $q)->json('filters'))->firstWhere('key', 'opportunities')['values']);
    }

    public function test_filtre_absent_selection_inconnue_et_aucun_evenement_courant_sont_distincts(): void
    {
        $r = $this->ref;
        // Filtre absent : événement courant.
        self::assertSame([4, 2, 2, 5, 3], $this->key([]));
        // Sélection inconnue : vide, PAS l'événement courant.
        self::assertSame([0, 0, 0, 0, 0], $this->key(['event_ids' => [999999]]));

        // Aucun événement courant, aucun choix : vide, sans erreur, et dit comme tel.
        Event::query()->whereKey($r->e1->id)->update(['is_current' => false]);
        $json = $this->stats('overview')->assertOk()->json();
        self::assertSame([], $json['event_ids']);
        self::assertSame(['Aucun événement courant'], $json['filters'][0]['values']);
        self::assertSame([0, 0, 0, 0, 0], $this->key([]));
        $this->stats('companies')->assertOk()->assertJsonPath('rows', []);
        $this->stats('learners')->assertOk()->assertJsonPath('total', 0);
        // Un choix explicite fonctionne toujours.
        self::assertSame([4, 2, 2, 5, 3], $this->key(['event_ids' => [$r->e1->id]]));
    }

    public function test_desactivation_suppression_et_restauration_des_comptes(): void
    {
        $r = $this->ref;
        $before = $this->key([]);

        $r->a->user->forceFill(['deactivated_at' => now()])->save(); // avec passages
        $r->c->user->forceFill(['deactivated_at' => now()])->save(); // sans passage
        self::assertSame($before, $this->key([]));
        $rows = $this->stats('learners')->json('data');
        self::assertSame(['desactive', 3], [self::row($rows, $r->a->id)['account'], self::row($rows, $r->a->id)['passages']]);

        $r->b->user->delete();
        self::assertSame($before, $this->key([]));
        self::assertSame('supprime', self::row($this->stats('learners')->json('data'), $r->b->id)['account']);
        $this->stats("learners/{$r->b->id}")->assertOk()->assertJsonPath('learner.account', 'supprime')->assertJsonCount(1, 'passages');

        $r->b->user->restore();
        $r->a->user->forceFill(['deactivated_at' => null])->save();
        self::assertSame($before, $this->key([]));
        self::assertSame('actif', self::row($this->stats('learners')->json('data'), $r->b->id)['account']);
    }

    public function test_passage_annule_seul_ne_compte_pas(): void
    {
        $r = $this->ref;
        // F n'a qu'un passage annulé : 0 passage, compté dans les inscrits, « sans passage ».
        self::assertSame(0, self::row($this->stats('learners')->json('data'), $r->f->id)['passages']);
        self::assertContains($r->f->id, self::ids($this->stats('learners', ['quick' => 'sans_passage'])->json('data')));
        self::assertSame(0, $this->counters(['outcomes' => ['non_retenu']])['passages']);
    }

    public function test_pagination_et_selection_complete_pour_l_export(): void
    {
        $r = $this->ref;
        for ($i = 1; $i <= 60; $i++) {
            $r->learner('P'.str_pad((string) $i, 2, '0', STR_PAD_LEFT), 'JAV', 'Sud', [$r->e1]);
        }

        $page1 = $this->stats('learners')->assertOk()->json();
        self::assertSame([65, 50, 1, 2], [$page1['total'], count($page1['data']), $page1['page'], $page1['last_page']]);
        $page2 = $this->stats('learners', ['page' => 2])->json();
        self::assertSame(15, count($page2['data']));
        self::assertSame([], array_intersect(self::ids($page1['data']), self::ids($page2['data'])));
        // Page au-delà de la dernière : ramenée à la dernière.
        self::assertSame(2, $this->stats('learners', ['page' => 9])->json('page'));

        $quick = $this->stats('learners', ['quick' => 'sans_passage', 'page' => 2])->json();
        self::assertSame([63, 13], [$quick['total'], count($quick['data'])]);
        self::assertSame(['all' => 65, 'sans_passage' => 63, 'retenus' => 1], $quick['quick_counts']);

        // all() : TOUTES les lignes de la sélection (T-61), même ordre que les pages.
        $all = app(StatsService::class)->byLearner(StatsFilters::fromValidated(['quick' => 'sans_passage']))->all();
        self::assertCount(63, $all);
        $pages = array_merge(
            self::ids($this->stats('learners', ['quick' => 'sans_passage'])->json('data')),
            self::ids($quick['data']),
        );
        self::assertSame($pages, self::ids($all));
    }

    public function test_resume_des_filtres(): void
    {
        $r = $this->ref;
        $summary = $this->stats('overview', [
            'event_ids' => [$r->e1->id], 'company_ids' => [$r->x->id], 'learner_ids' => [$r->a->id],
            'filiere_ids' => [$r->filiere['JAV']->id], 'campus_ids' => [$r->campus['Nord']->id], 'class_ids' => [$r->class['JAV']->id],
            'outcomes' => ['retenu', 'none'], 'opportunity_ids' => [$r->stage->id], 'statuses' => ['evalue'],
        ])->assertOk()->json('filters');

        self::assertSame([
            ['events', 'Événement', ['JobDating 2026/2027']],
            ['companies', 'Entreprise', ['Entreprise X fictive']],
            ['learners', 'Apprenant', ['Prénom A Fictif-A']],
            ['filieres', 'Filière', ['JAV – Java fictif']],
            ['campuses', 'Campus', ['Campus Nord']],
            ['classes', 'Classe', ['CLASSE-JAV']],
            ['outcomes', 'Suite envisagée', [Evaluation::OUTCOMES['retenu'], 'Non renseignée']],
            ['opportunities', 'Opportunité', ['Stage fictif']],
            ['statuses', 'Statut du passage', ['Évalué']],
        ], array_map(fn ($p) => [$p['key'], $p['label'], $p['values']], $summary));
    }

    /**
     * T-65 : une opportunité par passage ; « Autre » est UNE catégorie, quels que soient les textes (jamais
     * renvoyés dans la répartition) ; filtre sur la valeur ; catalogue du filtre avec toutes les valeurs, séries
     * sans une valeur inactive absente des résultats.
     */
    public function test_autre_une_seule_categorie_filtre_et_catalogue(): void
    {
        $r = $this->ref;
        $autre = OpportunityType::query()->forceCreate(['label' => 'Autre fictive', 'position' => 9, 'seed_key' => OpportunityType::OTHER_KEY]);
        $old = OpportunityType::query()->forceCreate(['label' => 'Ancienne fictive', 'position' => 10, 'active' => false]);
        Evaluation::query()->where('passage_id', $r->p['p2']->id)->update(['opportunity_type_id' => $autre->id, 'opportunity_other' => 'Texte un']);
        Evaluation::query()->where('passage_id', $r->p['p3']->id)->update(['opportunity_type_id' => $autre->id, 'opportunity_other' => 'Texte deux']);

        $series = collect($this->stats('overview', $this->both())->json('opportunities'))->keyBy('label');
        self::assertSame(2, $series['Autre fictive']['passages']);
        self::assertFalse($series->has('Ancienne fictive'));
        self::assertStringNotContainsString('Texte', (string) json_encode($series->all()));

        self::assertSame(2, $this->counters($this->both() + ['opportunity_ids' => [$autre->id]])['passages']);
        self::assertContains('Ancienne fictive', array_column($this->stats('options')->json('opportunities'), 'label'));
        self::assertContains($old->id, array_column($this->stats('options')->json('opportunities'), 'id'));
    }
}
