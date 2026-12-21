<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Sauvegarde acceptée de la grille (décision 10, plan T-31 v1.2) : identifiant envoyé par l'écran, lié
 * à son passage et à l'empreinte de son contenu, pour reconnaître un renvoi. Table technique, jamais exposée.
 *
 * @property int $id
 * @property int $passage_id
 * @property int $user_id
 * @property string $save_id
 * @property string $payload_hash
 * @property Carbon $created_at
 */
class EvaluationSave extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['passage_id' => 'integer', 'user_id' => 'integer'];
    }
}
