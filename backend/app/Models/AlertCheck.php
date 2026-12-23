<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Vérification des apprenants sous le seuil (NOTIF-02, T-42), automatique (`slot_at`) ou par le bouton (`null`).
 * `slot_at` et `created_at` : même fuseau que les autres dates de la base.
 *
 * @property int $id
 * @property int $event_id
 * @property Carbon|null $slot_at
 * @property string $outcome
 * @property int $learners_count
 * @property int|null $message_id
 * @property Carbon $created_at
 */
class AlertCheck extends Model
{
    /** Message envoyé. */
    public const SENT = 'sent';

    /** Aucun apprenant sous le seuil : rien à envoyer. */
    public const NOBODY = 'nobody';

    /** Aucun passage commencé dans l'événement : l'alerte n'apprendrait rien. */
    public const NOT_STARTED = 'not_started';

    /** Aucun compte administrateur ou CME actif. */
    public const NO_RECIPIENT = 'no_recipient';

    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['event_id' => 'integer', 'slot_at' => 'datetime', 'learners_count' => 'integer', 'message_id' => 'integer', 'created_at' => 'datetime'];
    }
}
