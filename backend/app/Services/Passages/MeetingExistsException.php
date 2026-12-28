<?php

namespace App\Services\Passages;

use Illuminate\Http\JsonResponse;

/**
 * Rencontre déjà enregistrée entre cette entreprise et cet apprenant (T-43, DECISIONS 28/12) : 409 avec le
 * nombre de passages. L'écran le montre et le renvoie pour confirmer ; s'il a changé, la question est reposée.
 */
final class MeetingExistsException extends PassageRuleException
{
    public function __construct(public readonly int $meetings)
    {
        parent::__construct('meeting_exists', $meetings === 1
            ? 'Cet apprenant a déjà 1 passage avec cette entreprise dans cet événement.'
            : "Cet apprenant a déjà {$meetings} passages avec cette entreprise dans cet événement.");
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage(), 'code' => $this->errorCode, 'meetings' => $this->meetings], 409);
    }
}
