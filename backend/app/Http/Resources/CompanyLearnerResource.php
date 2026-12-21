<?php

namespace App\Http\Resources;

use App\Models\Learner;
use App\Models\Referentials\ReferentialModel;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Apprenant vu par une entreprise (ENT-02, PC-15 ; plan T-23 v1.1, § 2.4). LISTE BLANCHE : jamais la
 * CNIE, le téléphone, le statut, la version ou le chemin du CV, les compétences ni l'historique.
 *
 * @mixin Learner
 */
class CompanyLearnerResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var Learner $learner */
        $learner = $this->resource;
        $user = $learner->user;
        $class = $learner->schoolClass;

        return [
            'id' => $learner->id,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'email' => $user->email,
            'filiere' => self::ref($class->filiere),
            'campus' => self::ref($learner->campus),
            'school_class' => self::ref($class),
            'promotion' => self::ref($learner->promotion),
            'has_cv' => (bool) $learner->getAttribute('cv_exists'),
            // Rencontres non annulées de l'entreprise connectée (T-30), jamais celles d'une autre.
            'meetings' => (int) ($learner->getAttribute('meetings') ?? 0),
        ];
    }

    /** @return array{id: int, label: string} */
    private static function ref(ReferentialModel $model): array
    {
        return ['id' => (int) $model->getKey(), 'label' => $model->displayLabel()];
    }
}
