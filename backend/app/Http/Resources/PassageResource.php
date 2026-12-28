<?php

namespace App\Http\Resources;

use App\Models\Passage;
use App\Services\Passages\CompanyMeetings;
use App\Services\Passages\PassageService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Passage vu par SON entreprise (plan T-30 v1.3, § 2.4). LISTE BLANCHE : ni auteur, ni identifiant de
 * tentative, ni évaluation. L'apprenant reprend la projection de la fiche T-24 (mêmes exclusions).
 *
 * @mixin Passage
 */
class PassageResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var Passage $passage */
        $passage = $this->resource;
        $passage->loadMissing([
            'event', 'evaluation', 'learner.user', 'learner.campus', 'learner.promotion', 'learner.schoolClass.filiere', 'learner.cv',
            'learner.competences' => fn ($q) => $q->where('competences.active', true),
        ]);

        return [
            'id' => $passage->id,
            'status' => $passage->status,
            'started_at' => $passage->started_at->toIso8601String(),
            'start_time_known' => $passage->start_time_known,
            'admin_mention' => $passage->adminMention(),
            'ended_at' => $passage->ended_at?->toIso8601String(),
            'number' => CompanyMeetings::number($passage),
            'can_write' => PassageService::isOpen($passage->event),
            'learner' => (new CompanyLearnerSheetResource($passage->learner))->toArray($request),
            // Évaluation de CETTE entreprise (T-31), liste blanche ; null si rien n'a encore été saisi.
            'evaluation' => $passage->evaluation === null ? null : (new EvaluationResource($passage->evaluation))->resolve($request),
        ];
    }
}
