<?php

namespace App\Contracts;

use App\Models\Referentials\EvaluationTag;

/**
 * Point d'extension (T-02) : l'étiquette est-elle utilisée par au moins une évaluation ?
 *
 * Implémentation : `EvaluationTagUsage` (T-31), passages annulés compris.
 *
 * Protocole de concurrence : l'appelant (changement de type) détient un verrou FOR UPDATE sur la ligne de
 * l'étiquette. L'association à une évaluation (T-31) prend un verrou PARTAGÉ sur cette ligne, compatible
 * avec ce verrou exclusif : l'un attend l'autre. Plusieurs lignes se verrouillent par identifiant croissant.
 */
interface TagUsage
{
    public function isUsed(EvaluationTag $tag): bool;
}
