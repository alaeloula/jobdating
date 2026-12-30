<?php

namespace App\Models;

use App\Contracts\HasAuditLabel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;

/**
 * Passage : UNE occurrence de rencontre entre une entreprise et un apprenant dans un événement
 * (ENT-04, RG-PAS-01 à 12). Créé au démarrage, avec ou sans évaluation. Les heures et le statut ne
 * s'écrivent que par `PassageService` (plan T-30 v1.3) et `PassageCorrectionService` (administrateur, T-43).
 *
 * @property int $id
 * @property int $event_id
 * @property int $company_id
 * @property int $learner_id
 * @property Carbon $started_at
 * @property Carbon|null $ended_at
 * @property string $status
 * @property int $created_by
 * @property Carbon|null $cancelled_at
 * @property int|null $cancelled_by
 * @property bool $start_time_known
 * @property bool $created_by_admin
 * @property bool $cancelled_by_admin
 * @property Carbon|null $admin_updated_at
 * @property Carbon|null $learner_changed_at
 * @property-read Event $event
 * @property-read Company $company
 * @property-read Learner $learner
 * @property-read Evaluation|null $evaluation
 */
class Passage extends Model implements HasAuditLabel
{
    public const TO_EVALUATE = 'a_evaluer';

    public const EVALUATED = 'evalue';

    public const CANCELLED = 'annule';

    /** Aucun champ assignable en masse : tout passe par `forceFill` dans le service. */
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'event_id' => 'integer',
            'company_id' => 'integer',
            'learner_id' => 'integer',
            'created_by' => 'integer',
            'cancelled_by' => 'integer',
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'start_time_known' => 'boolean',
            'created_by_admin' => 'boolean',
            'cancelled_by_admin' => 'boolean',
            'admin_updated_at' => 'datetime',
            'learner_changed_at' => 'datetime',
        ];
    }

    /**
     * Intervention de l'administration (RG-ADP-03) : « created », « updated » ou null. Montrée à l'entreprise et à
     * l'équipe, JAMAIS à l'apprenant. Un passage créé puis corrigé reste « created ».
     */
    public function adminMention(): ?string
    {
        return $this->created_by_admin ? 'created' : ($this->admin_updated_at !== null ? 'updated' : null);
    }

    public function isCancelled(): bool
    {
        return $this->status === self::CANCELLED;
    }

    /**
     * Passages qui COMPTENT comme rencontres (statistiques, « Rencontré × n ») : non annulés.
     * À distinguer de `EventUsage`, qui compte toutes les lignes pour protéger l'historique (décision 9).
     *
     * @param  Builder<Passage>  $query
     * @return Builder<Passage>
     */
    public function scopeCounted(Builder $query): Builder
    {
        return $query->where('passages.status', '!=', self::CANCELLED);
    }

    /** @return BelongsTo<Event, $this> */
    public function event(): BelongsTo
    {
        return $this->belongsTo(Event::class);
    }

    /** @return BelongsTo<Company, $this> */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /** @return HasOne<Evaluation, $this> */
    public function evaluation(): HasOne
    {
        return $this->hasOne(Evaluation::class);
    }

    /** @return BelongsTo<Learner, $this> */
    public function learner(): BelongsTo
    {
        return $this->belongsTo(Learner::class);
    }

    public function auditLabel(): string
    {
        $learner = $this->learner->user;

        return 'Passage : '.$this->company->name.' · '.trim($learner->first_name.' '.$learner->last_name);
    }
}
