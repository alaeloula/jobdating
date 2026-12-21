<?php

namespace App\Http\Resources;

use App\Models\CvDocument;
use App\Models\Learner;
use App\Models\Referentials\Competence;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Fiche d'un apprenant vue par une entreprise (ENT-03, plan T-24 v1.1, § 2.4). Compose les champs de la
 * liste (sauf `has_cv`) et ajoute les compétences ACTIVES (DECISIONS du 30/11) et l'état du CV. Jamais
 * la CNIE, le téléphone, le statut, le chemin, l'empreinte, l'auteur du CV, l'historique ni une évaluation.
 *
 * @mixin Learner
 */
class CompanyLearnerSheetResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var Learner $learner */
        $learner = $this->resource;
        $base = (new CompanyLearnerResource($learner))->toArray($request);
        unset($base['has_cv']);
        /** @var CvDocument|null $cv */
        $cv = $learner->cv;

        return $base + [
            'competences' => $learner->competences
                ->filter(fn (Competence $c) => $c->active)
                ->sortBy([['label', 'asc'], ['id', 'asc']])
                ->map(fn (Competence $c) => ['id' => $c->id, 'label' => $c->label])
                ->values()->all(),
            'cv' => $cv === null ? null : [
                'version' => $cv->version,
                'added_at' => $cv->added_at->toIso8601String(),
                'source' => $cv->source,
            ],
        ];
    }
}
