<?php

namespace Tests\Feature\Alerts;

use App\Models\AlertSettings;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\Learner;
use App\Models\Passage;
use Illuminate\Support\Facades\DB;

/** Les six listes d'alerte (STAT-06, T-42 ; DECISIONS 23/12) : calculs, limites des seuils, filtres et phases. */
class AlertListsTest extends AlertTestCase
{
    private int $minute = 0;

    /** @param array<string, mixed>|null $evaluation */
    private function meet(Learner $learner, ?array $evaluation = null, string $status = Passage::EVALUATED): Passage
    {
        $time = sprintf('11:%02d', $this->minute++);

        return $this->ref->passage($learner, $this->ref->y, $this->ref->e1, $time, $status, $evaluation);
    }

    /** @return array<string, int> */
    private function counts(): array
    {
        return $this->api('GET')->assertOk()->json('counts.lists');
    }

    public function test_nombres_des_six_listes_et_population(): void
    {
        $response = $this->api('GET')->assertOk()->assertJsonPath('phase', 'day')->assertJsonPath('event.id', $this->ref->e1->id)
            ->assertJsonPath('counts.learners', 5)->assertJsonPath('counts.companies', 3)->assertJsonMissingPath('rows');
        self::assertSame([
            'sans_passage' => 3, 'peu_de_passages' => 4, 'faiblement_evalues' => 0, 'souvent_non_adequats' => 0, 'sous_seuil' => 3,
            'entreprises_a_relancer' => 0, 'entreprises_peu_actives' => 2,
        ], $response->json('counts.lists'));
        // Mêmes personnes que « Statistiques » pour le même événement.
        $this->stats('learners', ['event_ids' => [$this->ref->e1->id], 'quick' => 'sans_passage'])->assertJsonPath('total', 3);
    }

    public function test_chaque_nombre_est_celui_des_lignes_de_sa_liste(): void
    {
        $this->configure(['low_level_tenths' => 35, 'to_evaluate_from' => 1]);
        foreach (range(1, 3) as $i) {
            $this->meet($this->ref->b, ['outcome' => Evaluation::REJECTED]);
        }
        foreach ($this->counts() as $list => $count) {
            self::assertCount($count, $this->listed($list), $list);
        }
    }

    public function test_sans_passage_compte_desactive_signale_et_detail_des_lignes(): void
    {
        $r = $this->ref;
        self::assertSame([$r->c->id, $r->d->id, $r->f->id], $this->listed('sans_passage'));
        $rows = $this->api('GET', '?list=sans_passage')->json('rows');
        self::assertSame(['actif', 'desactive', 'supprime'], array_column($rows, 'account'));
        self::assertSame(['id' => $r->c->id, 'first_name' => 'Prénom C', 'last_name' => 'Fictif-C', 'campus' => 'Campus Sud', 'filiere' => 'JAV',
            'passages' => 0, 'average' => null, 'decisions' => 0, 'rejected' => 0, 'account' => 'actif'], $rows[0]);
    }

    public function test_passage_demarre_retire_l_apprenant_passage_annule_le_remet(): void
    {
        $passage = $this->meet($this->ref->c, null, Passage::TO_EVALUATE);
        self::assertNotContains($this->ref->c->id, $this->listed('sans_passage'));
        $passage->forceFill(['status' => Passage::CANCELLED, 'cancelled_at' => now(), 'cancelled_by' => $this->admin->id])->save();
        self::assertContains($this->ref->c->id, $this->listed('sans_passage'));
    }

    public function test_peu_de_passages_seuil_strict_et_ordre(): void
    {
        $r = $this->ref;
        // Zéro passage d'abord, puis un ; A (3 passages) n'y est pas.
        self::assertSame([$r->c->id, $r->d->id, $r->f->id, $r->b->id], $this->listed('peu_de_passages'));
        $this->configure(['few_passages_below' => 4]);
        self::assertContains($r->a->id, $this->listed('peu_de_passages'));
    }

    public function test_faiblement_evalues_moyenne_de_toutes_les_notes_et_minimum_de_deux_evaluations(): void
    {
        $c = $this->ref->c;
        $this->meet($c, ['level_technical' => 1]);
        self::assertSame([], $this->listed('faiblement_evalues'), 'Une seule évaluation remplie ne suffit pas.');
        $this->meet($c, ['outcome' => Evaluation::RETAINED]);
        self::assertSame([], $this->listed('faiblement_evalues'), 'Une évaluation sans niveau ne compte pas.');
        $this->meet($c, ['level_communication' => 3]);
        self::assertSame([], $this->listed('faiblement_evalues'), 'Moyenne égale au seuil : pas d’alerte.');
        $this->meet($c, ['level_technical' => 2, 'level_fit' => 1, 'level_motivation' => 2]);
        // 9 / 5 = 1,8.
        $row = $this->api('GET', '?list=faiblement_evalues')->assertJsonCount(1, 'rows')->json('rows.0');
        self::assertSame([$c->id, 1.8], [$row['id'], $row['average']]);
    }

    public function test_moyenne_affichee_jamais_egale_au_seuil(): void
    {
        // 77 / 39 = 1,97 : arrondi vers le bas, sinon l'écran afficherait « 2 » pour une moyenne sous 2.
        for ($i = 0; $i < 9; $i++) {
            $this->meet($this->ref->c, ['level_technical' => 2, 'level_communication' => 2, 'level_motivation' => 2, 'level_fit' => 2]);
        }
        $this->meet($this->ref->c, ['level_technical' => 2, 'level_communication' => 2, 'level_motivation' => 1]);
        self::assertSame(1.9, $this->api('GET', '?list=faiblement_evalues')->json('rows.0.average'));
    }

