<?php

namespace App\Enums;

/** Cibles d'une notification (NOTIF-01, RG-NOT-03 ; « apprenants inscrits » : DECISIONS 16/12). */
enum NotificationTarget: string
{
    case Role = 'role';
    case All = 'all';
    case EventParticipants = 'event_participants';
    case EventLearners = 'event_learners';

    public function needsEvent(): bool
    {
        return $this === self::EventParticipants || $this === self::EventLearners;
    }

    public function label(): string
    {
        return match ($this) {
            self::Role => 'Un rôle',
            self::All => 'Tous les utilisateurs',
            self::EventParticipants => 'Participants de l’événement',
            self::EventLearners => 'Apprenants inscrits à l’événement',
        };
    }
}
