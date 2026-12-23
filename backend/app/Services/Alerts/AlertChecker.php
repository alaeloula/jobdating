<?php

namespace App\Services\Alerts;

use App\Enums\NotificationLink;
use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Models\AlertCheck;
use App\Models\AlertSettings;
use App\Models\Event;
use App\Models\NotificationMessage;
use App\Models\User;
use App\Services\Events\EventRuleException;
use App\Services\Notifications\NotificationSender;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Vérification des apprenants sous le seuil, le jour de l'événement courant (NOTIF-02, T-42 ; DECISIONS 23/12).
 * Automatique : un message au plus par créneau, réservé dans `alert_checks` DANS la transaction de l'envoi. Un
 * échec annule tout : le créneau est repris au passage suivant de la commande. Ordre des verrous : envois, puis
 * événement, comme `NotificationSender::send`.
 */
final class AlertChecker
{
    public function __construct(private readonly AlertLists $lists, private readonly NotificationSender $sender) {}

    /** @return AlertCheck|null `null` : rien à vérifier maintenant */
    public function runDue(): ?AlertCheck
    {
        // Lecture simple d'abord : hors du jour J, la commande ne prend aucun verrou.
        if ($this->dueEvent() === null) {
            return null;
        }

        return DB::transaction(function (): ?AlertCheck {
            $this->sender->lock();
            $due = $this->dueEvent(lock: true);
            if ($due === null) {
                return null;
            }
            [$event, $settings, $slot, $now] = $due;
            if (! $this->lists->hasPassages($event->id)) {
                return $this->note($event, $slot, AlertCheck::NOT_STARTED);
            }
            $campuses = $this->lists->belowNotifyByCampus($event->id, $settings);
            $count = array_sum($campuses);
            if ($count === 0) {
                return $this->note($event, $slot, AlertCheck::NOBODY);
            }
            $message = $this->notify(null, null, $event, $settings, $campuses, $now);

            return $this->note($event, $slot, $message === null ? AlertCheck::NO_RECIPIENT : AlertCheck::SENT, $count, $message);
        }, 3);
    }

    /**
     * Nombres montrés avant la confirmation, avec l'événement et le seuil qui les ont produits (rendus à l'envoi).
     *
     * @return array{learners: int, recipients: int, event_id: int, below: int}
     */
    public function preview(User $user): array
    {
        $event = $this->today();
        $settings = AlertSettings::current();
        $this->ensureStarted($event);

        return [
            'learners' => array_sum($this->lists->belowNotifyByCampus($event->id, $settings)),
            'recipients' => $this->sender->teamCount($user),
            'event_id' => $event->id,
            'below' => $settings->notify_below,
        ];
    }

    /**
     * Bouton « Vérifier et prévenir l'équipe ». Même tentative : le message existant est rendu, sans second envoi.
     *
     * @param  int  $eventId  événement confirmé à l'écran
     * @param  int  $below  seuil confirmé à l'écran
     */
    public function notifyNow(User $user, string $attemptId, int $eventId, int $below): NotificationMessage
    {
        return DB::transaction(function () use ($user, $attemptId, $eventId, $below): NotificationMessage {
            $this->sender->lock();
            // Avant tout contrôle : un refus prouve que cet envoi n'existe pas.
            $known = $this->sender->teamAttempt($user, $attemptId);
            if ($known !== null) {
                return $known;
            }
            $event = $this->today(lock: true);
            $settings = AlertSettings::current();
            if ($event->id !== $eventId || $settings->notify_below !== $below) {
                throw new EventRuleException('alert_changed', 'Le seuil ou l’événement a changé : rien n’a été envoyé. Vérifiez les nouveaux nombres.');
            }
            $this->ensureStarted($event);
            $campuses = $this->lists->belowNotifyByCampus($event->id, $settings);
            if ($campuses === []) {
                throw new EventRuleException('alert_nobody', 'Aucun apprenant sous le seuil : aucun message envoyé.');
            }
            $message = $this->notify($user, $attemptId, $event, $settings, $campuses, CarbonImmutable::now());
            if ($message === null) {
                throw new EventRuleException('alert_no_recipient', 'Aucun autre compte administrateur ou CME à prévenir.');
            }
            $this->note($event, null, AlertCheck::SENT, array_sum($campuses), $message);

            return $message;
        }, 3);
    }

    /** @param array<string, int> $campuses */
    private function notify(?User $user, ?string $attemptId, Event $event, AlertSettings $settings, array $campuses, CarbonImmutable $now): ?NotificationMessage
    {
        $count = array_sum($campuses);
        $lines = array_map(fn (string $campus, int $n) => "{$campus} : {$n}", array_map('strval', array_keys($campuses)), $campuses);

        return $this->sender->toTeam(
            $user,
            $attemptId,
            NotificationType::Alerte,
            $count.($count > 1 ? ' apprenants ' : ' apprenant ').self::threshold($settings->notify_below),
            mb_substr($event->fullName().', à '.$now->setTimezone(Event::TIMEZONE)->format('H:i')."\n".implode("\n", $lines), 0, NotificationMessage::BODY_MAX),
            NotificationTarget::Staff,
            NotificationLink::Alerts,
            $event->id,
        );
    }

    private static function threshold(int $below): string
    {
        return $below === 1 ? 'sans aucun passage' : "avec moins de {$below} passages";
    }

    /**
     * Heure et réglages lus APRÈS l'attente des verrous (envois, puis événement) : jamais un envoi hors de la plage.
     *
     * @return array{Event, AlertSettings, CarbonImmutable, CarbonImmutable}|null événement du jour, réglages, créneau à traiter, heure
     */
    private function dueEvent(bool $lock = false): ?array
    {
        $event = Event::query()->current()->when($lock, fn ($q) => $q->sharedLock())->first();
        $now = CarbonImmutable::now();
        $settings = AlertSettings::current();
        $slot = AlertSchedule::due($settings, $now);
        if ($event === null || $slot === null || $event->date->toDateString() !== $slot->toDateString()
            || AlertCheck::query()->where('event_id', $event->id)->where('slot_at', $slot->toDateTimeString())->exists()) {
            return null;
        }

        return [$event, $settings, $slot, $now];
    }

    private function today(bool $lock = false): Event
    {
        $event = Event::query()->current()->when($lock, fn ($q) => $q->sharedLock())->first();
        if ($event === null || $event->date->toDateString() !== Event::today()) {
            throw new EventRuleException('alert_not_today', 'Cette vérification est possible le jour de l’événement seulement.');
        }

        return $event;
    }

    /** Même règle que la vérification automatique : avant le premier passage, tous les apprenants sont sous le seuil. */
    private function ensureStarted(Event $event): void
    {
        if (! $this->lists->hasPassages($event->id)) {
            throw new EventRuleException('alert_not_started', 'Aucun passage n’a encore commencé : rien à signaler à l’équipe pour le moment.');
        }
    }

    private function note(Event $event, ?CarbonImmutable $slot, string $outcome, int $learners = 0, ?NotificationMessage $message = null): AlertCheck
    {
        return AlertCheck::query()->forceCreate([
            'event_id' => $event->id, 'slot_at' => $slot, 'outcome' => $outcome, 'learners_count' => $learners, 'message_id' => $message?->id,
        ]);
    }
}
