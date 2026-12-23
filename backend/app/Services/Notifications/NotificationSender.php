<?php

namespace App\Services\Notifications;

use App\Enums\AuditAction;
use App\Enums\NotificationLink;
use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AlertSettings;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\NotificationMessage;
use App\Models\User;
use App\Services\Alerts\AlertAudience;
use App\Services\Alerts\AlertBoard;
use App\Services\Alerts\AlertLists;
use App\Services\AuditLogger;
use App\Services\Events\EventRuleException;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Envoi des notifications (NOTIF-01, T-41 ; DECISIONS 16/12 et 22/12). Permission vérifiée par les routes ; la
 * cible permise à chaque rôle est vérifiée ici. Aucune limite d'envoi (DECISIONS 22/12).
 */
class NotificationSender
{
    /** Expéditeur affiché d'un envoi automatique (T-42 ; DECISIONS 23/12). */
    public const SYSTEM_SENDER = 'JobDating (automatique)';

    public function __construct(private readonly AuditLogger $audit, private readonly AlertLists $alerts) {}

    /**
     * Enregistre le message, ses destinataires et sa trace dans la MÊME transaction : tout ou rien (DECISIONS
     * 22/12, distribution directe). Même tentative : le message existant est rendu, sans second envoi.
     *
     * @return array{NotificationMessage, bool} le message, et vrai s'il vient d'être créé
     */
    public function send(User $sender, string $attemptId, NotificationType $type, string $title, string $body, NotificationTarget $target, ?Role $targetRole, ?int $eventId, ?AlertAudience $audience = null): array
    {
        $this->authorizeTarget($sender, $target, $targetRole, $audience);
        $content = [
            'type' => $type,
            'title' => $title,
            'body' => $body,
            'target' => $target,
            'target_role' => $targetRole,
            'target_filter' => $audience?->key(),
            'event_id' => $target->needsEvent() ? $eventId : null,
        ];

        return DB::transaction(function () use ($sender, $attemptId, $content, $target, $targetRole, $eventId, $audience): array {
            // Envois l'un après l'autre (numéros visibles dans l'ordre), PUIS événement : même ordre pour tous.
            $this->lock();
            // Cherché APRÈS le verrou et AVANT les contrôles : un refus prouve que cet envoi n'existe pas.
            $known = $this->attempt($sender, $attemptId, $content);
            if ($known !== null) {
                return [$known, false];
            }
            $event = $this->currentEvent($target, $eventId, lock: true);
            $message = $this->publish($sender, $attemptId, $content, $this->recipients($sender->id, $target, $targetRole, $event?->id, $audience), $event);
            if ($message === null) {
                throw ValidationException::withMessages(['target' => 'Aucun destinataire pour ce choix.']);
            }

            return [$message, true];
        }, 3);
    }

    /** Premier verrou de tout envoi, dans la transaction de l'appelant ; l'événement est verrouillé APRÈS. */
    public function lock(): void
    {
        DB::table('notification_send_locks')->where('id', 1)->lockForUpdate()->first();
    }

    /**
     * Message à l'équipe préparé par l'application (alertes et rappels, T-42), dans la transaction de l'appelant et
     * sous `lock()`. Sans expéditeur : envoi automatique.
     *
     * @return NotificationMessage|null `null` : aucun destinataire, rien n'est enregistré
     */
    public function toTeam(?User $sender, ?string $attemptId, NotificationType $type, string $title, string $body, NotificationTarget $target, NotificationLink $link, int $eventId): ?NotificationMessage
    {
        $role = $target === NotificationTarget::Role ? Role::Cme : null;

        return $this->publish($sender, $attemptId ?? (string) Str::uuid(), [
            'type' => $type, 'title' => $title, 'body' => $body, 'target' => $target, 'target_role' => $role,
            'event_id' => $eventId, 'link' => $link,
        ], $this->recipients($sender?->id, $target, $role, $eventId), Event::query()->find($eventId));
    }

    /** Envoi à l'équipe déjà fait pour cette tentative (bouton de la page « Alertes »). */
    public function teamAttempt(User $sender, string $attemptId): ?NotificationMessage
    {
        return $this->attempt($sender, $attemptId, ['target' => NotificationTarget::Staff]);
    }

    public function teamCount(User $sender): int
    {
        return $this->recipients($sender->id, NotificationTarget::Staff, null, null)->count();
    }

    /**
     * Message, destinataires et trace ; tout est effacé s'il n'y a aucun destinataire.
     *
     * @param  array<string, mixed>  $content
     * @param  Builder<User>  $recipients
     */
    private function publish(?User $sender, string $attemptId, array $content, Builder $recipients, ?Event $event): ?NotificationMessage
    {
        $message = NotificationMessage::query()->forceCreate($content + [
            'sender_id' => $sender?->id,
            'sender_role' => $sender?->currentRole(),
            'sender_label' => $sender === null ? self::SYSTEM_SENDER : $this->senderLabel($sender),
            'attempt_id' => $attemptId,
        ]);
        $count = $this->deliver($message, $recipients);
        if ($count === 0) {
            $message->delete();

            return null;
        }
        $message->forceFill(['recipients_count' => $count])->save();
        $this->audit->record(AuditAction::NotificationSent, $message, new: array_filter([
            'type' => $message->type->value,
            'cible' => $message->target->label(),
            'role' => $message->target_role?->label(),
            'evenement' => $event?->fullName(),
            'destinataires' => $count,
        ], fn ($value) => $value !== null), actor: $sender);

        return $message;
    }

