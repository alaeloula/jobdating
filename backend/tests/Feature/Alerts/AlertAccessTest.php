<?php

namespace Tests\Feature\Alerts;

use App\Enums\AlertList;
use App\Enums\AuditAction;
use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AlertCheck;
use App\Models\AlertSettings;
use App\Models\AuditLog;
use App\Models\NotificationMessage;
use App\Models\NotificationRecipient;
use App\Models\Passage;
use App\Models\User;
use App\Services\Alerts\AlertAudience;
use App\Services\Notifications\NotificationSender;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;

/** Droits des cinq rôles, réglages (administrateur) et message aux apprenants d'une liste (T-42). */
class AlertAccessTest extends AlertTestCase
{
    private const SETTINGS = ['enabled' => true, 'every_hours' => 2, 'start_hour' => 8, 'end_hour' => 18, 'notify_below' => 1, 'few_passages_below' => 3,
        'low_level' => 2, 'rejected_rate' => 75, 'to_evaluate_from' => 5, 'company_passages_below' => 3];

    /** @param array<string, mixed> $over */
    private function write(array $over = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->cme, 'web')->postJson('/api/v1/notifications', $over + ['attempt_id' => (string) Str::uuid(), 'type' => 'rappel',
            'title' => 'Titre fictif', 'body' => 'Message fictif', 'target' => 'alert_learners', 'event_id' => $this->ref->e1->id, 'list' => 'sans_passage']);
    }

    public function test_droits_des_cinq_roles(): void
    {
        $company = $this->ref->x->user;
        $learner = $this->ref->a->user;
        $body = ['attempt_id' => (string) Str::uuid(), 'event_id' => $this->ref->e1->id, 'below' => 1];
        foreach ([[$this->admin, 200, 200, 200], [$this->cme, 200, 200, 403], [$this->direction, 200, 403, 403], [$company, 403, 403, 403], [$learner, 403, 403, 403]] as [$user, $read, $notify, $settings]) {
            $this->api('GET', '?list=souvent_non_adequats', as: $user)->assertStatus($read);
            $this->api('GET', '/notify-preview', as: $user)->assertStatus($notify);
            if ($notify === 403) {
                $this->api('POST', '/notify', $body, $user)->assertForbidden();
            }
            $this->api('PUT', '/settings', self::SETTINGS, $user)->assertStatus($settings);
        }
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_anonyme_et_permission_retiree_refuses(): void
    {
        $this->getJson('/api/v1/alerts')->assertUnauthorized();
        SpatieRole::findByName(Role::Cme->value, 'web')->revokePermissionTo(Permission::AlertsNotify->value);
        $this->app->make(PermissionRegistrar::class)->forgetCachedPermissions();
        $this->api('POST', '/notify', ['attempt_id' => (string) Str::uuid()])->assertForbidden();
        $this->write()->assertForbidden();
    }

    /** Sans accès aux alertes, la CME garde ses messages ordinaires, mais ni le nombre ni les apprenants d'une liste. */
    public function test_acces_aux_alertes_retire_ciblage_refuse(): void
    {
        SpatieRole::findByName(Role::Cme->value, 'web')->revokePermissionTo(Permission::DashboardGlobal->value);
        $this->app->make(PermissionRegistrar::class)->forgetCachedPermissions();
        $count = '/api/v1/notifications/recipients-count?';
        $this->actingAs($this->cme, 'web')->getJson($count.http_build_query(['target' => 'alert_learners', 'event_id' => $this->ref->e1->id, 'list' => 'sans_passage']))->assertForbidden();
        $this->write()->assertForbidden();
        self::assertSame(0, NotificationMessage::query()->count());
        $this->getJson($count.http_build_query(['target' => 'event_learners', 'event_id' => $this->ref->e1->id]))->assertOk();
    }

    /** Seconde barrière, sans le contrôleur : le service refuse lui-même les cibles interdites. */
    public function test_service_d_envoi_refuse_equipe_et_listes_d_evaluation(): void
    {
        $sender = $this->app->make(NotificationSender::class);
        $refused = [[NotificationTarget::Staff, null], [NotificationTarget::AlertLearners, null]];
        foreach (AlertList::cases() as $list) {
            if (! in_array($list, [AlertList::NoPassage, AlertList::FewPassages], true)) {
                $refused[] = [NotificationTarget::AlertLearners, new AlertAudience($list)];
            }
        }
        foreach ($refused as [$target, $audience]) {
            foreach ([
                fn () => $sender->count($this->cme, $target, null, $this->ref->e1->id, $audience),
                fn () => $sender->send($this->cme, (string) Str::uuid(), NotificationType::Rappel, 'Titre', 'Texte', $target, null, $this->ref->e1->id, $audience),
            ] as $call) {
                try {
                    $call();
                    self::fail('Refus attendu : '.$target->value.' '.$audience?->key());
                } catch (AuthorizationException) {
                    $this->addToAssertionCount(1);
                }
            }
        }
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_reglages_enregistres_appliques_et_journalises(): void
    {
        $this->api('PUT', '/settings', ['notify_below' => 2, 'low_level' => 2.5, 'end_hour' => 17] + self::SETTINGS, $this->admin)->assertOk()
            ->assertJsonPath('data.low_level', 2.5)->assertJsonPath('data.hours', [8, 10, 12, 14, 16]);
        self::assertSame([2, 25, 17], [AlertSettings::current()->notify_below, AlertSettings::current()->low_level_tenths, AlertSettings::current()->end_hour]);
        $log = AuditLog::query()->where('action', AuditAction::AlertSettingsUpdated->value)->sole();
        self::assertSame($this->admin->id, $log->user_id);
        self::assertEquals(['derniere_heure' => 18, 'seuil_notification' => 1, 'seuil_niveau_moyen_en_dixiemes' => 20], $log->old_values);
        self::assertEquals(['derniere_heure' => 17, 'seuil_notification' => 2, 'seuil_niveau_moyen_en_dixiemes' => 25], $log->new_values);
        // Rien de changé : aucune ligne au journal.
        $this->api('PUT', '/settings', ['notify_below' => 2, 'low_level' => 2.5, 'end_hour' => 17] + self::SETTINGS, $this->admin)->assertOk();
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::AlertSettingsUpdated->value)->count());
    }

    public function test_reglages_incoherents_refuses(): void
    {
        foreach ([['end_hour' => 7], ['every_hours' => 5], ['every_hours' => 0], ['start_hour' => -1], ['end_hour' => 24], ['notify_below' => 0], ['notify_below' => 11],
            ['few_passages_below' => 1], ['low_level' => 1], ['low_level' => 2.3], ['low_level' => 4.5], ['rejected_rate' => 101], ['rejected_rate' => 5],
            ['to_evaluate_from' => 0], ['company_passages_below' => 0], ['enabled' => 'peut-être'], ['start_hour' => 8.5]] as $bad) {
            $this->api('PUT', '/settings', $bad + self::SETTINGS, $this->admin)->assertUnprocessable()->assertJsonValidationErrors(array_keys($bad));
        }
        self::assertSame(18, AlertSettings::current()->end_hour);
        self::assertSame(0, AuditLog::query()->where('action', AuditAction::AlertSettingsUpdated->value)->count());
    }

    public function test_nouvel_horaire_a_partir_du_creneau_suivant_seuil_tout_de_suite(): void
    {
        // 14:02, créneau de 14 h déjà traité. Fréquence d'une heure : prochaine vérification à 15 h, rien avant.
        $this->artisan('alerts:check')->assertSuccessful();
        $this->api('PUT', '/settings', ['every_hours' => 1, 'start_hour' => 9] + self::SETTINGS, $this->admin)->assertOk();
        $this->at('14:30');
        $this->artisan('alerts:check')->assertSuccessful();
        self::assertSame(1, AlertCheck::query()->count());
        // Horaire inchangé, seuil modifié : appliqué à la vérification suivante.
        $this->api('PUT', '/settings', ['every_hours' => 1, 'start_hour' => 9, 'notify_below' => 2] + self::SETTINGS, $this->admin)->assertOk();
        $this->at('15:00');
        $this->artisan('alerts:check')->assertSuccessful();
        self::assertSame(4, AlertCheck::query()->latest('id')->firstOrFail()->learners_count);
    }

    public function test_nouvel_horaire_ne_rattrape_pas_un_creneau_deja_commence(): void
    {
        $this->artisan('alerts:check')->assertSuccessful();
        // Créneaux 9, 11, 13, 15 : celui de 13 h est déjà passé au moment du changement.
        $this->api('PUT', '/settings', ['start_hour' => 9] + self::SETTINGS, $this->admin)->assertOk();
        $this->at('14:05');
        $this->artisan('alerts:check')->assertSuccessful();
        self::assertSame(1, AlertCheck::query()->count());
    }

    public function test_ecrire_aux_apprenants_exactement_ceux_de_la_liste_au_moment_de_l_envoi(): void
    {
        $r = $this->ref;
        $query = http_build_query(['target' => 'alert_learners', 'event_id' => $r->e1->id, 'list' => 'peu_de_passages']);
        $this->actingAs($this->cme, 'web')->getJson('/api/v1/notifications/recipients-count?'.$query)->assertOk()->assertExactJson(['count' => 2]);
        $r->passage($r->b, $r->y, $r->e1, '11:00', Passage::TO_EVALUATE);
        $r->passage($r->b, $r->z, $r->e1, '11:20', Passage::TO_EVALUATE);
        // B a maintenant 3 passages ; D (désactivé) et F (supprimé) ne reçoivent jamais rien.
        $id = $this->write(['list' => 'peu_de_passages'])->assertCreated()->json('data.id');
        self::assertSame([$r->c->user_id], NotificationRecipient::query()->where('message_id', $id)->pluck('user_id')->all());
        $this->getJson('/api/v1/notifications/sent')->assertJsonPath('data.0.target', 'alert_learners')->assertJsonPath('data.0.target_list', 'peu_de_passages');
        // L'apprenant ne voit ni la liste ni la cible.
        $this->app['auth']->forgetGuards();
        $seen = $this->actingAs($r->c->user, 'web')->getJson('/api/v1/notifications')->json('data.0');
        self::assertSame(['id', 'type', 'title', 'body', 'sender', 'link', 'event_id', 'sent_at', 'read'], array_keys($seen));
        self::assertSame([null, null], [$seen['link'], $seen['event_id']]);
    }

    public function test_ecrire_avec_les_filtres_affiches(): void
    {
        $r = $this->ref;
        $this->write(['campus_ids' => [$r->campus['Sud']->id], 'filiere_ids' => [$r->filiere['JAV']->id]])->assertCreated()->assertJsonPath('data.recipients_count', 1);
        // Nord : D et F seulement, aucun compte actif.
        $this->write(['campus_ids' => [$r->campus['Nord']->id]])->assertUnprocessable()->assertJsonValidationErrors('target');
        // Deux campus : l'un ou l'autre, dans n'importe quel ordre (même envoi reconnu).
        [$n, $s] = [$r->campus['Nord']->id, $r->campus['Sud']->id];
        $both = (string) Str::uuid();
        $this->write(['attempt_id' => $both, 'campus_ids' => [$n, $s]])->assertCreated()->assertJsonPath('data.recipients_count', 1);
        $this->write(['attempt_id' => $both, 'campus_ids' => [$s, $n]])->assertOk();
        foreach ([['x'], [0], [$n, $n], range(1, 21), 'x'] as $bad) {
            $this->write(['campus_ids' => $bad])->assertUnprocessable();
        }
        // Même tentative avec un autre filtre : jamais confondue avec le premier message.
        $attempt = (string) Str::uuid();
        $this->write(['attempt_id' => $attempt])->assertCreated();
        $this->write(['attempt_id' => $attempt])->assertOk();
        $this->write(['attempt_id' => $attempt, 'campus_ids' => [$r->campus['Sud']->id]])->assertStatus(409)->assertJsonPath('code', 'attempt_conflict');
    }

    public function test_ecrire_refuse_liste_d_evaluation_equipe_role_et_avant_le_jour_j(): void
    {
        foreach (['faiblement_evalues', 'souvent_non_adequats', 'entreprises_a_relancer', 'entreprises_peu_actives', 'sous_seuil', null] as $list) {
            $this->write(['list' => $list])->assertUnprocessable()->assertJsonValidationErrors('list');
        }
        $this->write(['target' => 'staff'])->assertUnprocessable()->assertJsonValidationErrors('target');
        $this->write(as: $this->direction)->assertForbidden();
        $this->write(as: $this->ref->x->user)->assertForbidden();
        $this->write(['event_id' => $this->ref->e2->id])->assertStatus(409)->assertJsonPath('code', 'event_not_current');
        $this->at('12:00', '2026-12-14');
        $this->write()->assertStatus(409)->assertJsonPath('code', 'alert_not_open');
        self::assertSame(0, NotificationMessage::query()->count());
    }
}
