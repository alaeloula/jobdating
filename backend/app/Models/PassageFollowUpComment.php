<?php

namespace App\Models;

use App\Contracts\HasAuditLabel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Commentaire de l'équipe CME sur un passage (T-44 ; DECISIONS 20/11 ; V3, « Évolution 3 »). 2 000 caractères
 * au plus ; corrigé ou supprimé (définitivement) par son auteur ou un administrateur. Jamais visible par
 * l'entreprise ni par l'apprenant ; son texte n'entre jamais dans le journal d'audit.
 *
 * @property int $id
 * @property int $passage_id
 * @property int|null $user_id
 * @property string $author_label
 * @property string $body
 * @property Carbon|null $edited_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
class PassageFollowUpComment extends Model implements HasAuditLabel
{
    public const MAX_LENGTH = 2000;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['edited_at' => 'datetime', 'created_at' => 'datetime', 'updated_at' => 'datetime'];
    }

    /** Libellé d'audit : le numéro seulement, jamais le texte. */
    public function auditLabel(): string
    {
        return 'Commentaire de suivi n° '.$this->id.' (passage n° '.$this->passage_id.')';
    }
}
