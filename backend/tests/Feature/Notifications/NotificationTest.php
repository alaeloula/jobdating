<?php

namespace Tests\Feature\Notifications;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\EventLearner;
use App\Models\NotificationMessage;
use App\Models\NotificationRecipient;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Notifications\NotificationInbox;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use RuntimeException;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\Stats\StatsTestCase;

/**
 * Notifications internes (NOTIF-01, T-41). Données FICTIVES (StatsReference) : E1 (courant) avec X, Y, Z et les
 * inscrits A, B, C ; D (compte désactivé), F (compte supprimé) et G (retiré) ne reçoivent jamais rien.
 */
class NotificationTest extends StatsTestCase
{
    private const SECRET = 'Texte fictif confidentiel';

    private User $cme;

    private User $cme2;

    private User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        $this->cme = User::factory()->withRole(Role::Cme)->create(['first_name' => 'Personne', 'last_name' => 'Fictive']);
        $this->cme2 = User::factory()->withRole(Role::Cme)->create();
        $this->direction = User::factory()->withRole(Role::Direction)->create();
    }

    /** @param array<string, mixed> $body */
    private function call_(string $method, string $uri = '', array $body = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->cme, 'web')->json($method, '/api/v1/notifications'.$uri, $body);
    }

    /** @param array<string, mixed> $over @return array<string, mixed> */
    private function body(array $over = []): array
    {
        return $over + ['attempt_id' => (string) Str::uuid(), 'type' => 'rappel', 'title' => 'Titre fictif', 'body' => 'Message fictif', 'target' => 'all'];
    }

    /** @param array<string, mixed> $over */
    private function send(array $over = [], ?User $as = null): int
    {
        return (int) $this->call_('POST', '', $this->body($over), $as)->assertCreated()->json('data.id');
    }

    /** @return array<string, mixed> */
    private function event(string $target): array
    {
        return ['target' => $target, 'event_id' => $this->ref->e1->id];
    }

    /** @return list<int> */
    private function receivers(int $message): array
    {
        return NotificationRecipient::query()->where('message_id', $message)->orderBy('user_id')->pluck('user_id')->all();
    }

    /** @param list<User> $users */
    private function assertReceivers(array $users, int $message): void
    {
        self::assertEqualsCanonicalizing(array_map(fn (User $u) => $u->id, $users), $this->receivers($message));
        self::assertSame(count($users), NotificationMessage::query()->findOrFail($message)->recipients_count);
    }

    /** @return list<User> */
    private function learners(): array
    {
        return [$this->ref->a->user, $this->ref->b->user, $this->ref->c->user];
    }

    /** @return list<User> */
    private function companies(): array
    {
        return [$this->ref->x->user, $this->ref->y->user, $this->ref->z->user];
    }

    public function test_apprenants_inscrits_sans_les_entreprises(): void
    {
        $this->assertReceivers($this->learners(), $this->send($this->event('event_learners')));
    }

    public function test_participants_entreprises_et_apprenants_de_l_evenement_courant_seulement(): void
    {
        // Inscrit à une autre édition seulement : jamais destinataire.
        EventLearner::query()->where('learner_id', $this->ref->c->id)->where('event_id', $this->ref->e1->id)->delete();
        $this->assertReceivers([$this->ref->a->user, $this->ref->b->user, ...$this->companies()], $this->send($this->event('event_participants'), $this->admin));
    }

    public function test_un_role_sans_l_expediteur(): void
    {
        $this->assertReceivers([$this->cme2], $this->send(['target' => 'role', 'target_role' => 'cme']));
        $this->assertReceivers([$this->direction], $this->send(['target' => 'role', 'target_role' => 'direction']));
        $this->assertReceivers($this->companies(), $this->send(['target' => 'role', 'target_role' => 'entreprise']));
    }

    public function test_tous_sauf_expediteur_comptes_desactives_et_supprimes(): void
    {
        $invited = User::factory()->withRole(Role::Direction)->create(['activated_at' => null]);
        $ids = $this->receivers($this->send());
        self::assertEqualsCanonicalizing(User::query()->whereNull('deactivated_at')->whereKeyNot($this->cme->id)->pluck('id')->all(), $ids);
        self::assertContains($invited->id, $ids);
        foreach ([$this->cme->id, $this->ref->d->user_id, $this->ref->f->user_id] as $excluded) {
            self::assertNotContains($excluded, $ids);
        }
    }

    public function test_entreprise_ecrit_a_l_equipe_cme_uniquement(): void
    {
        $company = $this->ref->x->user;
        $id = $this->send(['target' => 'role', 'target_role' => 'cme'], $company);
        $this->assertReceivers([$this->cme, $this->cme2], $id);
        $this->call_('GET', '', [], $this->cme)->assertOk()->assertJsonPath('data.0.sender', $this->ref->x->name);

        $refused = [['target' => 'all'], $this->event('event_participants'), $this->event('event_learners')];
        foreach (['administrateur', 'direction', 'entreprise', 'apprenant'] as $role) {
            $refused[] = ['target' => 'role', 'target_role' => $role];
        }
        foreach ($refused as $target) {
            $this->call_('POST', '', $this->body($target), $company)->assertForbidden();
            $this->call_('GET', '/recipients-count?'.http_build_query($target), [], $company)->assertForbidden();
        }
        self::assertSame(1, NotificationMessage::query()->count());
        // Message adressé à la CME seule : absent des envois montrés à l'administrateur.
        $this->call_('GET', '/sent', [], $this->admin)->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_direction_et_apprenant_recoivent_sans_pouvoir_envoyer(): void
    {
        $this->send();
        foreach ([$this->direction, $this->ref->a->user] as $user) {
            $this->call_('GET', '', [], $user)->assertOk()->assertJsonCount(1, 'data');
            $this->call_('POST', '', $this->body(['target' => 'role', 'target_role' => 'cme']), $user)->assertForbidden();
            $this->call_('GET', '/recipients-count?target=all', [], $user)->assertForbidden();
        }
        foreach ([$this->direction, $this->ref->a->user, $this->ref->x->user] as $user) {
            $this->call_('GET', '/sent', [], $user)->assertForbidden();
            $this->call_('GET', '/options', [], $user)->assertForbidden();
        }
        self::assertSame(1, NotificationMessage::query()->count());
    }

    public function test_role_seul_ou_permission_seule_ne_suffit_pas(): void
    {
        $this->direction->givePermissionTo(Permission::NotificationsSend->value);
        $calls = [['POST', '', $this->body()], ['GET', '/recipients-count?target=all', []], ['GET', '/sent', []], ['GET', '/options', []]];
        foreach ($calls as [$method, $uri, $body]) {
            $this->call_($method, $uri, $body, $this->direction->fresh())->assertForbidden();
        }
        SpatieRole::findByName(Role::Cme->value, 'web')->revokePermissionTo(Permission::NotificationsSend->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        foreach ($calls as [$method, $uri, $body]) {
            $this->call_($method, $uri, $body, $this->cme->fresh())->assertForbidden();
        }
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_visiteur_refuse_partout(): void
    {
        foreach ([['GET', ''], ['GET', '/unread-count'], ['POST', '/read-all'], ['PATCH', '/1/read'], ['GET', '/recipients-count'], ['POST', ''], ['GET', '/sent'], ['GET', '/options']] as [$method, $uri]) {
            $this->app['auth']->forgetGuards();
            $this->json($method, '/api/v1/notifications'.$uri)->assertUnauthorized();
        }
    }

    public function test_expediteur_affiche_sans_le_nom_de_la_personne(): void
    {
        $this->send();
        $this->send([], $this->admin);
        $content = $this->call_('GET', '', [], $this->direction)->assertOk()
            ->assertJsonPath('data.0.sender', 'Administration')->assertJsonPath('data.1.sender', 'Équipe CME')->content();
        self::assertStringNotContainsString('Personne', (string) $content);
    }

    public function test_compteur_lecture_et_notification_d_un_autre_compte(): void
    {
        $this->send();
        $this->send();
        $mine = $this->call_('GET', '', [], $this->direction)->json('data.0.id');
        $other = NotificationRecipient::query()->where('user_id', $this->ref->a->user_id)->orderBy('id')->value('id');

        $this->call_('GET', '/unread-count', [], $this->direction)->assertOk()->assertExactJson(['unread' => 2]);
        $this->call_('PATCH', "/{$mine}/read", [], $this->direction)->assertNoContent();
        $first = NotificationRecipient::query()->findOrFail($mine)->read_at;
        $this->travel(5)->minutes();
        $this->call_('PATCH', "/{$mine}/read", [], $this->direction)->assertNoContent();
        self::assertEquals($first, NotificationRecipient::query()->findOrFail($mine)->read_at);
        $this->call_('PATCH', "/{$other}/read", [], $this->direction)->assertNotFound();
        $this->call_('GET', '/unread-count', [], $this->direction)->assertExactJson(['unread' => 1]);

        self::assertNull(NotificationRecipient::query()->findOrFail($other)->read_at);
        $this->call_('GET', '', [], $this->direction)->assertJsonPath('data.0.read', true)->assertJsonPath('data.1.read', false);
    }

    public function test_tout_lu_s_arrete_a_la_derniere_affichee_et_a_son_compte(): void
    {
        $this->send();
        $shown = $this->call_('GET', '', [], $this->direction)->json('data.0.id');
        $this->send(); // arrivé après l'affichage
        $this->call_('POST', '/read-all', ['up_to' => $shown], $this->direction)->assertNoContent();

        $this->call_('GET', '/unread-count', [], $this->direction)->assertJsonPath('unread', 1);
        $this->call_('GET', '/unread-count', [], $this->ref->x->user)->assertJsonPath('unread', 2);
        $this->call_('POST', '/read-all', [], $this->direction)->assertUnprocessable();
    }

    public function test_historique_pagine_sans_doublon_malgre_une_arrivee(): void
    {
        for ($i = 1; $i <= NotificationInbox::PER_PAGE + 2; $i++) {
            $this->send(['title' => "Fictif {$i}", 'target' => 'role', 'target_role' => 'direction']);
        }
        $page = $this->call_('GET', '', [], $this->direction)->assertJsonCount(NotificationInbox::PER_PAGE, 'data')->json();
        $this->send(['title' => 'Nouveau', 'target' => 'role', 'target_role' => 'direction']);
        $next = $this->call_('GET', '?before='.$page['next_before'], [], $this->direction)->assertJsonCount(2, 'data')->assertJsonPath('next_before', null)->json();
        self::assertSame(['Fictif 2', 'Fictif 1'], array_column($next['data'], 'title'));

        $sent = $this->call_('GET', '/sent')->assertJsonCount(NotificationInbox::PER_PAGE, 'data')->json();
        $this->call_('GET', '/sent?before='.$sent['next_before'])->assertJsonCount(3, 'data')->assertJsonPath('next_before', null);
    }

    public function test_meme_tentative_un_seul_envoi_et_nouvel_envoi_identique_permis(): void
    {
        $body = $this->body(['body' => "Ligne 1\r\nLigne 2"] + $this->event('event_learners'));
        $id = $this->call_('POST', '', $body)->assertCreated()->json('data.id');
        // Renvoi reconnu même si l'événement courant a changé depuis.
        Event::query()->whereKey($this->ref->e1->id)->update(['is_current' => false]);
        $this->call_('POST', '', $body)->assertOk()->assertJsonPath('data.id', $id);
        $this->call_('POST', '', ['title' => 'Autre'] + $body)->assertConflict()->assertJsonPath('code', 'attempt_conflict');
        // Texte refusé AVANT la recherche du premier envoi : l'écran s'appuie sur l'absence d'erreur « target » (contre-revue 2, C1).
        $this->call_('POST', '', ['title' => "\u{200B}"] + $body)->assertStatus(422)->assertJsonValidationErrors('title')->assertJsonMissingValidationErrors('target');
        $this->call_('POST', '', $body)->assertOk()->assertJsonPath('data.id', $id);
        self::assertCount(3, $this->receivers($id));
        self::assertSame(1, NotificationMessage::query()->count());
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::NotificationSent)->count());

        // Aucune limite : le même texte peut repartir (DECISIONS 22/12).
        for ($i = 0; $i < 15; $i++) {
            $this->send(['target' => 'role', 'target_role' => 'cme'], $this->ref->x->user);
        }
        self::assertSame(16, NotificationMessage::query()->count());
    }

    /** Destinataires figés à l'envoi : ni ajout, ni retrait ensuite (revue T-41, constat 1). */
    public function test_destinataires_exactement_ceux_du_moment_de_l_envoi(): void
    {
        $response = $this->call_('POST', '', $this->body($this->event('event_learners')))->assertCreated()->assertJsonPath('data.recipients_count', 3);
        $id = $response->json('data.id');
        EventLearner::query()->where('learner_id', $this->ref->g->id)->update(['removed_at' => null]);
        EventLearner::query()->where('learner_id', $this->ref->a->id)->update(['removed_at' => now()]);

        $this->assertReceivers($this->learners(), $id);
        $this->call_('GET', '/sent')->assertJsonPath('data.0.recipients_count', 3);
    }

    /** Message, destinataires et trace : tout ou rien (revue T-41, constats 4 et 7). */
    public function test_panne_pendant_l_envoi_ne_laisse_rien_et_le_meme_formulaire_repart(): void
    {
        $body = $this->body();
        $real = app(AuditLogger::class);
        $broken = true;
        $this->mock(AuditLogger::class)->shouldReceive('record')->twice()->andReturnUsing(function (mixed ...$arguments) use ($real, &$broken) {
            return $broken ? throw new RuntimeException('Panne fictive') : $real->record(...$arguments);
        });
        $this->call_('POST', '', $body)->assertServerError();
        self::assertSame(0, NotificationMessage::query()->count());
        self::assertSame(0, NotificationRecipient::query()->count());

        $broken = false;
        $this->call_('POST', '', $body)->assertCreated();
        self::assertSame(1, NotificationMessage::query()->count());
    }

    public function test_evenement_change_ou_absent_refuse(): void
    {
        foreach (['event_participants', 'event_learners'] as $target) {
            $stale = ['target' => $target, 'event_id' => $this->ref->e2->id];
            $this->call_('POST', '', $this->body($stale))->assertConflict()->assertJsonPath('code', 'event_not_current');
            $this->call_('GET', '/recipients-count?'.http_build_query($stale))->assertConflict();
            $this->call_('POST', '', $this->body(['target' => $target]))->assertUnprocessable()->assertJsonValidationErrors('event_id');
        }
        $this->call_('GET', '/options')->assertJsonPath('event.id', $this->ref->e1->id);
        Event::query()->whereKey($this->ref->e1->id)->update(['is_current' => false]);
        $this->call_('GET', '/options')->assertExactJson(['event' => null]);
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_nombre_de_destinataires_et_aucun_destinataire(): void
    {
        $this->call_('GET', '/recipients-count?'.http_build_query($this->event('event_learners')))->assertExactJson(['count' => 3]);
        $this->call_('GET', '/recipients-count?'.http_build_query($this->event('event_participants')))->assertExactJson(['count' => 6]);
        $this->direction->forceFill(['deactivated_at' => now()])->save();
        $none = ['target' => 'role', 'target_role' => 'direction'];
        $this->call_('GET', '/recipients-count?'.http_build_query($none))->assertExactJson(['count' => 0]);
        $this->call_('POST', '', $this->body($none))->assertUnprocessable()->assertJsonValidationErrors('target');
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_contenu_controle(): void
    {
        $bad = [['title' => ''], ['title' => str_repeat('é', 121)], ['body' => '   '], ['body' => str_repeat('é', 1001)], ['type' => 'autre'],
            ['target' => 'autre'], ['target' => 'role'], ['target' => 'role', 'target_role' => 'autre'], ['attempt_id' => 'x']];
        foreach ($bad as $over) {
            $this->call_('POST', '', $this->body($over))->assertUnprocessable();
        }
        $this->send(['title' => str_repeat('é', 120), 'body' => str_repeat('é', 1000)]);
    }

    public function test_audit_sans_titre_ni_message(): void
    {
        $this->send(['title' => self::SECRET, 'body' => self::SECRET] + $this->event('event_learners'));
        $log = AuditLog::query()->where('action', AuditAction::NotificationSent)->sole();
        self::assertSame($this->cme->id, $log->user_id);
        self::assertSame('notifications', $log->category->value);
        self::assertSame(3, $log->new_values['destinataires']);
        self::assertStringNotContainsString(self::SECRET, json_encode($log->getAttributes(), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    /** PC-12 : l'apprenant évalué n'est jamais prévenu. */
    public function test_entretien_evalue_puis_termine_sans_aucune_notification(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-15 11:00:00', Event::TIMEZONE));
        $company = $this->actingAs($this->ref->x->user, 'web');
        $id = $company->postJson('/api/v1/me/passages', ['learner_id' => $this->ref->c->id, 'attempt_id' => (string) Str::uuid(), 'new_meeting' => true])->assertCreated()->json('data.id');
        $company->patchJson("/api/v1/me/passages/{$id}/evaluation", ['save_id' => (string) Str::uuid(), 'outcome' => 'retenu'])->assertOk();
        $company->postJson("/api/v1/me/passages/{$id}/finish")->assertOk();

        self::assertSame(0, NotificationMessage::query()->count());
        self::assertSame(0, NotificationRecipient::query()->count());
    }

    /** Événement supprimé après l'envoi : messages gardés, et renvoi identique toujours reconnu (revue T-41, constat 3). */
    public function test_suppression_d_un_evenement_garde_les_messages_et_reconnait_le_renvoi(): void
    {
        $body = $this->body($this->event('event_learners'));
        $id = $this->call_('POST', '', $body)->assertCreated()->json('data.id');
        // Suppression réelle impossible ici (E1 a des passages) : le message vise E3, supprimé ensuite.
        NotificationMessage::query()->whereKey($id)->update(['event_id' => $this->ref->e3->id]);
        Event::query()->whereKey($this->ref->e3->id)->delete();

        $this->call_('POST', '', ['event_id' => $this->ref->e3->id] + $body)->assertOk()->assertJsonPath('data.id', $id)->assertJsonPath('data.recipients_count', 3);
        $this->call_('POST', '', ['event_id' => $this->ref->e2->id] + $body)->assertConflict()->assertJsonPath('code', 'attempt_conflict');
        self::assertCount(3, $this->receivers($id));
    }
}
