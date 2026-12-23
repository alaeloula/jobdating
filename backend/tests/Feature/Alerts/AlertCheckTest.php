<?php

namespace Tests\Feature\Alerts;

use App\Enums\AuditAction;
use App\Models\AlertCheck;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\NotificationMessage;
use App\Models\NotificationRecipient;
use App\Models\Passage;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Notifications\NotificationSender;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use RuntimeException;

/** Vérification automatique et bouton (NOTIF-02, T-42) : créneaux, destinataires, contenu et doubles envois. */
class AlertCheckTest extends AlertTestCase
{
    private function run_(): void
    {
        $this->artisan('alerts:check')->assertSuccessful();
    }

    /** @return list<array{string|null, string, int}> créneau, résultat, apprenants */
    private function checks(): array
    {
        return AlertCheck::query()->orderBy('id')->get()->map(fn (AlertCheck $c) => [$c->slot_at?->format('H:i'), $c->outcome, $c->learners_count])->all();
    }

    private function notify(string $attempt, ?User $as = null, int $status = 201): void
    {
        $this->press($attempt, as: $as)->assertStatus($status);
    }

    private function press(?string $attempt = null, ?int $below = null, ?int $event = null, ?User $as = null): TestResponse
    {
        return $this->api('POST', '/notify', ['attempt_id' => $attempt ?? (string) Str::uuid(), 'event_id' => $event ?? $this->ref->e1->id, 'below' => $below ?? 1], $as);
    }

    public function test_message_automatique_nombre_campus_et_page_a_ouvrir_sans_aucun_nom(): void
    {
        $this->run_();
        $m = NotificationMessage::query()->sole();
        self::assertSame(['3 apprenants sans aucun passage', $this->ref->e1->fullName().", à 14:02\nCampus Nord : 2\nCampus Sud : 1"], [$m->title, $m->body]);
        self::assertSame(['alerte', 'staff', 'alerts', null, null, NotificationSender::SYSTEM_SENDER],
            [$m->type->value, $m->target->value, $m->link?->value, $m->sender_id, $m->sender_role, $m->sender_label]);
        self::assertStringNotContainsString('Fictif-', $m->body);
        // Administrateur et CME ; jamais la Direction.
        self::assertEqualsCanonicalizing([$this->admin->id, $this->cme->id], NotificationRecipient::query()->pluck('user_id')->all());

        $log = AuditLog::query()->where('action', AuditAction::NotificationSent->value)->sole();
        self::assertSame([null, AuditLogger::SYSTEM_LABEL], [$log->user_id, $log->actor_label]);
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->cme, 'web')->getJson('/api/v1/notifications')->assertJsonPath('data.0.link', 'alerts')->assertJsonPath('data.0.event_id', $this->ref->e1->id);
        // Personne ne l'a écrit : absent des messages envoyés.
        $this->getJson('/api/v1/notifications/sent')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_un_message_par_creneau_et_aucun_rattrapage_des_anciens(): void
    {
        $this->run_();
        $this->run_();
        $this->at('15:59');
        $this->run_();
        self::assertSame([['14:00', 'sent', 3]], $this->checks());
        $this->at('16:00');
        $this->run_();
        self::assertSame([['14:00', 'sent', 3], ['16:00', 'sent', 3]], $this->checks());
        self::assertSame(2, NotificationMessage::query()->count());
    }

    public function test_rien_hors_plage_un_autre_jour_ou_envois_suspendus(): void
    {
        foreach ([['07:59', '2026-12-15'], ['20:00', '2026-12-15'], ['14:00', '2026-12-14'], ['14:00', '2026-12-16']] as [$time, $day]) {
            $this->at($time, $day);
            $this->run_();
        }
        $this->at('14:02');
        $this->configure(['enabled' => false]);
        $this->run_();
        self::assertSame([], $this->checks());
        $this->configure(['enabled' => true]);
        Event::query()->current()->firstOrFail()->forceFill(['is_current' => false])->save();
        $this->run_();
        self::assertSame([], $this->checks());
    }

