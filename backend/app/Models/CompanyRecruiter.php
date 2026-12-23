<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Recruteur d'une entreprise (évolution 1 V2) : créé par l'entreprise depuis l'évaluation (T-31),
 * consulté par l'administrateur, la CME et la Direction. Jamais visible par un apprenant.
 *
 * @property int $id
 * @property int $company_id
 * @property string|null $name
 * @property string|null $email
 * @property string|null $phone
 * @property string|null $job_title
 */
class CompanyRecruiter extends Model
{
    protected $guarded = ['id', 'company_id'];

    /** Nom affiché (T-67) : tout est facultatif, mais au moins une information existe toujours. */
    public function displayName(): string
    {
        return $this->name ?? $this->email ?? $this->phone ?? $this->job_title ?? 'Recruteur';
    }

    /** @return BelongsTo<Company, $this> */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }
}
