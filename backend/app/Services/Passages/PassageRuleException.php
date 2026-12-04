<?php

namespace App\Services\Passages;

use App\Services\Events\EventRuleException;

/** Démarrage, fin ou annulation refusés par une règle des passages : 409 avec un code stable. */
class PassageRuleException extends EventRuleException
{
    /** Hors jour J, ou événement qui n'accepte plus d'écriture (RG-PAS-12, décision 2). */
    public static function closed(): self
    {
        return new self('passage_closed', 'Les entretiens de cet événement sont fermés : seul le jour de l’événement permet de les enregistrer.');
    }

    public static function cancelled(): self
    {
        return new self('passage_cancelled', 'Ce passage a été annulé.');
    }
}
