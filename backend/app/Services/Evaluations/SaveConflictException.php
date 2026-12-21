<?php

namespace App\Services\Evaluations;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Identifiant de sauvegarde déjà utilisé pour un autre passage ou un autre contenu (décision 10) :
 * 422 avec le code `save_id_conflict` (contrat du plan T-31, § 2.2) et l'erreur de champ `save_id`.
 */
class SaveConflictException extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('Cette sauvegarde ne correspond pas à ce passage : rechargez l’écran.');
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'code' => 'save_id_conflict',
            'errors' => ['save_id' => [$this->getMessage()]],
        ], 422);
    }
}
