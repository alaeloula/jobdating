<?php

namespace App\Services\Alerts;

use App\Models\AlertCheck;
use App\Models\AlertSettings;
use App\Models\Event;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Bloc « À surveiller » et page « Alertes » (STAT-06, T-42). Nombres et liste lus dans la MÊME transaction : le
 * nombre d'une liste est toujours celui de ses lignes. Avant le jour J, aucune liste.
 */
final class AlertBoard
{
    public const NO_EVENT = 'none';

    public const BEFORE = 'before';

    public const DAY = 'day';

    public const AFTER = 'after';

    public function __construct(private readonly AlertLists $lists) {}

    /** @return array<string, mixed> */
    public function read(?AlertAudience $audience): array
    {
        return DB::transaction(function () use ($audience): array {
            $settings = AlertSettings::current();
            $event = Event::query()->current()->first();
            $phase = self::phase($event);
            $open = $event !== null && ($phase === self::DAY || $phase === self::AFTER);
            $board = [
                'event' => $event === null ? null : ['id' => $event->id, 'name' => $event->fullName(), 'date' => $event->date->toDateString()],
                'phase' => $phase,
                'settings' => self::settings($settings),
                'counts' => $open ? $this->lists->counts($event->id, $settings) : null,
                'last_check' => $open ? $this->lastCheck($event->id) : null,
                'next_check_at' => $phase === self::DAY ? AlertSchedule::next($settings, CarbonImmutable::now())?->toIso8601String() : null,
            ];
            if ($audience === null) {
                return $board;
            }
            $audience = new AlertAudience($this->lists->canonical($audience->list, $settings), $audience->campusIds, $audience->filiereIds);

            return $board + [
                'list' => $audience->list->value,
                'rows' => $open ? $this->lists->rows($event->id, $audience, $settings) : [],
                'campuses' => $this->options('campuses', 'name', 'name'),
                'filieres' => $this->options('filieres', 'code', 'code'),
            ];
        });
    }

    public static function phase(?Event $event): string
    {
        if ($event === null) {
            return self::NO_EVENT;
        }

        return match ($event->date->toDateString() <=> Event::today()) {
            1 => self::BEFORE,
            0 => self::DAY,
            -1 => self::AFTER,
        };
    }

    /** @return array<string, bool|int|float|list<int>> */
    public static function settings(AlertSettings $s): array
    {
        $values = $s->values();
        unset($values['low_level_tenths']);

        return $values + ['low_level' => $s->low_level_tenths / 10, 'min_leveled' => AlertSettings::MIN_LEVELED,
            'min_decisions' => AlertSettings::MIN_DECISIONS, 'hours' => AlertSchedule::hours($s)];
    }

    /** @return array{at: string, outcome: string, learners: int}|null */
    private function lastCheck(int $eventId): ?array
    {
        $check = AlertCheck::query()->where('event_id', $eventId)->orderByDesc('id')->first();

        return $check === null ? null : ['at' => $check->created_at->toIso8601String(), 'outcome' => $check->outcome, 'learners' => $check->learners_count];
    }

    /** @return list<array{id: int, label: string}> */
    private function options(string $table, string $label, string $order): array
    {
        return array_values(DB::table($table)->orderBy($order)->orderBy('id')->get(['id', $label])
            ->map(fn (object $r) => ['id' => (int) $r->id, 'label' => (string) $r->{$label}])->all());
    }
}
