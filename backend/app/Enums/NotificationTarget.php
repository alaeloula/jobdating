<?php

namespace App\Enums;

/** Cibles d'une notification (NOTIF-01, RG-NOT-03 ; « apprenants inscrits » : DECISIONS 16/12). */
enum NotificationTarget: string
{
    case Role = 'role';
    case All = 'all';
    case EventParticipants = 'event_participants';
    case EventLearners = 'event_learners';
    /** Administrateurs et CME (alertes automatiques, T-42) : jamais choisi dans la fenêtre d'envoi. */
    case Staff = 'staff';
    /** Apprenants d'une liste d'alerte, sans aucun ou avec peu de passages (T-42). */
    case AlertLearners = 'alert_learners';

    public function needsEvent(): bool
    {
        return in_array($this, [self::EventParticipants, self::EventLearners, self::AlertLearners], true);
    }

    public function label(): string
    {
        return match ($this) {
            self::Role => 'Un rôle',
            self::All => 'Tous les utilisateurs',
            self::EventParticipants => 'Participants de l’événement',
            self::EventLearners => 'Apprenants inscrits à l’événement',
            self::Staff => 'Administrateur et équipe CME',
            self::AlertLearners => 'Apprenants d’une liste d’alerte',
        };
    }
}
