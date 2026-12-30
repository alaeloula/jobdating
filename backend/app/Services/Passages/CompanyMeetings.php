<?php

namespace App\Services\Passages;

use App\Models\Passage;
use Closure;
use Illuminate\Database\Eloquent\Builder;

/**
 * Rencontres d'UNE entreprise avec un apprenant dans un événement (plan T-30 v1.3, § 2.4) :
 * « Rencontré × n » et « Déjà rencontré à HH:MM ». Passages NON annulés seulement ; jamais ceux
 * d'une autre entreprise (RG-CV-04).
 */
final class CompanyMeetings
{
    /**
     * Contrainte pour `withCount(['passages as meetings' => …])` : une seule sous-requête pour toute
     * la page (budget de requêtes constant).
     *
     * @return Closure(Builder<Passage>): void
     */
    public static function constraint(int $eventId, int $companyId): Closure
    {
        return function (Builder $query) use ($eventId, $companyId): void {
            $query->where('passages.status', '!=', Passage::CANCELLED)
                ->where('passages.event_id', $eventId)->where('passages.company_id', $companyId);
        };
    }

    /**
     * Dernière rencontre non annulée, ou null.
     *
     * @return array{id: int, started_at: string, start_time_known: bool, status: string}|null
     */
    public static function last(int $eventId, int $companyId, int $learnerId): ?array
    {
        $passage = Passage::query()->counted()
            ->where('event_id', $eventId)->where('company_id', $companyId)->where('learner_id', $learnerId)
            ->orderByDesc('started_at')->orderByDesc('id')->first();

        return $passage === null ? null : [
            'id' => $passage->id,
            'started_at' => $passage->started_at->toIso8601String(),
            'start_time_known' => $passage->start_time_known,
            'status' => $passage->status,
        ];
    }

    /** Rang du passage parmi les rencontres non annulées du couple (« Passage n° k ») ; null si annulé. */
    public static function number(Passage $passage): ?int
    {
        if ($passage->isCancelled()) {
            return null;
        }

        return Passage::query()->counted()
            ->where('event_id', $passage->event_id)->where('company_id', $passage->company_id)->where('learner_id', $passage->learner_id)
            ->where(fn (Builder $q) => $q->where('started_at', '<', $passage->started_at)
                ->orWhere(fn (Builder $q) => $q->where('started_at', $passage->started_at)->where('id', '<=', $passage->id)))
            ->count();
    }
}
