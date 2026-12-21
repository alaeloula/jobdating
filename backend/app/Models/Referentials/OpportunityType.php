<?php

namespace App\Models\Referentials;

/**
 * Type d'opportunité (ENT-05, rubrique 2 ; type final du suivi V2).
 *
 * @property string $label
 * @property int $position
 * @property string|null $seed_key
 */
class OpportunityType extends ReferentialModel
{
    public const SUBJECT_NAME = "Type d'opportunité";

    protected $table = 'opportunity_types';

    /** Clé fixe de la valeur « Autre », qui ouvre un texte libre (T-65) ; le libellé reste modifiable. */
    public const OTHER_KEY = 'opportunity.autre';

    public function isOther(): bool
    {
        return $this->seed_key === self::OTHER_KEY;
    }

    public function displayLabel(): string
    {
        return $this->label;
    }

    protected function casts(): array
    {
        return ['active' => 'boolean', 'position' => 'integer'];
    }
}
