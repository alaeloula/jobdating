<?php

namespace Tests\Feature\FollowUps;

use App\Models\Evaluation;
use App\Models\FollowUpReminder;
use App\Models\NotificationMessage;
use App\Models\NotificationRecipient;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Services\Events\EventService;
use App\Services\FollowUps\FollowUpReminderNotifier;
use App\Services\FollowUps\FollowUpReminderService;
use App\Services\Notifications\NotificationSender;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use RuntimeException;

/**
 * Commande `follow-ups:reminders` (T-44 ; plan v1.2, décisions 7 et 17) : jalons atteints à la date de
 * l'événement (heure du Maroc), rattrapage sans doublon, nombre de suivis « En cours » ; puis une notification à l'équipe CME pour le
 * jalon le plus récent seulement (T-42).
 */
class FollowUpReminderTest extends FollowUpTestCase
{
    /** @return list<array{int, int, string, int}> événement, jalon, date théorique, suivis ouverts */
    private function reminders(): array
    {
        return FollowUpReminder::query()->orderBy('event_id')->orderBy('milestone')->get()
            ->map(fn (FollowUpReminder $r) => [$r->event_id, $r->milestone, $r->reached_on->toDateString(), $r->open_count])->all();
    }

    public function test_jalons_rattrapage_sans_doublon_et_heure_du_maroc(): void
    {
        $r = $this->ref;
        // 16/12/2026 : E2 (10/12/2025) a passé ses trois jalons → rattrapage des trois ; E1 aucun ; E3 (sans passage) aussi.
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        $e2 = [[$r->e2->id, 7, '2025-12-17', 1], [$r->e2->id, 30, '2026-01-09', 1], [$r->e2->id, 90, '2026-03-10', 1]];
        $e3 = [[$r->e3->id, 7, '2024-12-19', 0], [$r->e3->id, 30, '2025-01-11', 0], [$r->e3->id, 90, '2025-03-12', 0]];
        $expected = $r->e2->id < $r->e3->id ? [...$e2, ...$e3] : [...$e3, ...$e2];
        self::assertSame($expected, $this->reminders());

        // Relance le même jour : aucun doublon.
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertCount(6, $this->reminders());

        // E1 : la veille de J+7 à 23:59 (heure du Maroc), rien ; à J+7, le jalon 7 avec 4 suivis « En cours ».
        Carbon::setTestNow(Carbon::parse('2026-12-21 23:59:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertSame(0, FollowUpReminder::query()->where('event_id', $r->e1->id)->count());
        PassageFollowUp::query()->forceCreate(['passage_id' => $r->p['p1']->id, 'status' => 'abandonne', 'revision' => 1, 'updated_by' => $this->cme->id, 'updated_at' => now()]);
        Carbon::setTestNow(Carbon::parse('2026-12-22 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertSame([[7, '2026-12-22', 3]], FollowUpReminder::query()->where('event_id', $r->e1->id)->get()
            ->map(fn (FollowUpReminder $x) => [$x->milestone, $x->reached_on->toDateString(), $x->open_count])->all());

        // Serveur arrêté jusqu'à J+95 : 30 et 90 rattrapés ensemble.
        Carbon::setTestNow(Carbon::parse('2027-03-20 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertSame([7, 30, 90], FollowUpReminder::query()->where('event_id', $r->e1->id)->orderBy('milestone')->pluck('milestone')->all());
    }

    public function test_report_de_l_evenement_jalons_de_l_ancienne_date_retires(): void
    {
        $r = $this->ref;
        // Événement fictif futur, sans passage : J+7 de l'ancienne date mémorisé à 0.
        $event = $r->event('2027-10-01');
        Carbon::setTestNow(Carbon::parse('2027-10-08 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertSame([[7, '2027-10-08', 0]], $this->of($event->id));

        // Report au 1er novembre (autorisé : aucun passage) : jalons de l'ancienne date retirés DANS la modification.
        app(EventService::class)->update($event, ['date' => '2027-11-01'], $this->admin);
        self::assertSame([], $this->of($event->id));

        // Un passage, puis le nouveau J+7 : jalon à la NOUVELLE date avec le suivi ouvert.
        $r->passage($r->c, $r->z, $event->refresh(), '09:00', Passage::EVALUATED, ['outcome' => Evaluation::RETAINED]);
        Carbon::setTestNow(Carbon::parse('2027-11-08 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertSame([[7, '2027-11-08', 1]], $this->of($event->id));
    }

    public function test_jalon_perime_non_notifie_remplace_jalon_notifie_garde(): void
    {
        $r = $this->ref;
        $event = $r->event('2027-10-01');
        // Lignes laissées par une ancienne date (par exemple écrites avant ce correctif).
        FollowUpReminder::query()->forceCreate(['event_id' => $event->id, 'milestone' => 7, 'reached_on' => '2027-09-08', 'open_count' => 0, 'created_at' => now()]);
        FollowUpReminder::query()->forceCreate(['event_id' => $event->id, 'milestone' => 30, 'reached_on' => '2027-10-01', 'open_count' => 2, 'created_at' => now(),
            'notified_at' => now(), 'notification_outcome' => 'sent']);
        $r->passage($r->c, $r->z, $event, '09:00', Passage::EVALUATED, ['outcome' => Evaluation::RETAINED]);
        Carbon::setTestNow(Carbon::parse('2027-11-05 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        // J+7 périmé et non notifié : remplacé à la bonne date ; J+30 déjà notifié : jamais touché.
        self::assertSame([[7, '2027-10-08', 1], [30, '2027-10-01', 2]], $this->of($event->id));
    }

    /** @return array<int, string|null> jalon => résultat */
    private function outcomes(int $eventId): array
    {
        return FollowUpReminder::query()->where('event_id', $eventId)->orderBy('milestone')->pluck('notification_outcome', 'milestone')->all();
    }

    private function remind(string $day): void
    {
        Carbon::setTestNow(Carbon::parse("{$day} 08:00:00", 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
    }

    public function test_un_rappel_a_la_cme_seule_avec_la_page_du_suivi(): void
    {
        $e1 = $this->ref->e1;
        $this->remind('2026-12-22');
        $m = NotificationMessage::query()->where('event_id', $e1->id)->sole();
        self::assertSame(['4 suivis encore « En cours »', "Rappel J+7 : 7 jours après {$e1->fullName()}."], [$m->title, $m->body]);
        self::assertSame(['rappel', 'follow_ups', NotificationSender::SYSTEM_SENDER], [$m->type->value, $m->link?->value, $m->sender_label]);
        self::assertSame([$this->cme->id], NotificationRecipient::query()->where('message_id', $m->id)->pluck('user_id')->all());
        self::assertSame([7 => 'sent'], $this->outcomes($e1->id));

        // Même jour, puis lendemain : jamais deux fois.
        $this->remind('2026-12-22');
        $this->remind('2026-12-23');
        self::assertSame(1, NotificationMessage::query()->where('event_id', $e1->id)->count());
        $this->remind('2027-01-14');
        self::assertSame([7 => 'sent', 30 => 'sent'], $this->outcomes($e1->id));
        self::assertSame(2, NotificationMessage::query()->where('event_id', $e1->id)->count());
    }

    public function test_rattrapage_le_plus_recent_seulement_et_jalon_a_zero_jamais_envoye(): void
    {
        // E2 (3 jalons manqués, 1 suivi ouvert) : J+90 seulement. E3 (aucun suivi) : rien.
        $this->remind('2026-12-16');
        self::assertSame([7 => 'skipped', 30 => 'skipped', 90 => 'sent'], $this->outcomes($this->ref->e2->id));
        self::assertSame([7 => 'skipped', 30 => 'skipped', 90 => 'skipped'], $this->outcomes($this->ref->e3->id));
        self::assertSame(['1 suivi encore « En cours »'], NotificationMessage::query()->pluck('title')->all());
        // Un suivi ouvert ensuite : les jalons classés ne redeviennent jamais éligibles.
        $this->ref->passage($this->ref->c, $this->ref->y, $this->ref->e3, '09:00', Passage::EVALUATED, ['outcome' => Evaluation::RETAINED]);
        $this->remind('2026-12-17');
        self::assertSame(1, NotificationMessage::query()->count());
    }

    public function test_nombre_relu_a_l_envoi_et_tombe_a_zero(): void
    {
        $this->app->make(FollowUpReminderService::class)->record(CarbonImmutable::parse('2026-12-22 08:00', 'Africa/Casablanca'));
        $close = fn (string $p) => PassageFollowUp::query()->forceCreate(['passage_id' => $this->ref->p[$p]->id, 'status' => 'abandonne', 'revision' => 1, 'updated_by' => $this->cme->id, 'updated_at' => now()]);
        array_map($close, ['p1', 'p2', 'p3']);
        $this->remind('2026-12-22');
        self::assertSame('1 suivi encore « En cours »', NotificationMessage::query()->where('event_id', $this->ref->e1->id)->sole()->title);

        // E2 : son seul suivi est clos entre la mémorisation et l'envoi.
        FollowUpReminder::query()->where('event_id', $this->ref->e2->id)->update(['notified_at' => null, 'notification_outcome' => null]);
        NotificationMessage::query()->where('event_id', $this->ref->e2->id)->delete();
        $close('p5');
        $this->remind('2026-12-23');
        self::assertSame(0, NotificationMessage::query()->where('event_id', $this->ref->e2->id)->count());
        self::assertSame('skipped', $this->outcomes($this->ref->e2->id)[90]);
    }

    public function test_aucun_compte_cme_rien_n_est_classe_puis_reprise(): void
    {
        $this->cme->forceFill(['deactivated_at' => now()])->save();
        $this->remind('2026-12-22');
        self::assertSame([7 => null], $this->outcomes($this->ref->e1->id));
        self::assertSame(0, NotificationMessage::query()->count());
        $this->cme->forceFill(['deactivated_at' => null])->save();
        $this->remind('2026-12-23');
        self::assertSame([7 => 'sent'], $this->outcomes($this->ref->e1->id));
    }

    /** Ancienne ligne encore présente au moment de l'envoi : ni envoyée, ni classée. */
    public function test_jalon_d_une_autre_date_ni_envoye_ni_classe(): void
    {
        $e1 = $this->ref->e1->id;
        FollowUpReminder::query()->forceCreate(['event_id' => $e1, 'milestone' => 7, 'reached_on' => '2026-12-10', 'open_count' => 4, 'created_at' => now()]);
        self::assertSame(['sent' => 0, 'failed' => 0], $this->app->make(FollowUpReminderNotifier::class)->notify(CarbonImmutable::parse('2026-12-30 08:00', 'Africa/Casablanca')));
        self::assertSame([7 => null], $this->outcomes($e1));
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_un_evenement_en_echec_n_arrete_pas_les_autres(): void
    {
        $real = $this->app->make(NotificationSender::class);
        $e2 = $this->ref->e2->id;
        $this->partialMock(NotificationSender::class, function ($mock) use ($real, $e2): void {
            $mock->shouldReceive('lock')->andReturnUsing(fn () => $real->lock());
            $mock->shouldReceive('toTeam')->andReturnUsing(fn (...$a) => end($a) === $e2 ? throw new RuntimeException('Échec fictif') : $real->toTeam(...$a));
        });
        Carbon::setTestNow(Carbon::parse('2026-12-22 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertFailed();
        self::assertSame([7 => 'sent'], $this->outcomes($this->ref->e1->id));
        self::assertSame([7 => null, 30 => null, 90 => null], $this->outcomes($e2));
    }

    /** @return list<array{int, string, int}> */
    private function of(int $eventId): array
    {
        return FollowUpReminder::query()->where('event_id', $eventId)->orderBy('milestone')->get()
            ->map(fn (FollowUpReminder $x) => [$x->milestone, $x->reached_on->toDateString(), $x->open_count])->all();
    }
}
