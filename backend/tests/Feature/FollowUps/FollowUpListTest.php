<?php

namespace Tests\Feature\FollowUps;

use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Models\PassageFollowUpComment;
use App\Services\AuditLogger;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Liste, filtres, compteurs, bandeau et détail du suivi (T-44 ; plan v1.2, décisions 2, 4, 7, 8, 9, 13 à 16).
 * Valeurs attendues ÉCRITES À LA MAIN d'après le jeu de référence, indépendamment de `FollowUpQuery`.
 */
class FollowUpListTest extends FollowUpTestCase
{
    private function setFollowUp(Passage $passage, string $status, ?int $typeId = null): void
    {
        PassageFollowUp::query()->forceCreate(['passage_id' => $passage->id, 'status' => $status, 'opportunity_type_id' => $typeId,
            'revision' => 1, 'updated_by' => $this->cme->id, 'updated_at' => now()]);
    }

    public function test_liste_par_defaut_evenement_courant_annule_compris_valeurs_ecrites_a_la_main(): void
    {
        $r = $this->ref;
        $response = $this->followUps()->assertOk();
        $rows = $response->json('data');

        // Date décroissante ; c1 (annulé) présent ; p5 (autre événement) absent.
        self::assertSame([$r->p['c1']->id, $r->p['p3']->id, $r->p['p2']->id, $r->p['p4']->id, $r->p['p1']->id], array_column($rows, 'id'));
        self::assertSame(['Abandonné (annulé)', 'À l’étude', 'Adéquat', 'Adéquat', 'Adéquat'], array_column(array_column($rows, 'day_choice'), 'label'));
        self::assertSame(['Abandonné', 'En cours', 'En cours', 'En cours', 'En cours'], array_column(array_column($rows, 'status'), 'label'));
        self::assertSame([false, false, false, false, true], array_column(array_column($rows, 'followup'), 'requested'));
        self::assertSame([true, false, false, false, false], array_column($rows, 'cancelled'));
        self::assertSame([0, 0, 0, 0, 0], array_column($rows, 'revision'));

        // Compteurs (décision 8) : 4 passages hors annulés, dont 1 annulé à part ; statuts effectifs, annulé compris.
        $response->assertJsonPath('counters', ['passages' => 4, 'cancelled' => 1, 'in_progress' => 4, 'successful' => 0, 'abandoned' => 1, 'followups' => 1]);
        $response->assertJsonPath('event_ids', [$r->e1->id])->assertJsonPath('total', 5);
        self::assertSame('JobDating 2026/2027 (courant)', $response->json('filters.0.values.0'));
    }

