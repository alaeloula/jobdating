<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Tentative de démarrage (décision 8, plan T-30 v1.3) : associe l'identifiant envoyé par l'écran au
 * passage obtenu (créé, ou rendu par le filet des 10 s). Table technique, jamais exposée par l'API.
 *
 * @property int $id
 * @property int $user_id
 * @property string $attempt_id
 * @property int $passage_id
 * @property int $event_id
 * @property int $learner_id
 * @property Carbon $created_at
 */
class PassageAttempt extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'passage_id' => 'integer',
            'event_id' => 'integer',
            'learner_id' => 'integer',
        ];
    }
}
