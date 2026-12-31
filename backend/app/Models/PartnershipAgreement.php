<?php

namespace App\Models;

use App\Contracts\HasAuditLabel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Convention de partenariat signée par une entreprise pour un événement (T-66 ; DECISIONS 21/12 et 30/12).
 * Jamais visible par l'entreprise ni par l'apprenant. `remark`, `revision`, `updated_by*` et `corrected_at` :
 * anciennes saisies (avant T-69), gardées en base, ni lues ni écrites.
 *
 * @property int $id
 * @property int $event_id
 * @property int $company_id
 * @property Carbon $signed_on
 * @property string|null $remark
 * @property int $revision
 * @property int|null $created_by
 * @property string $created_by_label
 * @property int|null $updated_by
 * @property string|null $updated_by_label
 * @property Carbon|null $corrected_at
 * @property Carbon $created_at
 * @property-read Company $company
 */
class PartnershipAgreement extends Model implements HasAuditLabel
{
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['event_id' => 'integer', 'company_id' => 'integer', 'signed_on' => 'date', 'revision' => 'integer', 'corrected_at' => 'datetime'];
    }

    /** @return BelongsTo<Company, $this> */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function auditLabel(): string
    {
        return 'Convention de '.$this->company->name;
    }
}
