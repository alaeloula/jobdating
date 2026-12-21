<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Résultat UNIQUE d'un apprenant dans un import de groupe (T-22) : `importe`, `inchange` ou `echec`
 * avec motif interne. Les compteurs du rapport sont calculés à partir de cette table.
 *
 * @property int $id
 * @property int $cv_import_id
 * @property int $learner_id
 * @property string $outcome
 * @property string|null $reason
 * @property Carbon $created_at
 */
class CvImportResult extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['cv_import_id' => 'integer', 'learner_id' => 'integer', 'created_at' => 'datetime'];
    }

    /** @return BelongsTo<Learner, $this> */
    public function learner(): BelongsTo
    {
        return $this->belongsTo(Learner::class);
    }
}
