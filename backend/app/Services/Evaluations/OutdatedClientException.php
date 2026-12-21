<?php

namespace App\Services\Evaluations;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Sauvegarde envoyée à l'ANCIEN format (`opportunity_ids`, avant T-65) par une page ouverte avant la mise à
 * jour (plan T-65 § 2.5) : 422 avec le code `client_outdated`, distinct de `save_id_conflict`, levé avant
 * toute lecture du registre ou écriture. Rien n'est enregistré.
 */
class OutdatedClientException extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('La page n’est plus à jour : rechargez-la.');
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'code' => 'client_outdated',
            'errors' => ['opportunity_ids' => [$this->getMessage()]],
        ], 422);
    }
}
