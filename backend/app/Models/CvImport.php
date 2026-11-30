<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Import de groupe des CV depuis la plateforme CME (T-22, plan v1.2, § 2.5). Sélection figée en
 * identifiants ; un paquet de 100 par tâche ; réservation exclusive du paquet ; pas de reprise.
 *
 * @property int $id
 * @property string $request_key
 * @property string $request_hash
 * @property int|null $user_id
 * @property string|null $user_name
 * @property string $status
 * @property string|null $error
 * @property list<int> $learner_ids
 * @property int $total
 * @property int $batch
 * @property string $batch_state
 * @property string|null $reservation
 * @property Carbon|null $progress_at
 * @property Carbon $created_at
 * @property Carbon|null $started_at
 * @property Carbon|null $finished_at
 */
class CvImport extends Model
{
    public const PENDING = 'en_attente';

    public const PROCESSING = 'en_cours';

    public const DONE = 'termine';

    public const FAILED = 'echec';

    public const BATCH_AVAILABLE = 'disponible';

    public const BATCH_RESERVED = 'reserve';

    public const BATCH_SIZE = 100;

    public const MAX_LEARNERS = 2000;

    public const UPDATED_AT = null;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'learner_ids' => 'array',
            'total' => 'integer',
            'batch' => 'integer',
            'user_id' => 'integer',
            'progress_at' => 'datetime',
            'created_at' => 'datetime',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    /** @return HasMany<CvImportResult, $this> */
    public function results(): HasMany
    {
        return $this->hasMany(CvImportResult::class);
    }

    public function isActive(): bool
    {
        return in_array($this->status, [self::PENDING, self::PROCESSING], true);
    }
}
