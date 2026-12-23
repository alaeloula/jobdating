<?php

namespace App\Services\Alerts;

use App\Models\AlertSettings;
use App\Models\Event;
use Carbon\CarbonImmutable;

/** Créneaux de la vérification automatique (NOTIF-02, T-42), à l'heure du Maroc. */
final class AlertSchedule
{
    /** Une vérification manquée n'est plus rattrapée au-delà de ce délai après l'heure de fin (revue du 23/12). */
    public const GRACE_MINUTES = 30;

    /** @return list<int> heures des vérifications d'une journée */
    public static function hours(AlertSettings $s): array
    {
        $hours = [];
        for ($hour = $s->start_hour; $hour <= $s->end_hour; $hour += max(1, $s->every_hours)) {
            $hours[] = $hour;
        }

        return $hours;
    }

    /**
     * Créneau à traiter maintenant : le dernier commencé, tant que le suivant n'est pas atteint et au plus tard
     * 30 minutes après l'heure de fin. Rien si les envois sont suspendus, ni pour un créneau commencé avant le dernier changement d'horaire.
     */
    public static function due(AlertSettings $s, CarbonImmutable $now): ?CarbonImmutable
    {
        if (! $s->enabled) {
            return null;
        }
        $slot = null;
        foreach (self::slots($s, $now) as $candidate) {
            if ($candidate <= $now) {
                $slot = $candidate;
            }
        }
        if ($slot === null || $now >= $slot->addHours($s->every_hours) || $now > $slot->setTime($s->end_hour, self::GRACE_MINUTES)) {
            return null;
        }

        return $s->schedule_changed_at !== null && $slot < $s->schedule_changed_at ? null : $slot;
    }

    /** Prochaine vérification de la journée. */
    public static function next(AlertSettings $s, CarbonImmutable $now): ?CarbonImmutable
    {
        if (! $s->enabled) {
            return null;
        }
        foreach (self::slots($s, $now) as $candidate) {
            if ($candidate > $now) {
                return $candidate;
            }
        }

        return null;
    }

    /** @return list<CarbonImmutable> */
    private static function slots(AlertSettings $s, CarbonImmutable $now): array
    {
        $day = $now->setTimezone(Event::TIMEZONE)->startOfDay();

        return array_map(fn (int $hour) => $day->setTime($hour, 0), self::hours($s));
    }
}
