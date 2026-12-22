<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Notification reçue par UN compte (NOTIF-01, RG-NOT-02).
 *
 * @property int $id
 * @property int $message_id
 * @property int $user_id
 * @property Carbon|null $read_at
 * @property Carbon $created_at
 * @property-read NotificationMessage $message
 */
class NotificationRecipient extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'notifications';

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['message_id' => 'integer', 'user_id' => 'integer', 'read_at' => 'datetime'];
    }

    /** @return BelongsTo<NotificationMessage, $this> */
    public function message(): BelongsTo
    {
        return $this->belongsTo(NotificationMessage::class, 'message_id');
    }
}
