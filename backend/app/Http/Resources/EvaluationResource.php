<?php

namespace App\Http\Resources;

use App\Enums\EvaluationTagType;
use App\Models\Evaluation;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\OpportunityType;
use App\Services\Evaluations\RecruiterView;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Évaluation vue par SON entreprise (plan T-31 v1.2, § 2.5). LISTE BLANCHE : ni auteur, ni identifiant de
 * sauvegarde. Chaque élément choisi porte son libellé et son état actif (une valeur désactivée déjà
 * choisie reste affichée, décision 4). Jamais servie à un apprenant (RG-EVA-04).
 *
 * @mixin Evaluation
 */
class EvaluationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var Evaluation $e */
        $e = $this->resource;
        $e->loadMissing(['opportunity', 'tags', 'recruiter']);
        $item = fn (OpportunityType|EvaluationTag $m) => ['id' => $m->id, 'label' => $m->label, 'active' => $m->active];
        $tags = fn (EvaluationTagType $type) => $e->tags->filter(fn (EvaluationTag $t) => $t->type === $type)
            ->sortBy([['position', 'asc'], ['id', 'asc']])->map($item)->values()->all();

        return [
            'outcome' => $e->outcome,
            'level_technical' => $e->level_technical,
            'level_communication' => $e->level_communication,
            'level_motivation' => $e->level_motivation,
            'level_fit' => $e->level_fit,
            'comment' => $e->comment,
            // Choix unique (T-65) ; `is_other` décide de l'affichage du texte, le libellé reste administrable.
            'opportunity' => $e->opportunity === null ? null : $item($e->opportunity) + ['is_other' => $e->opportunity->isOther()],
            'opportunity_other' => $e->opportunity_other,
            // COMPATIBILITÉ d'une grille ouverte avant T-65 (plan § 2.5) : 0 ou 1 élément ; retiré par T-49.
            'opportunities' => $e->opportunity === null ? [] : [$item($e->opportunity)],
            'strengths' => $tags(EvaluationTagType::Strength),
            'improvements' => $tags(EvaluationTagType::Improvement),
            'followup_requested' => $e->followup_requested,
            'recruiter' => $e->recruiter === null ? null : RecruiterView::of($e->recruiter),
            'updated_at' => $e->updated_at->toIso8601String(),
        ];
    }
}