    /** Nombre de destinataires montré avant la confirmation. */
    public function count(User $sender, NotificationTarget $target, ?Role $targetRole, ?int $eventId, ?AlertAudience $audience = null): int
    {
        $this->authorizeTarget($sender, $target, $targetRole, $audience);

        return $this->recipients($sender->id, $target, $targetRole, $this->currentEvent($target, $eventId)?->id, $audience)->count();
    }

    /**
     * Une ligne par destinataire, en UNE instruction : la liste est exactement celle du moment de l'envoi.
     *
     * @param  Builder<User>  $recipients
     */
    private function deliver(NotificationMessage $message, Builder $recipients): int
    {
        return DB::table('notifications')->insertUsing(
            ['message_id', 'user_id', 'created_at'],
            $recipients->selectRaw('?, users.id, ?', [$message->id, $message->created_at])->toBase(),
        );
    }

    /**
     * Comptes non désactivés et non supprimés, sans l'expéditeur. Un compte pas encore activé reçoit aussi le
     * message : il le trouve à sa première connexion.
     *
     * @return Builder<User>
     */
    private function recipients(?int $senderId, NotificationTarget $target, ?Role $role, ?int $eventId, ?AlertAudience $audience = null): Builder
    {
        $query = User::query()->whereNull('users.deactivated_at')->when($senderId !== null, fn (Builder $q) => $q->whereKeyNot($senderId));
        $learners = Learner::query()->select('user_id')
            ->whereIn('id', EventLearner::query()->select('learner_id')->where('event_id', $eventId)->whereNull('removed_at'));

        return match ($target) {
            NotificationTarget::All => $query,
            NotificationTarget::Role => $query->whereHas('roles', fn (Builder $q) => $q->where('name', $role?->value)),
            NotificationTarget::EventLearners => $query->whereIn('users.id', $learners),
            NotificationTarget::Staff => $query->whereHas('roles', fn (Builder $q) => $q->whereIn('name', [Role::Administrateur->value, Role::Cme->value])),
            // Comptes lus AVANT l'enregistrement : l'insertion ne verrouille jamais les passages en cours.
            NotificationTarget::AlertLearners => $query->whereIn('users.id', $audience === null || $eventId === null ? []
                : $this->alerts->userIds($eventId, $audience, AlertSettings::current())),
            NotificationTarget::EventParticipants => $query->where(fn (Builder $q) => $q
                ->whereIn('users.id', $learners)
                ->orWhereIn('users.id', Company::query()->select('user_id')
                    ->whereIn('id', EventCompany::query()->select('company_id')->where('event_id', $eventId)))),
        };
    }

    /** CDC 3.2 : l'entreprise n'écrit qu'à l'équipe CME. Cible « liste d'alerte » : droit et listes permises (T-42). */
    private function authorizeTarget(User $sender, NotificationTarget $target, ?Role $targetRole, ?AlertAudience $audience): void
    {
        $role = $sender->currentRole();
        if ($target === NotificationTarget::Staff || ($target === NotificationTarget::AlertLearners
            && ($audience === null || ! $audience->list->writable()
                // Sans accès aux alertes, ni leur nombre ni leurs apprenants.
                || ! $sender->can(Permission::DashboardGlobal->value) || ! $sender->can(Permission::AlertsNotify->value)))) {
            throw new AuthorizationException('Ces destinataires ne sont pas autorisés.');
        }
        if ($role === Role::Administrateur || $role === Role::Cme) {
            return;
        }
        if ($role !== Role::Entreprise || $target !== NotificationTarget::Role || $targetRole !== Role::Cme) {
            throw new AuthorizationException('Vous pouvez écrire à l’équipe CME uniquement.');
        }
    }

    /**
     * L'événement affiché par l'écran doit toujours être l'événement courant. À l'envoi, il est verrouillé en lecture,
     * comme pour un passage : il reste courant jusqu'à l'enregistrement des destinataires.
     */
    private function currentEvent(NotificationTarget $target, ?int $eventId, bool $lock = false): ?Event
    {
        if (! $target->needsEvent()) {
            return null;
        }
        $event = Event::query()->current()->when($lock, fn (Builder $q) => $q->sharedLock())->first();
        if ($event === null || $event->id !== $eventId) {
            throw new EventRuleException('event_not_current', 'L’événement courant a changé : vérifiez les destinataires.');
        }
        if ($target === NotificationTarget::AlertLearners && AlertBoard::phase($event) === AlertBoard::BEFORE) {
            throw new EventRuleException('alert_not_open', 'Les alertes commencent le jour de l’événement.');
        }

        return $event;
    }

    /** @param array<string, mixed> $content */
    private function attempt(User $sender, string $attemptId, array $content): ?NotificationMessage
    {
        $message = NotificationMessage::query()->where('sender_id', $sender->id)->where('attempt_id', $attemptId)->first();
        if ($message === null) {
            return null;
        }
        foreach ($content as $key => $value) {
            if ($message->getAttribute($key) !== $value) {
                throw new EventRuleException('attempt_conflict', 'Ce message a déjà été envoyé avec un autre contenu.');
            }
        }

        return $message;
    }

    /** Jamais le nom de la personne (DECISIONS 22/12). */
    private function senderLabel(User $sender): string
    {
        return match ($sender->currentRole()) {
            Role::Administrateur => 'Administration',
            Role::Entreprise => (string) Company::query()->where('user_id', $sender->id)->value('name'),
            default => 'Équipe CME',
        };
    }
}
