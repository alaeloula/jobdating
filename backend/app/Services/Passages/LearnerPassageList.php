<?php

namespace App\Services\Passages;

use App\Models\Learner;
use App\Models\Passage;

/**
 * « Mes passages » de l'apprenant (APP-02, PC-04, PC-12 ; plan T-40b v1.2, § 2.1).
 *
 * - Passages de CET apprenant seulement, non annulés (`Passage::counted()`), tous événements.
 * - AUCUNE lecture de l'évaluation, du statut au-delà de l'exclusion des annulés, ni de l'heure de fin : la
 *   sauvegarde ou la finalisation d'une évaluation ne change rien à cette liste (sélection, ordre, rang, heure).
 * - Tri : événement le plus récent (date puis identifiant décroissants), puis heure de début et identifiant
 *   décroissants. Rang (« 2e passage ») : rencontres du couple apprenant / entreprise, tous événements, par
 *   heure de début puis identifiant croissants.
 * - Nom de l'entreprise : sa fiche conservée, même si son compte est désactivé depuis (historique).
 */
class LearnerPassageList
{
    /**
     * @return list<array{event: array{id: int, name: string, date: string}, passages: list<array{id: int, started_at: string, start_time_known: bool, rank: int, company: array{id: int, name: string, has_logo: bool}}>}>
     */
    public function forLearner(?Learner $learner): array
    {
        if ($learner === null) {
            return [];
        }

        // Colonnes strictement nécessaires : jamais `status` (au-delà du filtre), `ended_at` ni l'évaluation.
        $passages = Passage::query()->counted()
            ->where('passages.learner_id', $learner->id)
            ->with(['event:id,name,school_year,date', 'company:id,name,logo_path'])
            ->get(['passages.id', 'passages.event_id', 'passages.company_id', 'passages.started_at', 'passages.start_time_known']);

        // Rang par entreprise, tous événements : heure de début puis identifiant croissants.
        $rank = [];
        $perCompany = [];
        foreach ($passages->sortBy([['started_at', 'asc'], ['id', 'asc']]) as $passage) {
            $perCompany[$passage->company_id] = ($perCompany[$passage->company_id] ?? 0) + 1;
            $rank[$passage->id] = $perCompany[$passage->company_id];
        }

        $sorted = $passages->sortBy([
            fn (Passage $a, Passage $b) => $b->event->date->toDateString() <=> $a->event->date->toDateString(),
            fn (Passage $a, Passage $b) => $b->event_id <=> $a->event_id,
            fn (Passage $a, Passage $b) => $b->started_at <=> $a->started_at,
            fn (Passage $a, Passage $b) => $b->id <=> $a->id,
        ]);

        $groups = [];
        foreach ($sorted as $passage) {
            $eventId = $passage->event_id;
            $groups[$eventId] ??= [
                'event' => ['id' => $eventId, 'name' => $passage->event->fullName(), 'date' => $passage->event->date->toDateString()],
                'passages' => [],
            ];
            $groups[$eventId]['passages'][] = [
                'id' => $passage->id,
                'started_at' => $passage->started_at->toIso8601String(),
                'start_time_known' => $passage->start_time_known,
                'rank' => $rank[$passage->id],
                'company' => ['id' => $passage->company->id, 'name' => $passage->company->name, 'has_logo' => $passage->company->logo_path !== null],
            ];
        }

        return array_values($groups);
    }
}
