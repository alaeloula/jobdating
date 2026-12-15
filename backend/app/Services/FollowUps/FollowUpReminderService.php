<?php

namespace App\Services\FollowUps;

use App\Models\Event;
use App\Models\FollowUpReminder;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Mémorisation des jalons J+7, J+30, J+90 (T-44 ; plan v1.2, décisions 7 et 17). Lancée chaque jour : chaque
 * jalon ATTEINT (date de l'événement + n jours, heure du Maroc) et pas encore mémorisé est enregistré une fois,
 * avec le nombre de suivis « En cours » à ce moment (même expression du statut effectif que la liste). Après un
 * arrêt, tous les jalons manqués sont rattrapés ; l'unicité `(event_id, milestone)` empêche tout doublon.
 * Aucune notification ici : T-41 lira ces lignes (`notified_at`, `notification_outcome`).
 */
final class FollowUpReminderService
{
    public function __construct(private readonly FollowUpService $followUps) {}

    /** @return int nombre de jalons mémorisés */
    public function record(?CarbonImmutable $now = null): int
    {
        $now ??= CarbonImmutable::now();
        $today = $now->setTimezone(Event::TIMEZONE)->toDateString();
        $first = min(FollowUpReminder::MILESTONES);
        $ids = Event::query()->whereDate('date', '<=', CarbonImmutable::parse($today)->subDays($first)->toDateString())->pluck('id');

        $created = 0;
        foreach ($ids as $id) {
            $created += $this->recordFor((int) $id, $today, $now);
        }

        return $created;
    }

    /**
     * Jalons d'UN événement, sous verrou de sa ligne (revue du code T-44, constat 1) : un changement de date
     * (`EventService::update`, même verrou) ne peut ni se glisser entre la lecture de la date et l'insertion,
     * ni laisser un jalon calculé sur l'ancienne date. Un jalon non notifié dont la date théorique ne
     * correspond plus est remplacé ; un jalon déjà notifié n'est jamais touché.
     */
    private function recordFor(int $eventId, string $today, CarbonImmutable $now): int
    {
        return DB::transaction(function () use ($eventId, $today, $now): int {
            $event = Event::query()->whereKey($eventId)->lockForUpdate()->first();
            if ($event === null) {
                return 0;
            }
            $existing = FollowUpReminder::query()->where('event_id', $eventId)->get()->keyBy('milestone');
            $open = null;
            $created = 0;
            foreach (FollowUpReminder::MILESTONES as $days) {
                $reachedOn = $event->date->copy()->addDays($days)->toDateString();
                if ($reachedOn > $today) {
                    continue;
                }
                $known = $existing->get($days);
                if ($known !== null) {
                    if ($known->notified_at !== null || $known->reached_on->toDateString() === $reachedOn) {
                        continue;
                    }
                    FollowUpReminder::query()->whereKey($known->id)->delete();
                }
                $open ??= $this->followUps->openCounts([$eventId])[$eventId] ?? 0;
                $created += DB::table('follow_up_reminders')->insertOrIgnore([
                    'event_id' => $eventId,
                    'milestone' => $days,
                    'reached_on' => $reachedOn,
                    'open_count' => $open,
                    'created_at' => $now,
                ]);
            }

            return $created;
        });
    }
}