    public function test_recruteur_facultatif_aucune_dependance_ni_personne_inventee(): void
    {
        $r = $this->ref;
        // p1 : entretien demandé, AUCUN recruteur, entreprise SANS contact → ni recruteur ni contact.
        $p1 = collect($this->followUps()->json('data'))->firstWhere('id', $r->p['p1']->id);
        self::assertSame(['requested' => true, 'recruiter' => null, 'company_contact' => null], $p1['followup']);

        // Adéquat puis « Concluant / CDD » sans recruteur : liste, compteurs, filtre du type, détail.
        $cdd = $r->stage; // type fictif quelconque du référentiel
        $this->setStatus($r->p['p1']->id, ['status' => 'concluant', 'opportunity_type_id' => $cdd->id] + $this->current($r->p['p1']->id))->assertOk();
        self::assertSame([$r->p['p1']->id], $this->rowIds(['opportunity_type_ids' => [$cdd->id]]));
        $this->followUps()->assertJsonPath('counters.successful', 1)->assertJsonPath('counters.followups', 1);
        $detail = $this->detail($r->p['p1']->id)->assertOk()->json('data');
        self::assertSame('concluant', $detail['status']['value']);
        self::assertNull($detail['followup']['recruiter']);
        // « Dernière modification par » = le COMPTE entreprise qui a enregistré l'évaluation, jamais une personne.
        self::assertSame(AuditLogger::userLabel($r->x->user), $detail['last_saved']['by']);
        self::assertStringContainsString($r->x->user->username, $detail['last_saved']['by']);

        // Contact de l'entreprise présent : repli affiché comme contact d'entreprise, pas comme recruteur.
        $r->x->forceFill(['contact_name' => 'Contact Fictif', 'contact_email' => 'contact@example.test'])->save();
        $p1 = collect($this->followUps()->json('data'))->firstWhere('id', $r->p['p1']->id);
        self::assertSame(['requested' => true, 'recruiter' => null, 'company_contact' => ['name' => 'Contact Fictif', 'email' => 'contact@example.test']], $p1['followup']);

        // Entretien NON demandé sans recruteur : « Non », aucun contact.
        $p3 = collect($this->followUps()->json('data'))->firstWhere('id', $r->p['p3']->id);
        self::assertSame(['requested' => false, 'recruiter' => null, 'company_contact' => null], $p3['followup']);

        // Recruteur choisi : présenté comme contact à rappeler.
        $recruiter = CompanyRecruiter::query()->forceCreate(['company_id' => $r->y->id, 'name' => 'Recruteur Fictif', 'email' => 'r@example.test', 'phone' => '0600000000', 'job_title' => 'RH']);
        Evaluation::query()->where('passage_id', $r->p['p4']->id)->update(['followup_requested' => true, 'recruiter_id' => $recruiter->id]);
        $p4 = collect($this->followUps()->json('data'))->firstWhere('id', $r->p['p4']->id);
        self::assertSame(['name' => 'Recruteur Fictif', 'job_title' => 'RH', 'email' => 'r@example.test', 'phone' => '0600000000'], $p4['followup']['recruiter']);
        self::assertNull($p4['followup']['company_contact']);

        // T-67 : sans e-mail ni téléphone, le contact de l'entreprise s'ajoute ; avec l'un des deux, non.
        $r->y->forceFill(['contact_name' => 'Contact Y', 'contact_email' => 'y@example.test'])->save();
        foreach ([['email' => null, 'phone' => null], ['email' => 'r@example.test', 'phone' => null], ['email' => null, 'phone' => '0600000000']] as $n => $contacts) {
            $recruiter->forceFill($contacts)->save();
            $p4 = collect($this->followUps()->json('data'))->firstWhere('id', $r->p['p4']->id);
            self::assertSame(['name' => 'Recruteur Fictif', 'job_title' => 'RH'] + $contacts, $p4['followup']['recruiter']);
            self::assertSame($n === 0 ? ['name' => 'Contact Y', 'email' => 'y@example.test'] : null, $p4['followup']['company_contact']);
        }
    }

