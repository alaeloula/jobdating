<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Jalon de rappel J+7, J+30 ou J+90 atteint pour un événement (T-44 ; plan v1.2, décisions 7 et 17).
 * `reached_on` : date THÉORIQUE du jalon ; `created_at` : mémorisation réelle ; `open_count` : suivis « En cours »
 * au moment de la mémorisation. `notified_at` et `notification_outcome` (`sent`, `skipped`) : écrits par
 * `FollowUpReminderNotifier` (T-42), qui ne notifie que le jalon le plus récent, et jamais une ligne à 0.
 *
 * @property int $id
 * @property int $event_id
 * @property int $milestone
 * @property Carbon $reached_on
 * @property int $open_count
 * @property Carbon|null $notified_at
 * @property string|null $notification_outcome
 * @property Carbon $created_at
 */
class FollowUpReminder extends Model
{
    public const MILESTONES = [7, 30, 90];

    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['milestone' => 'integer', 'reached_on' => 'date', 'open_count' => 'integer', 'notified_at' => 'datetime', 'created_at' => 'datetime'];
    }
}
