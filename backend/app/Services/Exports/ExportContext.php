<?php

namespace App\Services\Exports;

use App\Models\User;
use Carbon\CarbonImmutable;

/** Auteur et instant de génération d'un export (mentions RG-EXP-02). */
final class ExportContext
{
    public function __construct(
        public readonly User $author,
        public readonly CarbonImmutable $generatedAt,
    ) {}

    public function authorLabel(): string
    {
        $name = trim($this->author->first_name.' '.$this->author->last_name);

        return $name !== '' ? $name : (string) ($this->author->username ?? $this->author->email ?? 'Compte n° '.$this->author->id);
    }

    /** « 08/12/2026 à 14:05 (heure du Maroc) ». */
    public function generatedLabel(): string
    {
        $at = $this->generatedAt->setTimezone('Africa/Casablanca');

        return $at->format('d/m/Y').' à '.$at->format('H:i').' (heure du Maroc)';
    }
}
