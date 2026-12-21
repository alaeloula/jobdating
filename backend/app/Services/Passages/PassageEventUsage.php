<?php

namespace App\Services\Passages;

use App\Contracts\EventUsage;
use App\Models\Company;
use App\Models\Event;
use App\Models\Learner;
use App\Models\Passage;

/**
 * Comptage des passages pour les règles des événements (T-14 ; plan T-30 v1.3, décision 9).
 *
 * COMPTE HISTORIQUE DE PROTECTION : toutes les lignes, ANNULÉES COMPRISES. Il verrouille la date,
 * interdit la suppression de l'événement et le retrait d'un participant, afin de ne jamais perdre
 * l'historique. Il ne sert JAMAIS de nombre de rencontres : statistiques, « Rencontré × n » et
 * dernière rencontre utilisent `Passage::counted()` (non annulés).
 */
final class PassageEventUsage implements EventUsage
{
    public function forEvent(Event $event): int
    {
        return Passage::query()->where('event_id', $event->id)->count();
    }

    public function forCompany(Event $event, Company $company): int
    {
        return Passage::query()->where('event_id', $event->id)->where('company_id', $company->id)->count();
    }

    public function forLearner(Event $event, Learner $learner): int
    {
        return Passage::query()->where('event_id', $event->id)->where('learner_id', $learner->id)->count();
    }

    public function forCompanies(Event $event, array $companyIds): array
    {
        if ($companyIds === []) {
            return [];
        }

        return Passage::query()->where('event_id', $event->id)->whereIn('company_id', $companyIds)
            ->groupBy('company_id')->selectRaw('company_id, count(*) as total')->pluck('total', 'company_id')
            ->mapWithKeys(fn ($total, $id) => [(int) $id => (int) $total])->all();
    }
}
