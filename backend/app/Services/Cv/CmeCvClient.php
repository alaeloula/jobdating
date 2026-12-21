<?php

namespace App\Services\Cv;

/**
 * Client de l'API des CV de la plateforme CME (ARCHITECTURE 8 ; plan T-22 v1.2, § 2.1). Toute erreur
 * est une `CmeUnavailable` créée par JobDating.
 */
interface CmeCvClient
{
    /** Octets du PDF d'un apprenant, ou null s'il n'est pas trouvé (404). */
    public function fetchOne(string $cnie, string $email): ?string;

    /**
     * Lot de 100 apprenants au plus : chemin d'un fichier zip privé (à supprimer par l'appelant), ou
     * null si personne ne correspond (404 du contrat : tous absents).
     *
     * @param  list<array{cnie: string, email: string}>  $students
     */
    public function fetchMany(array $students, string $directory): ?string;
}
