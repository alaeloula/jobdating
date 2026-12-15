<?php

namespace App\Models;

use App\Models\Referentials\OpportunityType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Statut de suivi d'un passage par l'équipe CME (T-44 ; DECISIONS 16/11). Créé au PREMIER changement : sans
 * ligne, le statut effectif est « En cours », ou « Abandonné » pour un passage annulé (plan v1.2, décision 4).
 * Ne modifie jamais l'évaluation de l'entreprise.
 *
 * @property int $passage_id
 * @property string $status
 * @property int|null $opportunity_type_id
 * @property int $revision
 * @property int|null $updated_by
 * @property Carbon $updated_at
 * @property-read OpportunityType|null $opportunityType
 */
class PassageFollowUp extends Model
{
    public const IN_PROGRESS = 'en_cours';

    public const SUCCESSFUL = 'concluant';

    public const ABANDONED = 'abandonne';

    public const STATUSES = [
        self::IN_PROGRESS => 'En cours',
        self::SUCCESSFUL => 'Concluant',
        self::ABANDONED => 'Abandonné',
    ];

    public const CREATED_AT = null;

    protected $primaryKey = 'passage_id';

    public $incrementing = false;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['revision' => 'integer', 'updated_at' => 'datetime'];
    }

    /** @return BelongsTo<OpportunityType, $this> */
    public function opportunityType(): BelongsTo
    {
        return $this->belongsTo(OpportunityType::class);
    }
}
