<?php

namespace App\Models;

use App\Models\Referentials\OpportunityType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Historique des changements de statut de suivi (T-44 ; plan v1.2, décision 4). Jamais modifié.
 *
 * @property int $id
 * @property int $passage_id
 * @property string $from_status
 * @property string $to_status
 * @property int|null $opportunity_type_id
 * @property int|null $user_id
 * @property string $actor_label
 * @property Carbon $created_at
 * @property-read OpportunityType|null $opportunityType
 */
class PassageFollowUpChange extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** @return BelongsTo<OpportunityType, $this> */
    public function opportunityType(): BelongsTo
    {
        return $this->belongsTo(OpportunityType::class);
    }
}
