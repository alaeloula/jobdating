<?php

namespace App\Services\FollowUps;

use App\Enums\NotificationLink;
use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Models\Event;
use App\Models\FollowUpReminder;
use App\Services\Notifications\NotificationSender;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Notification des jalons J+7, J+30 et J+90 à l'équipe CME (T-42 ; `PLAN-T-44.md`, décision 17). Une seule par
 * événement : le jalon le plus récent. Les plus anciens, et un jalon sans suivi « En cours », sont classés sans
 * envoi et ne redeviennent jamais éligibles. Jalons relus sous le verrou de l'événement, pris APRÈS celui des
 * envois (même ordre que `NotificationSender::send`).
 */
final class FollowUpReminderNotifier
{
    public const SENT = 'sent';

    public const SKIPPED = 'skipped';

    public function __construct(private readonly FollowUpService $followUps, private readonly NotificationSender $sender) {}

    /** @return array{sent: int, failed: int} un événement en échec n'arrête pas les autres : repris le lendemain */
    public function notify(?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now();
        $result = ['sent' => 0, 'failed' => 0];
        foreach (FollowUpReminder::query()->whereNull('notified_at')->distinct()->orderBy('event_id')->pluck('event_id') as $eventId) {
            try {
                $result['sent'] += (int) $this->notifyEvent((int) $eventId, $now);
            } catch (Throwable $e) {
                report($e);
                $result['failed']++;
            }
        }

        return $result;
    }

    private function notifyEvent(int $eventId, CarbonImmutable $now): bool
    {
        return DB::transaction(function () use ($eventId, $now): bool {
            $this->sender->lock();
            $event = Event::query()->whereKey($eventId)->lockForUpdate()->first();
            if ($event === null) {
                return false;
            }
            $today = $now->setTimezone(Event::TIMEZONE)->toDateString();
            // Un jalon calculé sur une autre date n'est ni envoyé ni classé : la mémorisation le remplacera.
            $valid = FollowUpReminder::query()->where('event_id', $eventId)->orderByDesc('milestone')->get()
                ->filter(fn (FollowUpReminder $r) => $r->reached_on->toDateString() <= $today
                    && $r->reached_on->toDateString() === $event->date->copy()->addDays($r->milestone)->toDateString());
            $latest = $valid->first();
            if ($latest !== null && $latest->notified_at === null && $latest->open_count > 0) {
                $open = $this->followUps->openCounts([$eventId])[$eventId] ?? 0;
                if ($open > 0) {
                    if (! $this->send($event, $latest->milestone, $open)) {
                        return false; // Aucun compte CME actif : rien n'est classé, nouvel essai demain.
                    }
                    $this->close($latest, self::SENT, $now);
                }
            }
            foreach ($valid as $reminder) {
                if ($reminder->notified_at === null) {
                    $this->close($reminder, self::SKIPPED, $now);
                }
            }

            return $latest?->notification_outcome === self::SENT && $latest->wasChanged('notification_outcome');
        }, 3);
    }

    private function send(Event $event, int $days, int $open): bool
    {
        return $this->sender->toTeam(
            null,
            null,
            NotificationType::Rappel,
            $open > 1 ? "{$open} suivis encore « En cours »" : '1 suivi encore « En cours »',
            "Rappel J+{$days} : {$days} jours après {$event->fullName()}.",
            NotificationTarget::Role,
            NotificationLink::FollowUps,
            $event->id,
        ) !== null;
    }

    private function close(FollowUpReminder $reminder, string $outcome, CarbonImmutable $now): void
    {
        $reminder->forceFill(['notified_at' => $now, 'notification_outcome' => $outcome])->save();
    }
}
