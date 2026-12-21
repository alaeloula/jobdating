<?php

namespace App\Services\Cv;

use App\Models\Learner;

/**
 * Garde d'un import de groupe (plan T-22 v1.2, § 2.5, points 4 et 5 ; contre-revue, N1 et N2).
 *
 * `claim()` est appelée DANS la transaction qui écrit le résultat d'un apprenant (adoption du CV ou
 * simple échec) : elle verrouille la ligne de l'import, vérifie qu'il est toujours `en_cours` avec la
 * même réservation et le même paquet, puis enregistre le résultat unique. Si elle lève
 * `CvImportStopped`, toute la transaction est annulée (aucun CV, historique ni compteur modifié).
 */
interface CvImportGuard
{
    public function importId(): int;

    /** @param 'importe'|'inchange'|'echec' $outcome */
    public function claim(Learner $learner, string $outcome, ?string $reason = null): void;
}
