<?php

namespace App\Models;

use App\Contracts\HasAuditLabel;
use App\Enums\NotificationLink;
use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Un envoi de notification (NOTIF-01, T-41). `sender_label` : seul nom montré aux destinataires, figé à
 * l'envoi. Ni le titre ni le message n'entrent dans le journal d'audit.
 *
 * @property int $id
 * @property int|null $sender_id
 * @property Role|null $sender_role vide pour un envoi automatique (T-42)
 * @property string $sender_label
 * @property string $attempt_id
 * @property NotificationType $type
 * @property string $title
 * @property string $body
 * @property NotificationTarget $target
 * @property Role|null $target_role
 * @property string|null $target_filter liste d'alerte visée (`AlertAudience::key`)
 * @property int|null $event_id événement visé à l'envoi (peut avoir été supprimé depuis)
 * @property NotificationLink|null $link page ouverte par le bouton du message
 * @property int $recipients_count
 * @property Carbon $created_at
 */
class NotificationMessage extends Model implements HasAuditLabel
{
    public const TITLE_MAX = 120;

    public const BODY_MAX = 1000;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'sender_id' => 'integer',
            'sender_role' => Role::class,
            'type' => NotificationType::class,
            'target' => NotificationTarget::class,
            'target_role' => Role::class,
            'event_id' => 'integer',
            'link' => NotificationLink::class,
            'recipients_count' => 'integer',
        ];
    }

    public function auditLabel(): string
    {
        return 'Notification n° '.$this->id;
    }
}