    public function test_chaque_filtre_et_combinaisons(): void
    {
        $r = $this->ref;
        $this->setFollowUp($r->p['p3'], 'concluant', $r->emploi->id);
        $this->setFollowUp($r->p['p4'], 'abandonne');
        PassageFollowUpComment::query()->forceCreate(['passage_id' => $r->p['p2']->id, 'user_id' => $this->cme->id, 'author_label' => 'Cme Fictive', 'body' => 'Relance fictive']);

        self::assertSame([$r->p['p2']->id, $r->p['p1']->id], $this->rowIds(['statuses' => ['en_cours']]));
        self::assertSame([$r->p['c1']->id, $r->p['p4']->id], $this->rowIds(['statuses' => ['abandonne']]));
        self::assertSame([$r->p['c1']->id, $r->p['p3']->id, $r->p['p4']->id], $this->rowIds(['statuses' => ['abandonne', 'concluant']]));
        self::assertSame([$r->p['c1']->id], $this->rowIds(['day_choices' => ['annule']]));
        self::assertSame([$r->p['p3']->id], $this->rowIds(['day_choices' => ['a_l_etude']]));
        self::assertSame([], $this->rowIds(['day_choices' => ['none']]));
        self::assertSame([$r->p['p1']->id], $this->rowIds(['followup' => 'oui']));
        self::assertSame([$r->p['c1']->id, $r->p['p3']->id, $r->p['p2']->id, $r->p['p4']->id], $this->rowIds(['followup' => 'non']));
        self::assertSame([$r->p['p3']->id], $this->rowIds(['opportunity_type_ids' => [$r->emploi->id]]));
        self::assertSame([$r->p['p4']->id], $this->rowIds(['company_ids' => [$r->y->id]]));
        self::assertSame([$r->p['p3']->id], $this->rowIds(['filiere_ids' => [$r->filiere['PHP']->id]]));
        self::assertSame([$r->p['p3']->id], $this->rowIds(['campus_ids' => [$r->campus['Sud']->id]]));
        self::assertSame([$r->p['p2']->id], $this->rowIds(['with_comments' => 'oui']));
        self::assertNotContains($r->p['p2']->id, $this->rowIds(['with_comments' => 'non']));
        // ET entre filtres, OU entre valeurs.
        self::assertSame([$r->p['p2']->id], $this->rowIds(['statuses' => ['en_cours'], 'company_ids' => [$r->x->id], 'with_comments' => 'oui']));
        self::assertSame([$r->p['p3']->id, $r->p['p4']->id], $this->rowIds(['company_ids' => [$r->x->id, $r->y->id], 'statuses' => ['concluant', 'abandonne'], 'day_choices' => ['a_l_etude', 'retenu']]));
        // Identifiant inconnu : aucun résultat, jamais « tout ».
        self::assertSame([], $this->rowIds(['company_ids' => [999999]]));
        self::assertSame([], $this->rowIds(['event_ids' => [999999]]));
        // Deux événements choisis : p5 en plus.
        self::assertContains($r->p['p5']->id, $this->rowIds(['event_ids' => [$r->e1->id, $r->e2->id]]));
        // Compteurs filtrés.
        $this->followUps(['company_ids' => [$r->x->id]])->assertJsonPath('counters', ['passages' => 3, 'cancelled' => 1, 'in_progress' => 2, 'successful' => 1, 'abandoned' => 1, 'followups' => 1]);
    }

    public function test_annule_remis_en_cours_et_validation(): void
    {
        $r = $this->ref;
        // Passage annulé explicitement remis « En cours » : le statut enregistré l'emporte ; le choix du jour J reste.
        $this->setFollowUp($r->p['c1'], 'en_cours');
        $c1 = collect($this->followUps()->json('data'))->firstWhere('id', $r->p['c1']->id);
        self::assertSame(['en_cours', 'annule'], [$c1['status']['value'], $c1['day_choice']['value']]);
        $this->followUps()->assertJsonPath('counters.in_progress', 5)->assertJsonPath('counters.abandoned', 0)->assertJsonPath('counters.passages', 4);

        foreach ([['statuses' => ['inconnu']], ['day_choices' => ['x']], ['followup' => 'peut-être'], ['sort' => 'cv'], ['company_ids' => ['abc']]] as $query) {
            $this->followUps($query)->assertUnprocessable();
        }
    }

    public function test_pagination_au_dela_de_50_et_tris(): void
    {
        $r = $this->ref;
        for ($i = 0; $i < 55; $i++) {
            $r->passage($r->c, $r->z, $r->e1, sprintf('%02d:%02d', 8 + intdiv($i, 60), $i % 60), Passage::EVALUATED, ['outcome' => Evaluation::REJECTED]);
        }
        $first = $this->followUps()->assertOk();
        $first->assertJsonPath('total', 60)->assertJsonPath('last_page', 2)->assertJsonCount(50, 'data');
        $second = $this->followUps(['page' => 2])->assertJsonCount(10, 'data');
        self::assertSame([], array_intersect(array_column($first->json('data'), 'id'), array_column($second->json('data'), 'id')));

        $byCompany = array_column(array_column($this->followUps(['sort' => 'company', 'direction' => 'asc'])->json('data'), 'company'), 'name');
        self::assertSame($byCompany, collect($byCompany)->sort()->values()->all());
        $this->followUps(['sort' => 'learner'])->assertOk();
        $this->followUps(['sort' => 'status', 'direction' => 'desc'])->assertOk();
    }