    public function test_souvent_non_adequat_taux_inclus_et_minimum_de_trois_decisions(): void
    {
        $c = $this->ref->c;
        $this->meet($c, ['outcome' => Evaluation::REJECTED]);
        $this->meet($c, ['outcome' => Evaluation::REJECTED]);
        $this->meet($c, ['level_technical' => 1]);
        self::assertSame([], $this->listed('souvent_non_adequats'), 'Deux décisions : pas assez.');
        $this->meet($c, ['outcome' => Evaluation::CONSIDERING]);
        self::assertSame([], $this->listed('souvent_non_adequats'), 'Deux sur trois : 66 %.');
        $this->meet($c, ['outcome' => Evaluation::REJECTED]);
        $row = $this->api('GET', '?list=souvent_non_adequats')->assertJsonCount(1, 'rows')->json('rows.0');
        self::assertSame([$c->id, 3, 4], [$row['id'], $row['rejected'], $row['decisions']]);
    }

    public function test_entreprises_a_relancer_et_peu_actives_avec_emplacement(): void
    {
        $r = $this->ref;
        self::assertSame([$r->z->id, $r->y->id], $this->listed('entreprises_peu_actives'));
        $this->configure(['to_evaluate_from' => 2]);
        self::assertSame([], $this->listed('entreprises_a_relancer'));
        $r->passage($r->b, $r->x, $r->e1, '11:30', Passage::TO_EVALUATE);
        $row = $this->api('GET', '?list=entreprises_a_relancer')->assertJsonCount(1, 'rows')->json('rows.0');
        self::assertSame(['id' => $r->x->id, 'name' => 'Entreprise X fictive', 'floor' => '1', 'table' => 'T1', 'passages' => 4, 'to_evaluate' => 2], $row);
    }

    public function test_filtres_campus_et_filiere(): void
    {
        $r = $this->ref;
        self::assertSame([$r->c->id], $this->listed('sans_passage', '&campus_ids[]='.$r->campus['Sud']->id));
        self::assertSame([$r->c->id, $r->f->id], $this->listed('sans_passage', '&filiere_ids[]='.$r->filiere['JAV']->id));
        self::assertSame([$r->f->id], $this->listed('sans_passage', "&filiere_ids[]={$r->filiere['JAV']->id}&campus_ids[]={$r->campus['Nord']->id}"));
        // Les nombres des listes restent ceux de l'événement entier.
        $this->api('GET', '?list=sans_passage&campus_ids[]='.$r->campus['Sud']->id)->assertJsonPath('counts.lists.sans_passage', 3)
            ->assertJsonPath('campuses.0.label', 'Campus Nord')->assertJsonPath('filieres.0.label', 'JAV');
    }

    public function test_liste_de_la_notification_ramenee_a_une_alerte_de_meme_seuil(): void
    {
        foreach ([[1, 'sans_passage', 3], [3, 'peu_de_passages', 4], [2, 'sous_seuil', 4]] as [$below, $list, $rows]) {
            $this->configure(['notify_below' => $below]);
            $this->api('GET', '?list=sous_seuil')->assertJsonPath('list', $list)->assertJsonCount($rows, 'rows');
        }
    }

    public function test_autre_evenement_ignore(): void
    {
        // A a rencontré X à E2 : ce passage ne compte jamais dans E1.
        DB::table('passages')->where('event_id', $this->ref->e1->id)->where('learner_id', $this->ref->a->id)->update(['status' => Passage::CANCELLED]);
        self::assertContains($this->ref->a->id, $this->listed('sans_passage'));
    }

    public function test_avant_pendant_apres_et_sans_evenement_courant(): void
    {
        $this->at('23:59', '2026-12-14');
        $this->api('GET', '?list=sans_passage')->assertJsonPath('phase', 'before')->assertJsonPath('counts', null)->assertJsonPath('rows', [])->assertJsonPath('next_check_at', null);
        $this->at('00:00');
        $this->api('GET')->assertJsonPath('phase', 'day')->assertJsonPath('counts.lists.sans_passage', 3);
        $this->at('09:00', '2026-12-16');
        $this->api('GET', '?list=sans_passage')->assertJsonPath('phase', 'after')->assertJsonCount(3, 'rows')->assertJsonPath('next_check_at', null);
        Event::query()->whereKey($this->ref->e1->id)->first()?->forceFill(['is_current' => false])->save();
        $this->api('GET', '?list=sans_passage')->assertJsonPath('phase', 'none')->assertJsonPath('event', null)->assertJsonPath('rows', []);
    }

    public function test_seuils_par_defaut_de_la_migration(): void
    {
        self::assertSame(['enabled' => true, 'every_hours' => 2, 'start_hour' => 8, 'end_hour' => 18, 'notify_below' => 1, 'few_passages_below' => 3,
            'low_level_tenths' => 20, 'rejected_rate' => 75, 'to_evaluate_from' => 5, 'company_passages_below' => 3], AlertSettings::current()->values());
        $this->api('GET')->assertJsonPath('settings.low_level', 2)->assertJsonPath('settings.hours', [8, 10, 12, 14, 16, 18]);
    }
}
