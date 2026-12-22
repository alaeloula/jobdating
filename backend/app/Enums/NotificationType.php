<?php

namespace App\Enums;

/** Types de notification (NOTIF-01). */
enum NotificationType: string
{
    case Annonce = 'annonce';
    case Rappel = 'rappel';
    case Alerte = 'alerte';
}