    public function test_bandeau_jalons_et_independance_des_filtres(): void
    {
        $r = $this->ref;
        // 16/12 : J+1 de E1 → aucun jalon.
        $this->followUps()->assertJsonPath('banner', []);
        // 21/12 : la veille de J+7 → rien ; 22/12 : J+7.
        Carbon::setTestNow(Carbon::parse('2026-12-21 23:59:00', 'Africa/Casablanca'));
        $this->followUps()->assertJsonPath('banner', []);
        Carbon::setTestNow(Carbon::parse('2026-12-22 00:01:00', 'Africa/Casablanca'));
        $this->followUps()->assertJsonPath('banner', [['event_id' => $r->e1->id, 'event' => 'JobDating 2026/2027', 'milestone' => 7, 'open_count' => 4]]);
        // Indépendant des autres filtres (décision 16) : présent sous le filtre « Concluant ».
        $this->followUps(['statuses' => ['concluant']])->assertJsonPath('banner.0.open_count', 4);
        // J+30 puis J+90.
        Carbon::setTestNow(Carbon::parse('2027-01-14 09:00:00', 'Africa/Casablanca'));
        $this->followUps()->assertJsonPath('banner.0.milestone', 30);
        Carbon::setTestNow(Carbon::parse('2027-03-15 09:00:00', 'Africa/Casablanca'));
        $this->followUps()->assertJsonPath('banner.0.milestone', 90);
        // Plus aucun « En cours » : le bandeau disparaît.
        foreach (['p1', 'p2', 'p3', 'p4'] as $key) {
            $this->setFollowUp($r->p[$key], 'abandonne');
        }
        $this->followUps()->assertJsonPath('banner', []);
        // Deux événements affichés : E2 (10/12/2025) a passé J+90 avec p5 « En cours ».
        $this->followUps(['event_ids' => [$r->e1->id, $r->e2->id]])->assertJsonPath('banner', [['event_id' => $r->e2->id, 'event' => 'JobDating 2025/2026', 'milestone' => 90, 'open_count' => 1]]);
    }

    public function test_detail_evaluation_historique_commentaires_ordonnes(): void
    {
        $r = $this->ref;
        $p1 = $r->p['p1']->id;
        $this->setStatus($p1, ['status' => 'abandonne'] + $this->current($p1))->assertOk();
        $this->setStatus($p1, ['status' => 'concluant', 'opportunity_type_id' => $r->stage->id] + $this->current($p1))->assertOk();
        $at = now();
        foreach (['Premier fictif', 'Deuxième fictif'] as $body) {
            PassageFollowUpComment::query()->forceCreate(['passage_id' => $p1, 'user_id' => $this->cme->id, 'author_label' => 'Cme Fictive', 'body' => $body, 'created_at' => $at, 'updated_at' => $at]);
        }

        $data = $this->detail($p1, $this->cme)->assertOk()->json('data');
        self::assertSame('Adéquat', $data['evaluation']['outcome_label']);
        self::assertSame(['concluant', 2], [$data['status']['value'], $data['revision']]);
        self::assertSame([['abandonne', 'concluant'], ['en_cours', 'abandonne']], array_map(fn ($h) => [$h['from']['value'], $h['to']['value']], $data['history']));
        // Même date : ordre stable par identifiant, du plus récent au plus ancien.
        self::assertSame(['Deuxième fictif', 'Premier fictif'], array_column($data['comments'], 'body'));
        self::assertSame([true, true], array_column($data['comments'], 'mine'));
        self::assertSame([true, true], array_column($data['comments'], 'can_edit'));
        // La Direction lit, sans pouvoir modifier.
        self::assertSame([false, false], array_column($this->detail($p1, $this->direction)->json('data.comments'), 'can_edit'));
        $this->detail(999999)->assertNotFound();
        // L'évaluation de l'entreprise n'a pas bougé.
        self::assertSame(Evaluation::RETAINED, DB::table('evaluations')->where('passage_id', $p1)->value('outcome'));
    }
}
