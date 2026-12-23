<?php

namespace App\Models;

use App\Contracts\HasAuditLabel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Réglages des alertes (NOTIF-02, STAT-06 ; T-42) : UNE ligne, créée par la migration.
 *
 * @property int $id
 * @property bool $enabled
 * @property int $every_hours
 * @property int $start_hour
 * @property int $end_hour
 * @property int $notify_below
 * @property int $few_passages_below
 * @property int $low_level_tenths
 * @property int $rejected_rate
 * @property int $to_evaluate_from
 * @property int $company_passages_below
 * @property Carbon|null $schedule_changed_at
 */
class AlertSettings extends Model implements HasAuditLabel
{
    /** Une moyenne ou un taux ne compte qu'à partir de ces nombres : jamais d'alerte sur un seul avis. */
    public const MIN_LEVELED = 2;

    public const MIN_DECISIONS = 3;

    public const SCHEDULE = ['enabled', 'every_hours', 'start_hour', 'end_hour'];

    /** Champs réglables, avec leur nom dans le journal d'audit. */
    public const FIELDS = [
        'enabled' => 'envois_automatiques',
        'every_hours' => 'frequence_heures',
        'start_hour' => 'premiere_heure',
        'end_hour' => 'derniere_heure',
        'notify_below' => 'seuil_notification',
        'few_passages_below' => 'seuil_peu_de_passages',
        'low_level_tenths' => 'seuil_niveau_moyen_en_dixiemes',
        'rejected_rate' => 'seuil_non_adequat_pourcent',
        'to_evaluate_from' => 'seuil_a_evaluer',
        'company_passages_below' => 'seuil_entreprise_peu_active',
    ];

    protected $table = 'alert_settings';

    public $incrementing = false;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['enabled' => 'boolean', 'schedule_changed_at' => 'datetime'] + array_fill_keys(array_keys(self::FIELDS), 'integer');
    }

    public static function current(bool $lock = false): self
    {
        return self::query()->when($lock, fn ($q) => $q->lockForUpdate())->findOrFail(1);
    }

    /** @return array<string, bool|int> */
    public function values(): array
    {
        $values = [];
        foreach (array_keys(self::FIELDS) as $field) {
            $values[$field] = $this->getAttribute($field);
        }

        return $values;
    }

    public function auditLabel(): string
    {
        return 'Réglages des alertes';
    }
}
