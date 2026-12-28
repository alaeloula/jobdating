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

    /** Régularisation avant le jour J (T-43, DECISIONS 28/12). */
    public static function notStarted(): self
    {
        return new self('event_not_started', 'Cet événement n’a pas encore eu lieu : un passage s’ajoute ou se corrige à partir du jour de l’événement.');
    }

    /** L'administration a changé l'apprenant pendant que l'écran était ouvert (T-43). */
    public static function learnerChanged(): self
    {
        return new self('passage_learner_changed', 'L’administration a corrigé l’apprenant de ce passage : rechargez la page.');
    }
}
