<?php

namespace Tests\Feature\Passages;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\PassageAttempt;
use App\Models\User;
use App\Services\Alerts\AlertLists;
use App\Services\Exports\CompanyPassagesExport;
use App\Services\Exports\ExportDefinition;
use App\Services\Exports\ExportRunner;
use App\Services\Exports\FollowUpExport;
use App\Services\Exports\StatsExport;
use App\Services\FollowUps\FollowUpService;
use App\Services\Passages\CompanyPassageList;
use App\Services\Stats\StatsService;
use Illuminate\Database\Events\TransactionCommitted;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\FollowUps\FollowUpTestCase;
use Tests\Support\ExportFile;

/**
 * Régularisation d'un passage par l'administrateur (ADM-10, PC-08, RG-ADP-03 ; plan T-43). Données fictives
 * (StatsReference). Jour figé : 16/12/2026, lendemain de l'événement courant E1.
 */
class PassageCorrectionTest extends FollowUpTestCase
{
    private const URL = '/api/v1/passage-corrections';

    /** @param array<string, mixed> $body */
    private function call_(string $method, string $path, array $body = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->admin, 'web')->json($method, $path, $body);
    }

    /** @param array<string, mixed> $over @return array<string, mixed> */
    private function body(array $over = []): array
    {
        return $over + [
            'event_id' => $this->ref->e1->id, 'company_id' => $this->ref->z->id, 'learner_id' => $this->ref->c->id,
            'time' => '11:15', 'attempt_id' => (string) Str::uuid(),
        ];
    }

    /** @param array<string, mixed> $over */
    private function create(array $over = [], ?User $as = null): TestResponse
    {
        return $this->call_('POST', self::URL, $this->body($over), $as);
    }

    /** @param array<string, mixed> $changes */
    private function grade(Passage $passage, array $changes, ?int $shown = null, ?User $as = null): TestResponse
    {
        return $this->call_('PATCH', self::URL."/{$passage->id}/evaluation", $changes + ['save_id' => (string) Str::uuid(), 'shown_learner_id' => $shown ?? $passage->learner_id], $as);
    }

    /** @param array<string, mixed> $over */
    private function move(Passage $passage, Learner $to, array $over = []): TestResponse
    {
        return $this->call_('PATCH', self::URL."/{$passage->id}/learner", $over + ['shown_learner_id' => $passage->learner_id,
            'shown_learner_changed_at' => $passage->learner_changed_at?->toIso8601String(), 'new_learner_id' => $to->id]);
    }

    private function at(string $moment): void
    {
        Carbon::setTestNow(Carbon::parse($moment, Event::TIMEZONE));
    }

    private function p(string $key): Passage
    {
        return Passage::query()->findOrFail($this->ref->p[$key]->id);
    }

    private function audits(AuditAction $action): int
    {
        return AuditLog::query()->where('action', $action->value)->count();
    }

    // ---------------------------------------------------------------- Droits

    /** @return array<string, array{string, string, array<string, mixed>}> */
    private function routes(): array
    {
        $id = $this->ref->p['p2']->id;
        $shown = ['shown_learner_id' => $this->ref->a->id];

        return [
            'choix' => ['GET', self::URL.'/options', []],
            'création' => ['POST', self::URL, $this->body()],
            'lecture' => ['GET', self::URL."/{$id}", []],
            'évaluation' => ['PATCH', self::URL."/{$id}/evaluation", $shown + ['save_id' => (string) Str::uuid(), 'comment' => 'Fictif']],
            'fin' => ['POST', self::URL."/{$id}/finish", $shown],
            'apprenant' => ['PATCH', self::URL."/{$id}/learner", $shown + ['shown_learner_changed_at' => null, 'new_learner_id' => $this->ref->c->id]],
            'annulation' => ['POST', self::URL."/{$id}/cancel", ['shown_learner_id' => $this->ref->c->id]],
        ];
    }

    public function test_les_quatre_autres_roles_et_l_anonyme_sont_refuses_partout(): void
    {
        $before = Passage::query()->count();
        foreach ($this->routes() as $name => [$method, $url, $body]) {
            foreach ([$this->cme, $this->direction, $this->ref->x->user, $this->ref->a->user] as $user) {
                self::assertSame(403, $this->call_($method, $url, $body, $user)->status(), $name);
            }
            $this->app['auth']->forgetGuards();
            self::assertSame(401, $this->json($method, $url, $body)->status(), "{$name}, anonyme");
        }
        self::assertSame($before, Passage::query()->count());
        self::assertSame([Passage::TO_EVALUATE, $this->ref->a->id], [$this->p('p2')->status, $this->p('p2')->learner_id]);
    }

    public function test_l_administrateur_passe_partout(): void
    {
        foreach ($this->routes() as $name => [$method, $url, $body]) {
            self::assertSame($name === 'création' ? 201 : 200, $this->call_($method, $url, $body)->status(), $name);
        }
    }

    public function test_chaque_route_exige_aussi_sa_permission(): void
    {
        $needs = [
            Permission::PassagesCreate->value => ['création'],
            Permission::EvaluationsUpdate->value => ['lecture', 'évaluation', 'fin'],
            Permission::PassagesChangeLearner->value => ['apprenant'],
            Permission::PassagesCancel->value => ['annulation'],
        ];
        $role = SpatieRole::findByName(Role::Administrateur->value);
        foreach ($needs as $permission => $names) {
            $role->revokePermissionTo($permission);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            foreach ($names as $name) {
                [$method, $url, $body] = $this->routes()[$name];
                self::assertSame(403, $this->call_($method, $url, $body, $this->admin->fresh())->status(), "{$name} sans {$permission}");
            }
            $role->givePermissionTo($permission);
        }

        // Les inscrits servent à la création ET au changement d'apprenant : refusés seulement sans les deux.
        $options = fn () => $this->call_('GET', self::URL.'/options', [], $this->admin->fresh())->status();
        foreach ([[Permission::PassagesCreate, 200], [Permission::PassagesChangeLearner, 403]] as [$permission, $status]) {
            $role->revokePermissionTo($permission->value);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            self::assertSame($status, $options(), "choix sans {$permission->value}");
        }
    }

    // ---------------------------------------------------------------- Choix proposés

    public function test_choix_evenements_commences_non_archives_puis_inscrits(): void
    {
        $r = $this->ref;
        $future = $r->event('2027-12-15');
        $r->e3->forceFill(['archived_at' => now()])->save();

        $all = $this->call_('GET', self::URL.'/options')->assertOk()->json('data');
        self::assertSame([$r->e1->id, $r->e2->id], array_column($all['events'], 'id'));
        self::assertSame([[], []], [$all['companies'], $all['learners']]);

        $data = $this->call_('GET', self::URL."/options?event_id={$r->e1->id}")->assertOk()->json('data');
        self::assertSame([$r->x->id, $r->y->id, $r->z->id], array_column($data['companies'], 'id'));
        // D (désactivé) est proposé et signalé ; F (supprimé) et G (retiré) ne le sont pas.
        self::assertSame([$r->a->id, $r->b->id, $r->c->id, $r->d->id], array_column($data['learners'], 'id'));
        self::assertSame(['actif', 'actif', 'actif', 'desactive'], array_column($data['learners'], 'account'));
        self::assertStringNotContainsString('ST0000', (string) json_encode($data));
        self::assertStringNotContainsString('@example.test', (string) json_encode($data));

        foreach ([$future->id, $r->e3->id, 999999] as $id) {
            $this->call_('GET', self::URL."/options?event_id={$id}")->assertNotFound();
        }
    }

    // ---------------------------------------------------------------- Création

    public function test_creation_au_nom_de_l_entreprise(): void
    {
        $r = $this->ref;
        $data = $this->create()->assertCreated()->json('data');

        self::assertSame(['a_evaluer', true, null, 'created', true, null],
            [$data['status'], $data['start_time_known'], $data['ended_at'], $data['admin_mention'], $data['can_write'], $data['evaluation']]);
        self::assertSame([$r->z->id, $r->c->id], [$data['company']['id'], $data['learner']['id']]);
        $passage = Passage::query()->findOrFail($data['id']);
        self::assertSame('2026-12-15 11:15', $passage->started_at->setTimezone(Event::TIMEZONE)->format('Y-m-d H:i'));
        self::assertSame([$this->admin->id, true], [$passage->created_by, $passage->created_by_admin]);

        $log = AuditLog::query()->where('action', AuditAction::PassageCreatedByAdmin->value)->sole();
        self::assertSame([$this->admin->id, $passage->id, '11:15'], [$log->user_id, $log->subject_id, $log->new_values['debut']]);
        self::assertSame(0, $this->audits(AuditAction::PassageStarted));
    }

    public function test_creation_compte_dans_statistiques_alertes_et_listes(): void
    {
        $r = $this->ref;
        $alerts = fn () => app(AlertLists::class)->hasPassages($r->e3->id);
        self::assertFalse($alerts());
        self::assertSame(4, $this->stats('overview')->json('counters.passages'));

        $this->create()->assertCreated();
        $this->create(['event_id' => $r->e3->id, 'company_id' => $r->y->id])->assertCreated();

        self::assertTrue($alerts());
        self::assertSame(5, $this->stats('overview')->json('counters.passages'));
        self::assertSame(3, $this->stats('overview')->json('counters.learners'));
        self::assertSame(1, $this->call_('GET', '/api/v1/me/passages', [], $r->z->user)->assertOk()->json('counts.passages'));
        self::assertCount(2, $this->call_('GET', '/api/v1/me/learner-passages', [], $r->c->user)->assertOk()->json('data'));
        self::assertContains('created', array_column($this->followUps()->json('data'), 'admin_mention'));
    }

    public function test_bornes_du_jour_j_et_archive(): void
    {
        $this->at('2026-12-14 23:59:59');
        $this->create()->assertStatus(409)->assertJsonPath('code', 'event_not_started');
        $this->grade($this->p('p2'), ['comment' => 'Fictif'])->assertStatus(409)->assertJsonPath('code', 'event_not_started');
        $this->at('2026-12-15 11:16:00');
        $this->create()->assertCreated();
        $this->at('2027-06-01 09:00:00');
        $this->create(['learner_id' => $this->ref->b->id])->assertCreated();

        $this->ref->e1->forceFill(['is_current' => false, 'archived_at' => now()])->save();
        $p2 = $this->p('p2');
        $shown = ['shown_learner_id' => $p2->learner_id];
        foreach ([
            $this->create(['learner_id' => $this->ref->d->id]), $this->grade($p2, ['comment' => 'Fictif']), $this->move($p2, $this->ref->c),
            $this->call_('POST', self::URL."/{$p2->id}/finish", $shown), $this->call_('POST', self::URL."/{$p2->id}/cancel", $shown),
        ] as $response) {
            $response->assertStatus(409)->assertJsonPath('code', 'event_archived');
        }
        // Lecture toujours possible, sans droit d'écrire.
        $this->call_('GET', self::URL."/{$p2->id}")->assertOk()->assertJsonPath('data.can_write', false)->assertJsonPath('data.event.archived', true);
    }

    public function test_heure_future_refusee_et_contenu_invalide(): void
    {
        $this->at('2026-12-15 11:00:00');
        $this->create(['time' => '11:01'])->assertStatus(422)->assertJsonValidationErrors('time');
        $this->create(['time' => '11:00'])->assertCreated();
        foreach ([['time' => '25:00'], ['time' => '9:00'], ['time' => ''], ['company_id' => null], ['learner_id' => 'x'], ['event_id' => 999999], ['attempt_id' => 'x']] as $over) {
            $response = $this->create($over + ['learner_id' => $this->ref->b->id]);
            // Chaîne vide : convertie en null par Laravel, donc « heure inconnue » explicite.
            $over === ['time' => ''] ? $response->assertCreated() : $response->assertStatus(422)->assertJsonValidationErrors(array_key_first($over));
        }
        $body = $this->body(['learner_id' => $this->ref->a->id]);
        unset($body['time']);
        $this->call_('POST', self::URL, $body)->assertStatus(422)->assertJsonValidationErrors('time');
    }

    public function test_inscriptions_exigees_mais_compte_desactive_accepte(): void
    {
        $r = $this->ref;
        $this->create(['learner_id' => $r->g->id])->assertStatus(422)->assertJsonValidationErrors('learner_id');
        $this->create(['learner_id' => $r->f->id])->assertStatus(422)->assertJsonValidationErrors('learner_id');
        $this->create(['event_id' => $r->e2->id])->assertStatus(422)->assertJsonValidationErrors('company_id');
        $this->create(['event_id' => $r->e2->id, 'company_id' => $r->x->id])->assertStatus(422)->assertJsonValidationErrors('learner_id');
        $this->create(['learner_id' => $r->d->id])->assertCreated()->assertJsonPath('data.learner.account', 'desactive');
        // Ancien événement, non courant : accepté.
        $this->create(['event_id' => $r->e2->id, 'company_id' => $r->x->id, 'learner_id' => $r->d->id])->assertCreated();
    }

    public function test_rencontre_deja_enregistree_a_confirmer_avec_le_bon_nombre(): void
    {
        $r = $this->ref;
        $pair = ['company_id' => $r->x->id, 'learner_id' => $r->a->id];
        $this->create($pair)->assertStatus(409)->assertJsonPath('code', 'meeting_exists')->assertJsonPath('meetings', 2);
        $this->create($pair + ['confirmed_meetings' => 1])->assertStatus(409)->assertJsonPath('meetings', 2);
        $this->create($pair + ['confirmed_meetings' => 2])->assertCreated();
        // Un passage annulé ne compte pas.
        Passage::query()->whereKey($r->p['p4']->id)->update(['status' => Passage::CANCELLED]);
        $this->create(['company_id' => $r->y->id, 'learner_id' => $r->a->id])->assertCreated();
    }

    public function test_double_envoi_un_seul_passage_et_identifiant_reutilise_refuse(): void
    {
        $attempt = ['attempt_id' => (string) Str::uuid()];
        $id = $this->create($attempt)->assertCreated()->json('data.id');
        self::assertSame($id, $this->create($attempt)->assertOk()->json('data.id'));
        foreach ([['time' => '11:16'], ['time' => null], ['learner_id' => $this->ref->b->id], ['company_id' => $this->ref->y->id]] as $over) {
            $this->create($attempt + $over)->assertStatus(422)->assertJsonValidationErrors('attempt_id');
        }
        self::assertSame([1, 1], [Passage::query()->where('created_by_admin', true)->count(), $this->audits(AuditAction::PassageCreatedByAdmin)]);
    }

    public function test_le_filet_des_dix_secondes_n_associe_jamais_un_passage_de_l_administration(): void
    {
        $this->at('2026-12-15 11:15:05');
        $created = $this->create()->assertCreated()->json('data.id');
        $started = $this->call_('POST', '/api/v1/me/passages', ['learner_id' => $this->ref->c->id, 'attempt_id' => (string) Str::uuid()], $this->ref->z->user);
        self::assertNotSame($created, $started->assertCreated()->json('data.id'));
    }

    public function test_creation_renvoyee_apres_un_changement_d_apprenant_refusee(): void
    {
        $attempt = ['attempt_id' => (string) Str::uuid()];
        $id = $this->create($attempt)->assertCreated()->json('data.id');
        $this->move(Passage::query()->findOrFail($id), $this->ref->b)->assertOk();
        $this->create($attempt)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
        self::assertSame(1, Passage::query()->where('created_by_admin', true)->count());
    }

    // ---------------------------------------------------------------- Heure inconnue

    public function test_heure_inconnue_dans_chaque_reponse(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 18:00:00');
        $created = $this->create(['time' => null])->assertCreated()->assertJsonPath('data.start_time_known', false)->json('data');
        $id = $created['id'];
        self::assertSame('2026-12-15 00:00', Carbon::parse($created['started_at'])->setTimezone(Event::TIMEZONE)->format('Y-m-d H:i'));

        $company = $r->z->user;
        $this->call_('GET', "/api/v1/me/passages/{$id}", [], $company)->assertOk()->assertJsonPath('data.start_time_known', false)->assertJsonPath('data.admin_mention', 'created');
        $this->call_('GET', '/api/v1/me/passages', [], $company)->assertJsonPath('data.0.start_time_known', false)->assertJsonPath('data.0.admin_mention', 'created');
        $this->call_('GET', '/api/v1/me/passages?view=learners', [], $company)->assertJsonPath('data.0.last.start_time_known', false);
        $this->call_('GET', '/api/v1/me/passages/summary', [], $company)->assertJsonPath('recent.0.start_time_known', false);
        $sheet = $this->call_('GET', "/api/v1/me/event-learners/{$r->c->id}", [], $company)->assertOk()->json();
        self::assertFalse(data_get($sheet, 'data.last_meeting.start_time_known') ?? data_get($sheet, 'last_meeting.start_time_known'));
        self::assertFalse(self::row($this->followUps()->json('data'), $id)['start_time_known']);
        $this->detail($id)->assertJsonPath('data.start_time_known', false);
        $this->stats("learners/{$r->c->id}")->assertJsonPath('passages.0.start_time_known', false);
        $this->stats("companies/{$r->z->id}")->assertJsonPath('learners.0.passages.0.start_time_known', false);

        // Apprenant : heure inconnue, mais JAMAIS l'intervention de l'administration (RG-ADP-03).
        $mine = $this->call_('GET', '/api/v1/me/learner-passages', [], $r->c->user)->assertOk();
        self::assertFalse($mine->json('data.0.passages.0.start_time_known'));
        self::assertStringNotContainsString('admin', (string) $mine->getContent());

        // Un passage démarré par l'entreprise garde son heure.
        self::assertTrue(self::row($this->followUps()->json('data'), $r->p['p1']->id)['start_time_known']);
    }

    public function test_heure_inconnue_dans_les_exports(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 18:00:00');
        $this->create(['time' => null])->assertCreated();
        $expected = '15/12/2026 · heure non renseignée';
        $cells = function (ExportDefinition $export, User $as): string {
            $prepared = app(ExportRunner::class)->prepare($export, $as);
            try {
                return (string) json_encode(ExportFile::read($prepared->path), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            } finally {
                $prepared->dir->release();
            }
        };

        foreach (CompanyPassagesExport::VIEWS as $view) {
            $file = $cells(new CompanyPassagesExport(app(CompanyPassageList::class), $r->z->user, [], $view, 'xlsx'), $r->z->user);
            self::assertStringContainsString($expected, $file);
            self::assertStringNotContainsString('00:00', $file);
        }
        $followUp = $cells(new FollowUpExport(app(FollowUpService::class), [], 'xlsx', 'date', 'desc', null), $this->admin);
        self::assertStringContainsString($expected, $followUp);
        self::assertStringContainsString('15/12/2026 09:00', $followUp);
        self::assertStringNotContainsString('00:00', $followUp);
        foreach ([['xlsx', null], ['csv', 'passages']] as [$format, $view]) {
            $stats = $cells(new StatsExport(app(StatsService::class), [], $format, $view), $this->admin);
            self::assertStringContainsString($expected, $stats);
            self::assertStringContainsString('15/12/2026 09:00', $stats);
            self::assertStringNotContainsString('00:00', $stats);
        }
    }

    // ---------------------------------------------------------------- Évaluation, fin, annulation

    public function test_evaluation_par_l_administrateur_apres_le_jour_j(): void
    {
        $r = $this->ref;
        $recruiter = CompanyRecruiter::query()->forceCreate(['company_id' => $r->x->id, 'name' => 'Recruteur Fictif']);
        $p2 = $this->p('p2');
        $save = (string) Str::uuid();
        $changes = ['save_id' => $save, 'outcome' => Evaluation::CONSIDERING, 'level_fit' => 3, 'followup_requested' => true, 'recruiter_id' => $recruiter->id];
        $this->grade($p2, $changes)->assertOk()->assertJsonPath('data.outcome', Evaluation::CONSIDERING)->assertJsonPath('replayed', false);
        $this->grade($p2, $changes)->assertOk()->assertJsonPath('replayed', true);

        $log = AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->sole();
        self::assertSame($this->admin->id, $log->user_id);
        $this->call_('GET', self::URL."/{$p2->id}")->assertJsonPath('data.admin_mention', 'updated')->assertJsonPath('data.status', 'a_evaluer')
            ->assertJsonPath('data.options.last_recruiter_id', null);
        // Le choix de l'administrateur ne devient pas le recruteur habituel de l'entreprise.
        self::assertNull($r->x->fresh()?->last_recruiter_id);
        self::assertSame(1, $this->stats('companies')->json('total.considering') - 1);
        // L'entreprise voit la mention et l'évaluation.
        $this->call_('GET', "/api/v1/me/passages/{$p2->id}", [], $r->x->user)->assertJsonPath('data.admin_mention', 'updated')->assertJsonPath('data.evaluation.outcome', Evaluation::CONSIDERING);
        // Elle ne peut toujours rien modifier après le jour J.
        $this->call_('PATCH', "/api/v1/me/passages/{$p2->id}/evaluation", ['save_id' => (string) Str::uuid(), 'comment' => 'x'], $r->x->user)->assertStatus(409)->assertJsonPath('code', 'passage_closed');
    }

    public function test_memes_regles_de_grille_que_l_entreprise(): void
    {
        $other = CompanyRecruiter::query()->forceCreate(['company_id' => $this->ref->y->id, 'name' => 'Autre Fictif']);
        $p2 = $this->p('p2');
        $this->grade($p2, ['level_fit' => 5])->assertStatus(422)->assertJsonValidationErrors('level_fit');
        $this->grade($p2, ['outcome' => Evaluation::REJECTED, 'opportunity_id' => $this->ref->stage->id])->assertStatus(422)->assertJsonValidationErrors('opportunity_id');
        $this->grade($p2, ['followup_requested' => true, 'recruiter_id' => $other->id])->assertStatus(422)->assertJsonValidationErrors('recruiter_id');
        $this->grade($p2, ['comment' => str_repeat('a', 2001)])->assertStatus(422)->assertJsonValidationErrors('comment');
        $this->call_('PATCH', self::URL."/{$p2->id}/evaluation", ['save_id' => (string) Str::uuid(), 'comment' => 'x'])->assertStatus(422)->assertJsonValidationErrors('shown_learner_id');
        $this->grade($p2, [])->assertStatus(422);
        self::assertNull($this->p('p2')->admin_updated_at);
    }

    public function test_marquer_evalue_sans_heure_de_fin_puis_annuler(): void
    {
        $p2 = $this->p('p2');
        $shown = ['shown_learner_id' => $p2->learner_id];
        foreach ([1, 2] as $_) {
            $this->call_('POST', self::URL."/{$p2->id}/finish", $shown)->assertOk()->assertJsonPath('data.status', 'evalue')->assertJsonPath('data.ended_at', null)->assertJsonPath('data.admin_mention', 'updated');
        }
        self::assertSame(1, $this->audits(AuditAction::PassageFinished));

        foreach ([1, 2] as $_) {
            $this->call_('POST', self::URL."/{$p2->id}/cancel", $shown)->assertOk()->assertJsonPath('data.status', 'annule')
                ->assertJsonPath('data.cancelled_by_admin', true)->assertJsonPath('data.can_write', false);
        }
        self::assertSame([1, $this->admin->id], [$this->audits(AuditAction::PassageCancelled), $this->p('p2')->cancelled_by]);
        self::assertSame(3, $this->stats('overview')->json('counters.passages'));
        $this->detail($p2->id)->assertJsonPath('data.cancelled_by_admin', true);
        // Définitif : plus aucune écriture.
        $this->grade($p2, ['comment' => 'x'])->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');
        $this->move($p2, $this->ref->c)->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');
        // Annulé par l'entreprise : jamais attribué à l'administration.
        $this->detail($this->ref->p['c1']->id)->assertJsonPath('data.cancelled_by_admin', false);
    }

    public function test_passage_inconnu_404(): void
    {
        $shown = ['shown_learner_id' => $this->ref->a->id];
        $url = self::URL.'/999999';
        $this->call_('GET', $url)->assertNotFound();
        $this->call_('PATCH', "{$url}/evaluation", $shown + ['save_id' => (string) Str::uuid(), 'comment' => 'x'])->assertNotFound();
        $this->call_('POST', "{$url}/finish", $shown)->assertNotFound();
        $this->call_('POST', "{$url}/cancel", $shown)->assertNotFound();
        $this->call_('PATCH', "{$url}/learner", $shown + ['shown_learner_changed_at' => null, 'new_learner_id' => $this->ref->b->id])->assertNotFound();
    }

    // ---------------------------------------------------------------- Changement d'apprenant

    public function test_changer_l_apprenant_garde_evaluation_suivi_et_commentaires(): void
    {
        $r = $this->ref;
        $p1 = $this->p('p1');
        $this->call_('POST', "/api/v1/follow-ups/{$p1->id}/comments", ['body' => 'Suivi fictif'], $this->cme)->assertCreated();
        $this->setStatus($p1->id, ['status' => 'abandonne', 'opportunity_type_id' => null] + $this->current($p1->id))->assertOk();

        $this->move($p1, $r->c)->assertOk()->assertJsonPath('data.learner.id', $r->c->id)->assertJsonPath('data.admin_mention', 'updated')
            ->assertJsonPath('data.evaluation.comment', 'Commentaire fictif');
        // Même demande renvoyée après une réponse perdue : sans effet.
        $this->move($p1, $r->c)->assertOk();
        self::assertSame(1, $this->audits(AuditAction::PassageLearnerChanged));
        $log = AuditLog::query()->where('action', AuditAction::PassageLearnerChanged->value)->sole();
        self::assertSame(['Prénom A Fictif-A', 'Prénom C Fictif-C'], [$log->old_values['apprenant'], $log->new_values['apprenant']]);

        $this->detail($p1->id)->assertJsonPath('data.learner.id', $r->c->id)->assertJsonPath('data.status.value', 'abandonne')->assertJsonPath('data.comments.0.body', 'Suivi fictif');
        // Statistiques et listes suivent le nouvel apprenant ; événement, entreprise et heure ne changent pas.
        self::assertSame(3, $this->stats('overview')->json('counters.learners'));
        self::assertCount(1, $this->call_('GET', '/api/v1/me/learner-passages', [], $r->c->user)->json('data'));
        $fresh = $this->p('p1');
        self::assertSame([$p1->event_id, $p1->company_id, true], [$fresh->event_id, $fresh->company_id, $fresh->started_at->equalTo($p1->started_at)]);
    }

    public function test_changer_l_apprenant_refus(): void
    {
        $r = $this->ref;
        $p3 = $this->p('p3');
        $this->move($p3, $r->g)->assertStatus(422)->assertJsonValidationErrors('learner_id');
        $this->move($p3, $r->a)->assertStatus(409)->assertJsonPath('code', 'meeting_exists')->assertJsonPath('meetings', 2);
        // Apprenant affiché dépassé : refus, même avec confirmation.
        $this->move($p3, $r->a, ['shown_learner_id' => $r->c->id, 'confirmed_meetings' => 2])->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
        self::assertSame($r->b->id, $this->p('p3')->learner_id);
        $this->move($p3, $r->a, ['confirmed_meetings' => 2])->assertOk();
        $this->move($this->p('p1'), $r->d)->assertOk();
    }

    public function test_grille_vide_enregistree_sans_evaluation(): void
    {
        $p3 = $this->p('p3');
        Evaluation::query()->where('passage_id', $p3->id)->delete();
        $this->call_('PATCH', self::URL."/{$p3->id}/evaluation", ['shown_learner_id' => $p3->learner_id, 'save_id' => (string) Str::uuid(), 'outcome' => null, 'comment' => ' '])
            ->assertOk()->assertJsonPath('data', null);
        self::assertNull($this->p('p3')->admin_updated_at);
        self::assertSame(0, Evaluation::query()->where('passage_id', $p3->id)->count());
    }

    /** Réponse perdue, changement défait par un autre administrateur, puis première demande renvoyée (revue, constat 5). */
    public function test_changement_renvoye_ne_defait_pas_une_correction_intermediaire(): void
    {
        $r = $this->ref;
        $shown = $this->p('p1');
        $this->move($shown, $r->c)->assertOk();
        $this->at('2026-12-16 10:05:00');
        $this->move($this->p('p1'), $r->a, ['confirmed_meetings' => 1])->assertOk();

        $this->move($shown, $r->c)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
        self::assertSame([$r->a->id, 2], [$this->p('p1')->learner_id, $this->audits(AuditAction::PassageLearnerChanged)]);
        // L'écran relu connaît la dernière date : un nouveau changement voulu passe.
        $data = $this->call_('GET', self::URL."/{$shown->id}")->assertOk()->json('data');
        $this->move($this->p('p1'), $r->c, ['shown_learner_changed_at' => $data['learner_changed_at']])->assertOk();
        $this->call_('PATCH', self::URL."/{$shown->id}/learner", ['shown_learner_id' => $r->c->id, 'new_learner_id' => $r->d->id])
            ->assertStatus(422)->assertJsonValidationErrors('shown_learner_changed_at');
    }

    /** A → B (réponse perdue), B → A dans la MÊME seconde, puis première demande renvoyée (contre-revue 1, constat 4). */
    public function test_aller_retour_dans_la_meme_seconde_jamais_defait(): void
    {
        $r = $this->ref;
        // Passage déjà corrigé une fois : la date n'est plus vide au départ.
        $this->move($this->p('p1'), $r->c)->assertOk();
        $shown = $this->p('p1');
        $this->move($shown, $r->d)->assertOk();
        $this->move($this->p('p1'), $r->c)->assertOk();
        $audits = $this->audits(AuditAction::PassageLearnerChanged);

        $this->move($shown, $r->d)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
        self::assertSame([$r->c->id, $audits], [$this->p('p1')->learner_id, $this->audits(AuditAction::PassageLearnerChanged)]);
    }

    /** Alertes et statistiques recalculées après chaque action de l'administration. */
    public function test_alertes_et_statistiques_suivent_changement_et_annulation(): void
    {
        $r = $this->ref;
        $without = function (): array {
            $this->app['auth']->forgetGuards();

            return array_column($this->actingAs($this->cme, 'web')->getJson('/api/v1/alerts?list=sans_passage')->assertOk()->json('rows'), 'id');
        };
        self::assertContains($r->c->id, $without());
        self::assertNotContains($r->b->id, $without());

        $this->move($this->p('p3'), $r->c)->assertOk();
        self::assertNotContains($r->c->id, $without());
        self::assertContains($r->b->id, $without());
        $passages = $this->stats('overview')->json('counters.passages');

        $this->call_('POST', self::URL."/{$this->p('p3')->id}/cancel", ['shown_learner_id' => $r->c->id])->assertOk();
        self::assertContains($r->c->id, $without());
        self::assertSame($passages - 1, $this->stats('overview')->json('counters.passages'));
    }

    /** @return array<string, array{string}> */
    public static function companyWrites(): array
    {
        return ['évaluation' => ['evaluation'], 'fin' => ['finish'], 'annulation' => ['cancel']];
    }

    /** L'écran de l'entreprise, ouvert avant le changement, ne peut plus rien écrire sur le nouvel apprenant. */
    #[DataProvider('companyWrites')]
    public function test_entreprise_protegee_apres_un_changement_d_apprenant(string $action): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 12:00:00');
        $p2 = $this->p('p2');
        $write = fn (array $shown) => $action === 'evaluation'
            ? $this->call_('PATCH', "/api/v1/me/passages/{$p2->id}/evaluation", $shown + ['save_id' => (string) Str::uuid(), 'comment' => 'Pour A'], $r->x->user)
            : $this->call_('POST', "/api/v1/me/passages/{$p2->id}/{$action}", $shown, $r->x->user);

        $this->move($p2, $r->c)->assertOk();
        // Page à jour (envoie l'apprenant affiché) puis page ouverte avant la mise à jour (n'envoie rien).
        foreach ([['shown_learner_id' => $r->a->id], []] as $shown) {
            $write($shown)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
        }
        self::assertSame([Passage::TO_EVALUATE, null], [$this->p('p2')->status, Evaluation::query()->where('passage_id', $p2->id)->value('comment')]);
        $write(['shown_learner_id' => $r->c->id])->assertOk();
    }

    public function test_page_ancienne_acceptee_si_l_apprenant_n_a_pas_change(): void
    {
        $this->at('2026-12-15 12:00:00');
        $p2 = $this->p('p2');
        $this->grade($p2, ['comment' => 'Administration'])->assertOk();
        $this->call_('PATCH', "/api/v1/me/passages/{$p2->id}/evaluation", ['save_id' => (string) Str::uuid(), 'comment' => 'Entreprise'], $this->ref->x->user)->assertOk();
        $this->call_('POST', "/api/v1/me/passages/{$p2->id}/finish", [], $this->ref->x->user)->assertOk();
    }

    public function test_reprise_d_un_demarrage_jamais_le_passage_d_un_autre_apprenant(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 12:00:00');
        $attempt = ['learner_id' => $r->a->id, 'attempt_id' => (string) Str::uuid(), 'new_meeting' => true];
        $id = $this->call_('POST', '/api/v1/me/passages', $attempt, $r->x->user)->assertCreated()->json('data.id');
        $this->move(Passage::query()->findOrFail($id), $r->c)->assertOk();
        $this->call_('POST', '/api/v1/me/passages', $attempt, $r->x->user)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
    }

    /** Sauvegarde enregistrée, réponse perdue, apprenant changé, même envoi répété (revue, constat 3). */
    public function test_sauvegarde_renvoyee_ne_montre_jamais_l_evaluation_du_nouvel_apprenant(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 12:00:00');
        $p2 = $this->p('p2');
        $body = ['save_id' => (string) Str::uuid(), 'comment' => 'Pour A'];
        $save = fn (array $shown) => $this->call_('PATCH', "/api/v1/me/passages/{$p2->id}/evaluation", $body + $shown, $r->x->user);
        $shown = ['shown_learner_id' => $r->a->id];
        $save($shown)->assertOk()->assertJsonPath('replayed', false);
        $save($shown)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('data.comment', 'Pour A');
        // Page ouverte avant la mise à jour, apprenant inchangé : le renvoi reste reconnu.
        $save([])->assertOk()->assertJsonPath('replayed', true);

        $this->move($p2, $r->c)->assertOk();
        $this->grade($this->p('p2'), ['comment' => 'Pour C'])->assertOk();
        foreach ([$shown, []] as $old) {
            $response = $save($old)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
            self::assertStringNotContainsString('Pour C', (string) $response->getContent());
        }
        self::assertSame('Pour C', Evaluation::query()->where('passage_id', $p2->id)->value('comment'));
    }

    /** Hors périmètre : même 404 qu'un apprenant inconnu, sans dire ce qu'est devenu le passage (contre-revue 2, constat 3). */
    public function test_demarrage_renvoye_hors_perimetre_toujours_404(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 12:00:00');
        $start = fn (Learner $l, string $attempt) => $this->call_('POST', '/api/v1/me/passages', ['learner_id' => $l->id, 'attempt_id' => $attempt, 'new_meeting' => true], $r->z->user);
        [$moved, $cancelled] = [(string) Str::uuid(), (string) Str::uuid()];
        $first = $start($r->a, $moved)->assertCreated()->json('data.id');
        $second = $start($r->b, $cancelled)->assertCreated()->json('data.id');
        $this->move(Passage::query()->findOrFail($first), $r->c, ['confirmed_meetings' => 1])->assertOk();
        $this->call_('POST', "/api/v1/me/passages/{$second}/cancel", [], $r->z->user)->assertOk();
        // Encore inscrits : l'état est expliqué.
        $start($r->a, $moved)->assertStatus(409)->assertJsonPath('code', 'passage_learner_changed');
        $start($r->b, $cancelled)->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');

        EventLearner::query()->where('event_id', $r->e1->id)->where('learner_id', $r->a->id)->update(['removed_at' => now()]);
        $r->b->user->forceFill(['deactivated_at' => now()])->save();
        $unknown = $this->call_('POST', '/api/v1/me/passages', ['learner_id' => 999999, 'attempt_id' => (string) Str::uuid()], $r->z->user)->assertNotFound()->json();
        foreach ([[$r->a, $moved], [$r->b, $cancelled], [$r->a, $cancelled]] as [$learner, $attempt]) {
            self::assertSame($unknown, $start($learner, $attempt)->assertNotFound()->json());
        }
    }

    /** L'entreprise démarre pour A, l'administration met C, puis l'entreprise démarre pour C dans les dix secondes (constat 4). */
    public function test_le_filet_des_dix_secondes_n_associe_jamais_un_passage_reaffecte(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 12:00:00');
        $start = fn (Learner $l) => $this->call_('POST', '/api/v1/me/passages', ['learner_id' => $l->id, 'attempt_id' => (string) Str::uuid()], $r->z->user);
        $first = $start($r->a)->assertCreated()->json('data.id');
        // Double clic ordinaire : toujours un seul passage.
        self::assertSame($first, $start($r->a)->assertOk()->json('data.id'));
        $this->move(Passage::query()->findOrFail($first), $r->c)->assertOk();
        $this->at('2026-12-15 12:00:02');
        self::assertNotSame($first, $start($r->c)->assertCreated()->json('data.id'));
        self::assertSame(2, Passage::query()->where('company_id', $r->z->id)->where('learner_id', $r->c->id)->count());
    }

    /** Correction validée juste APRÈS la transaction, avant l'envoi de la réponse (constats 3 et 4). */
    public function test_reponse_jamais_melangee_avec_une_correction_suivante(): void
    {
        $r = $this->ref;
        $this->at('2026-12-15 12:00:00');
        $after = function (int $id, callable $request): TestResponse {
            $armed = true;
            DB::connection()->getEventDispatcher()->listen(TransactionCommitted::class, function () use (&$armed, $id): void {
                if ($armed) {
                    $armed = false;
                    DB::table('passages')->where('id', $id)->update(['learner_id' => $this->ref->c->id, 'learner_changed_at' => now()]);
                    DB::table('evaluations')->where('passage_id', $id)->update(['comment' => 'Pour C']);
                }
            });
            $response = $request();
            self::assertFalse($armed);

            return $response;
        };
        $p2 = $this->p('p2');
        $x = $r->x->user;
        $save = ['save_id' => (string) Str::uuid(), 'comment' => 'Pour A', 'shown_learner_id' => $r->a->id];
        $after($p2->id, fn () => $this->call_('PATCH', "/api/v1/me/passages/{$p2->id}/evaluation", $save, $x))
            ->assertOk()->assertJsonPath('data.comment', 'Pour A');

        $attempt = ['learner_id' => $r->a->id, 'attempt_id' => (string) Str::uuid(), 'new_meeting' => true];
        $id = $this->call_('POST', '/api/v1/me/passages', $attempt, $x)->assertCreated()->json('data.id');
        $this->call_('PATCH', "/api/v1/me/passages/{$id}/evaluation", ['save_id' => (string) Str::uuid(), 'comment' => 'Début A'], $x)->assertOk();
        $after($id, fn () => $this->call_('POST', '/api/v1/me/passages', $attempt, $x))
            ->assertOk()->assertJsonPath('data.learner.id', $r->a->id)->assertJsonPath('data.evaluation.comment', 'Début A');
    }

    // ---------------------------------------------------------------- Panne et migration

    public function test_panne_du_journal_rien_n_est_ecrit(): void
    {
        $p1 = $this->p('p1');
        $before = [Passage::query()->count(), PassageAttempt::query()->count()];
        $broken = true;
        AuditLog::creating(function () use (&$broken): void {
            if ($broken) {
                throw new \RuntimeException('Panne fictive');
            }
        });
        try {
            $this->create()->assertStatus(500);
            $this->move($p1, $this->ref->c)->assertStatus(500);
            $this->call_('POST', self::URL."/{$p1->id}/cancel", ['shown_learner_id' => $p1->learner_id])->assertStatus(500);
            $this->grade($p1, ['comment' => 'Perdu'])->assertStatus(500);
        } finally {
            $broken = false;
        }
        self::assertSame($before, [Passage::query()->count(), PassageAttempt::query()->count()]);
        $fresh = $this->p('p1');
        self::assertSame([$p1->learner_id, Passage::EVALUATED, null], [$fresh->learner_id, $fresh->status, $fresh->admin_updated_at]);
        self::assertSame('Commentaire fictif', DB::table('evaluations')->where('passage_id', $p1->id)->value('comment'));
    }

    public function test_passages_existants_inchanges_par_la_migration(): void
    {
        foreach (Passage::query()->get() as $passage) {
            self::assertSame([true, false, false, null, null], [$passage->start_time_known, $passage->created_by_admin, $passage->cancelled_by_admin, $passage->admin_updated_at, $passage->learner_changed_at]);
            self::assertNull($passage->adminMention());
        }
    }
}
