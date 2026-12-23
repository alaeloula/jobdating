<?php

namespace App\Enums;

/** Page ouverte par le bouton d'une notification (T-42) : liste fermée, choisie par le serveur. */
enum NotificationLink: string
{
    case Alerts = 'alerts';
    case FollowUps = 'follow_ups';
}
