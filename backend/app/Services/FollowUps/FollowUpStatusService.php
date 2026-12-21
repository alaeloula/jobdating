<?php

namespace App\Services\FollowUps;

use App\Enums\AuditAction;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Models\PassageFollowUpChange;
use App\Models\Referentials\OpportunityType;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Changement du statut de suivi (T-44 ; plan v1.2, décisions 4, 5, 12, 15 ; § 2.3).
 *
 * Contrôle de concurrence : sous transaction, le PASSAGE est verrouillé (verrou commun même sans ligne de suivi,
 * le même que l'annulation), l'état courant relu, puis :
 * - la révision lue (0 sans ligne) doit égaler `expectedRevision` ;
 * - SANS ligne de suivi, le statut effectif (« En cours », ou « Abandonné » si le passage a été annulé) doit
 *   aussi égaler `expectedStatus` : une annulation survenue depuis l'affichage est refusée (409).
 * Un vrai non-changement (même statut, même type) n'écrit rien, avant toute validation du type. N'écrit jamais
 * l'évaluation de l'entreprise ; ne dépend jamais d'un recruteur.
 */
final class FollowUpStatusService
{
    public const CONFLICT = 'Le suivi a été modifié entre-temps. Rechargez-le avant de le modifier.';

    public function __construct(private readonly AuditLogger $audit) {}

    /**
     * @return bool `true` si un changement a été enregistré, `false` pour un non-changement
     */
    public function change(int $passageId, string $status, ?int $opportunityTypeId, int $expectedRevision, string $expectedStatus, User $actor): bool
    {
        return DB::transaction(function () use ($passageId, $status, $opportunityTypeId, $expectedRevision, $expectedStatus, $actor): bool {
            $passage = Passage::query()->lockForUpdate()->findOrFail($passageId);
            $followUp = PassageFollowUp::query()->whereKey($passageId)->lockForUpdate()->first();

            $revision = $followUp === null ? 0 : $followUp->revision;
            $current = $followUp !== null ? $followUp->status : ($passage->isCancelled() ? PassageFollowUp::ABANDONED : PassageFollowUp::IN_PROGRESS);
            if ($revision !== $expectedRevision || ($followUp === null && $current !== $expectedStatus)) {
                throw new HttpException(409, self::CONFLICT);
            }

            // Forme de la demande validée AVANT de reconnaître un non-changement (revue du code T-44, constat 6) :
            // la même demande est refusée quel que soit le statut enregistré.
            if ($status !== PassageFollowUp::SUCCESSFUL && $opportunityTypeId !== null) {
                throw ValidationException::withMessages(['opportunity_type_id' => 'Le type final ne s’applique qu’à un suivi « Concluant ».']);
            }
            if ($status === PassageFollowUp::SUCCESSFUL && $opportunityTypeId === null) {
                throw ValidationException::withMessages(['opportunity_type_id' => 'Choisissez le type final pour un suivi « Concluant ».']);
            }

            $currentType = $followUp?->opportunity_type_id;
            $newType = $status === PassageFollowUp::SUCCESSFUL ? $opportunityTypeId : null;
            if ($status === $current && $newType === $currentType) {
                return false; // non-changement : aucune écriture, aucun audit (décision 5)
            }

            // Type NOUVELLEMENT affecté : il doit exister et être actif ; un type conservé reste accepté.
            if ($newType !== null && $newType !== $currentType
                && ! OpportunityType::query()->whereKey($newType)->where('active', true)->exists()) {
                throw ValidationException::withMessages(['opportunity_type_id' => 'Type final inconnu ou désactivé.']);
            }

            $now = now();
            if ($followUp === null) {
                $followUp = new PassageFollowUp;
                $followUp->forceFill(['passage_id' => $passageId, 'revision' => 0]);
            }
            $followUp->forceFill([
                'status' => $status,
                'opportunity_type_id' => $newType,
                'revision' => $revision + 1,
                'updated_by' => $actor->id,
                'updated_at' => $now,
            ])->save();

            PassageFollowUpChange::query()->forceCreate([
                'passage_id' => $passageId,
                'from_status' => $current,
                'to_status' => $status,
                'opportunity_type_id' => $newType,
                'user_id' => $actor->id,
                'actor_label' => AuditLogger::userLabel($actor),
                'created_at' => $now,
            ]);

            $this->audit->record(AuditAction::FollowUpStatusChanged, $passage,
                old: ['status' => $current, 'opportunity_type_id' => $currentType],
                new: ['status' => $status, 'opportunity_type_id' => $newType],
                actor: $actor);

            return true;
        });
    }
}
