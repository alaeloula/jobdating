<?php

namespace App\Http\Resources;

use App\Models\Evaluation;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\ReferentialModel;

/**
 * Ligne de « Mes passages » (plan T-33 v1.2, § 2.2). LISTE BLANCHE : ni CV, ni e-mail, ni commentaire,
 * ni niveaux, ni étiquettes, ni recruteur. Données chargées d'avance (aucune requête ici).
 */
final class MyPassageRowResource
{
    /** @return array<string, mixed> */
    public static function passage(Passage $passage, int $number): array
    {
        $evaluation = $passage->evaluation;
        $outcome = $evaluation?->outcome;

        return [
            'id' => $passage->id,
            'status' => $passage->status,
            'started_at' => $passage->started_at->toIso8601String(),
            'start_time_known' => $passage->start_time_known,
            'admin_mention' => $passage->adminMention(),
            'ended_at' => $passage->ended_at?->toIso8601String(),
            'number' => $number,
            'learner' => self::learner($passage->learner),
            'outcome' => $outcome === null ? null : ['value' => $outcome, 'label' => Evaluation::OUTCOMES[$outcome] ?? $outcome],
            // Contrat DÉFINITIF de la liste (plan T-65 § 2.5) : 0 ou 1 libellé, « Autre : texte » compris.
            'opportunities' => (($label = $evaluation?->opportunityLabel()) === null ? [] : [$label]),
        ];
    }

    /** @return array<string, mixed> */
    public static function learnerRow(Passage $last, int $lastNumber, int $meetings): array
    {
        return [
            'learner' => self::learner($last->learner),
            'meetings' => $meetings,
            'last' => ['id' => $last->id, 'started_at' => $last->started_at->toIso8601String(),
                'start_time_known' => $last->start_time_known, 'status' => $last->status, 'number' => $lastNumber],
        ];
    }

    /** @return array{id: int, first_name: string, last_name: string, filiere: array{id: int, label: string}, campus: array{id: int, label: string}} */
    private static function learner(Learner $learner): array
    {
        return [
            'id' => $learner->id,
            'first_name' => $learner->user->first_name,
            'last_name' => $learner->user->last_name,
            'filiere' => self::ref($learner->schoolClass->filiere),
            'campus' => self::ref($learner->campus),
        ];
    }

    /** @return array{id: int, label: string} */
    private static function ref(ReferentialModel $model): array
    {
        return ['id' => (int) $model->getKey(), 'label' => $model->displayLabel()];
    }
}