    public function test_aucun_passage_commence_puis_premier_passage(): void
    {
        DB::table('passages')->update(['status' => Passage::CANCELLED]);
        $this->at('08:00');
        $this->run_();
        self::assertSame([['08:00', 'not_started', 0]], $this->checks());
        self::assertSame(0, NotificationMessage::query()->count());
        $this->ref->passage($this->ref->a, $this->ref->x, $this->ref->e1, '08:30', Passage::TO_EVALUATE);
        $this->at('10:00');
        $this->run_();
        self::assertSame(['10:00', 'sent', 4], $this->checks()[1]);
    }

    public function test_personne_sous_le_seuil_aucun_message(): void
    {
        foreach ([$this->ref->c, $this->ref->d, $this->ref->f] as $i => $learner) {
            $this->ref->passage($learner, $this->ref->y, $this->ref->e1, "11:0{$i}", Passage::TO_EVALUATE);
        }
        $this->run_();
        self::assertSame([['14:00', 'nobody', 0]], $this->checks());
        $this->press()->assertStatus(409)->assertJsonPath('code', 'alert_nobody');
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_seuil_de_deux_passages_et_singulier(): void
    {
        $this->configure(['notify_below' => 2]);
        $this->run_();
        self::assertSame('4 apprenants avec moins de 2 passages', NotificationMessage::query()->sole()->title);
        $this->configure(['notify_below' => 1]);
        foreach ([$this->ref->c, $this->ref->d] as $i => $learner) {
            $this->ref->passage($learner, $this->ref->y, $this->ref->e1, "11:0{$i}", Passage::TO_EVALUATE);
        }
        $this->at('16:00');
        $this->run_();
        self::assertSame('1 apprenant sans aucun passage', NotificationMessage::query()->latest('id')->firstOrFail()->title);
    }

    public function test_aucun_destinataire_note_sans_message(): void
    {
        User::query()->whereKey([$this->admin->id, $this->cme->id])->update(['deactivated_at' => now()]);
        $this->run_();
        self::assertSame([['14:00', 'no_recipient', 3]], $this->checks());
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_echec_de_l_envoi_rien_n_est_garde_et_le_creneau_est_repris(): void
    {
        $this->mock(AuditLogger::class)->shouldReceive('record')->andThrow(new RuntimeException('Journal indisponible'));
        try {
            $this->artisan('alerts:check')->run();
            self::fail('Échec attendu.');
        } catch (RuntimeException $e) {
            self::assertSame('Journal indisponible', $e->getMessage());
        }
        self::assertSame([0, 0, 0], [AlertCheck::query()->count(), NotificationMessage::query()->count(), NotificationRecipient::query()->count()]);
        $this->app->forgetInstance(AuditLogger::class);
        $this->run_();
        self::assertSame([['14:00', 'sent', 3]], $this->checks());
    }

    public function test_bouton_apercu_puis_un_seul_message_pour_la_meme_tentative(): void
    {
        $this->run_();
        $this->api('GET', '/notify-preview')->assertOk()->assertExactJson(['learners' => 3, 'recipients' => 1, 'event_id' => $this->ref->e1->id, 'below' => 1]);
        $attempt = (string) Str::uuid();
        $this->notify($attempt);
        // La liste a changé entre les deux demandes : la seconde rend le premier message.
        $this->ref->passage($this->ref->c, $this->ref->y, $this->ref->e1, '11:00', Passage::TO_EVALUATE);
        $this->notify(strtoupper($attempt), status: 200);
        $m = NotificationMessage::query()->whereNotNull('sender_id')->sole();
        self::assertSame(['Équipe CME', 'cme', 1], [$m->sender_label, $m->sender_role?->value, $m->recipients_count]);
        self::assertSame([$this->admin->id], NotificationRecipient::query()->where('message_id', $m->id)->pluck('user_id')->all());
        self::assertSame([['14:00', 'sent', 3], [null, 'sent', 3]], $this->checks());
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->cme, 'web')->getJson('/api/v1/notifications/sent')->assertJsonPath('data.0.target', 'staff');
    }

    public function test_bouton_ne_decale_pas_les_verifications_automatiques(): void
    {
        $this->notify((string) Str::uuid());
        $this->run_();
        self::assertSame([[null, 'sent', 3], ['14:00', 'sent', 3]], $this->checks());
        $this->api('GET')->assertJsonPath('last_check.outcome', 'sent')->assertJsonPath('last_check.learners', 3)
            ->assertJsonPath('next_check_at', Carbon::parse('2026-12-15 16:00', Event::TIMEZONE)->toIso8601String());
    }

    public function test_bouton_refuse_un_autre_jour(): void
    {
        $this->at('10:00', '2026-12-16');
        $this->api('GET', '/notify-preview')->assertStatus(409)->assertJsonPath('code', 'alert_not_today');
        $this->press()->assertStatus(409)->assertJsonPath('code', 'alert_not_today');
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_bouton_refuse_tant_qu_aucun_passage_n_a_commence(): void
    {
        DB::table('passages')->update(['status' => Passage::CANCELLED]);
        $this->api('GET', '/notify-preview')->assertStatus(409)->assertJsonPath('code', 'alert_not_started');
        $this->press()->assertStatus(409)->assertJsonPath('code', 'alert_not_started');
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_bouton_seuil_ou_evenement_change_depuis_l_apercu(): void
    {
        $sent = (string) Str::uuid();
        $this->notify($sent);
        $this->configure(['notify_below' => 2]);
        $this->press()->assertStatus(409)->assertJsonPath('code', 'alert_changed');
        $this->press(below: 2, event: $this->ref->e2->id)->assertStatus(409)->assertJsonPath('code', 'alert_changed');
        self::assertSame(1, NotificationMessage::query()->count());
        // Envoi déjà fait : toujours reconnu, même si le seuil, la liste ou le jour ont changé depuis.
        $this->notify($sent, status: 200);
        DB::table('passages')->update(['status' => Passage::CANCELLED]);
        $this->notify($sent, status: 200);
        $this->at('10:00', '2026-12-16');
        $this->notify($sent, status: 200);
        self::assertSame(1, NotificationMessage::query()->count());
        $this->at('14:02');
        foreach (['event_id', 'below'] as $missing) {
            $this->api('POST', '/notify', array_diff_key(['attempt_id' => (string) Str::uuid(), 'event_id' => 1, 'below' => 1], [$missing => 1]))->assertJsonValidationErrors($missing);
        }
    }

    public function test_dernier_creneau_rattrape_trente_minutes_au_plus_apres_la_fin(): void
    {
        foreach (['18:31', '19:05', '19:59'] as $late) {
            $this->at($late);
            $this->run_();
        }
        self::assertSame([], $this->checks());
        $this->at('18:30');
        $this->run_();
        self::assertSame([['18:00', 'sent', 3]], $this->checks());
        // Fin entre deux créneaux (8, 10… 16, fin à 17 h) : même limite.
        $this->configure(['end_hour' => 17]);
        AlertCheck::query()->delete();
        $this->at('17:31');
        $this->run_();
        self::assertSame([], $this->checks());
        $this->at('17:29');
        $this->run_();
        self::assertSame([['16:00', 'sent', 3]], $this->checks());
    }

    /** L'attente du verrou peut dépasser la limite : l'heure est relue ensuite. */
    public function test_heure_relue_apres_l_attente_du_verrou(): void
    {
        $this->at('18:29');
        $real = $this->app->make(NotificationSender::class);
        $this->partialMock(NotificationSender::class, function ($mock) use ($real): void {
            $mock->shouldReceive('lock')->once()->andReturnUsing(function () use ($real): void {
                $real->lock();
                $this->at('18:45');
            });
        });
        $this->run_();
        self::assertSame([], $this->checks());
        self::assertSame(0, NotificationMessage::query()->count());
    }

    /** Même règle pour le second verrou, celui de l'événement : il est pris après celui des envois. */
    public function test_heure_relue_apres_l_attente_du_verrou_de_l_evenement(): void
    {
        $this->at('18:29');
        $waited = 0;
        DB::listen(function (QueryExecuted $query) use (&$waited): void {
            if (str_contains($query->sql, '`events`') && preg_match('/for share|lock in share mode/i', $query->sql) === 1) {
                $waited++;
                $this->at('18:31');
            }
        });
        $this->run_();
        self::assertSame(1, $waited);
        self::assertSame([], $this->checks());
        self::assertSame(0, NotificationMessage::query()->count());
    }
}
