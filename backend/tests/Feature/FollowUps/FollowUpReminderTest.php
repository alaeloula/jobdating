<?php

namespace Tests\Feature\FollowUps;

use App\Models\Evaluation;
use App\Models\FollowUpReminder;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Services\Events\EventService;
use Illuminate\Support\Carbon;

/**
 * Commande `follow-ups:reminders` (T-44 ; plan v1.2, décisions 7 et 17) : jalons atteints à la date de
 * l'événement (heure du Maroc), rattrapage sans doublon, nombre de suivis « En cours », aucune notification.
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

        // Serveur arrêté jusqu'à J+95 : 30 et 90 rattrapés ensemble ; jamais de notification ici.
        Carbon::setTestNow(Carbon::parse('2027-03-20 08:00:00', 'Africa/Casablanca'));
        $this->artisan('follow-ups:reminders')->assertSuccessful();
        self::assertSame([7, 30, 90], FollowUpReminder::query()->where('event_id', $r->e1->id)->orderBy('milestone')->pluck('milestone')->all());
        self::assertSame(0, FollowUpReminder::query()->whereNotNull('notified_at')->count());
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

    /** @return list<array{int, string, int}> */
    private function of(int $eventId): array
    {
        return FollowUpReminder::query()->where('event_id', $eventId)->orderBy('milestone')->get()
            ->map(fn (FollowUpReminder $x) => [$x->milestone, $x->reached_on->toDateString(), $x->open_count])->all();
    }
}
