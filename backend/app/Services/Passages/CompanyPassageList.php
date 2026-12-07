<?php

namespace App\Services\Passages;

use App\Models\Event;
use App\Models\Passage;
use App\Models\User;
use App\Services\Companies\CompanyLearnerScope;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * « Mes passages » et résumé du tableau de bord (ENT-01, ENT-07 ; plan T-33 v1.2, § 2.1). Lecture seule.
 *
 * Périmètre déduit du compte : son entreprise, l'événement COURANT (décision du 23/11) et sa participation.
 * Comptage unique (RG-STAT-01 et 02) : passages non annulés ; apprenants = identifiants distincts.
 * Rang (décision 10) : calculé par fenêtre sur TOUTES les rencontres non annulées du couple, AVANT
 * filtres, onglet et limite ; identique à `CompanyMeetings::number`.
 */
final class CompanyPassageList
{
    public const RECENT = 5;

    public const OUTCOME_NONE = 'none';

    public function __construct(
        private readonly PassageService $passages,
        private readonly CompanyLearnerScope $scope,
    ) {}

    /**
     * @param  array{status?: string, filiere_id?: int, campus_id?: int, outcome?: string}  $filters  paramètres VALIDÉS
     * @return array<string, mixed>
     */
    public function list(User $actor, array $filters, string $view): array
    {
        $context = $this->context($actor);
        if ($context['state'] === 'not_participating') {
            return $context + ['counts' => self::zeroCounts(), 'tabs' => ['all' => 0, 'a_evaluer' => 0, 'evalue' => 0], 'data' => []];
        }

        $filtered = $this->filtered($context['event_id'], $context['company_id'], $filters);

        // Compteurs et onglets : base filtrée SANS l'onglet (une requête d'agrégats).
        $totals = (clone $filtered)->selectRaw(
            'COUNT(*) AS passages, COUNT(DISTINCT r.learner_id) AS learners, '
            .'SUM(r.status = ?) AS to_evaluate, SUM(r.status = ?) AS evaluated',
            [Passage::TO_EVALUATE, Passage::EVALUATED],
        )->first();
        $counts = [
            'passages' => (int) ($totals->passages ?? 0),
            'learners' => (int) ($totals->learners ?? 0),
            'to_evaluate' => (int) ($totals->to_evaluate ?? 0),
        ];
        $tabs = ['all' => $counts['passages'], 'a_evaluer' => $counts['to_evaluate'], 'evalue' => (int) ($totals->evaluated ?? 0)];

        $rows = $filtered;
        if (isset($filters['status'])) {
            $rows->where('r.status', $filters['status']);
        }
        $rows = $rows->orderByDesc('r.started_at')->orderByDesc('r.id')
            ->get(['r.id', 'r.learner_id', 'r.rank_number'])
            ->map(fn (object $row) => ['id' => (int) $row->id, 'learner_id' => (int) $row->learner_id, 'number' => (int) $row->rank_number]);

        $models = $this->load($rows->pluck('id')->all());

        if ($view === 'learners') {
            // Vue par apprenant (décision 4) : passages CORRESPONDANTS (filtres et onglet), dernier correspondant.
            $data = $rows->groupBy('learner_id')->map(function (Collection $group) use ($models): array {
                $last = $models[$group->first()['id']];

                return ['learner' => $last->learner, 'meetings' => $group->count(), 'last' => $last, 'last_number' => $group->first()['number']];
            })->values()->all();
        } else {
            $data = $rows->map(fn (array $row) => ['passage' => $models[$row['id']], 'number' => $row['number']])->all();
        }

        return $context + ['counts' => $counts, 'tabs' => $tabs, 'data' => $data];
    }

    /**
     * Résumé sans filtre : compteurs et 5 derniers passages (tableau de bord, pastille, écran « Apprenants »).
     *
     * @return array<string, mixed>
     */
    public function summary(User $actor): array
    {
        $result = $this->list($actor, [], 'passages');
        $result['recent'] = array_slice($result['data'], 0, self::RECENT);
        unset($result['data'], $result['tabs']);

        return $result;
    }

    /**
     * Contexte : entreprise, événement courant, emplacement, phase et droit d'écrire, à partir d'un SEUL instant.
     *
     * @return array<string, mixed>
     */
    private function context(User $actor): array
    {
        $company = $this->passages->companyOf($actor);
        $view = $this->scope->context($company);
        $event = $view === null ? null : Event::query()->find($view['id']);
        if ($view === null || $event === null) {
            return ['state' => 'not_participating', 'event' => null, 'placement' => null, 'phase' => null, 'can_write' => false];
        }

        $now = now();

        return [
            'state' => 'open',
            'event' => ['id' => $view['id'], 'name' => $view['name'], 'date' => $view['date'], 'location' => $view['location']],
            'placement' => ['floor' => $view['floor'], 'table_label' => $view['table_label']],
            'phase' => self::phase($event, $now),
            'can_write' => PassageService::isOpen($event, $now),
            'event_id' => $event->id,
            'company_id' => $company->id,
        ];
    }

    /** Phase calendaire (décision 12) : date civile à l'heure du Maroc comparée à celle de l'événement. */
    public static function phase(Event $event, CarbonInterface $at): string
    {
        $day = $at->copy()->setTimezone(Event::TIMEZONE)->toDateString();
        $date = $event->date->toDateString();

        return $day < $date ? 'before' : ($day === $date ? 'day' : 'after');
    }

    /**
     * Rencontres non annulées numérotées (fenêtre), puis jointures et filtres dans la requête EXTERNE.
     *
     * @param  array{status?: string, filiere_id?: int, campus_id?: int, outcome?: string}  $filters
     */
    private function filtered(int $eventId, int $companyId, array $filters): Builder
    {
        $ranked = DB::table('passages')
            ->select(['passages.id', 'passages.learner_id', 'passages.status', 'passages.started_at'])
            ->selectRaw('ROW_NUMBER() OVER (PARTITION BY passages.learner_id ORDER BY passages.started_at, passages.id) AS rank_number')
            ->where('passages.event_id', $eventId)->where('passages.company_id', $companyId)
            ->where('passages.status', '!=', Passage::CANCELLED);

        $query = DB::query()->fromSub($ranked, 'r');
        if (isset($filters['filiere_id']) || isset($filters['campus_id'])) {
            $query->join('learners as l', 'l.id', '=', 'r.learner_id');
            if (isset($filters['campus_id'])) {
                $query->where('l.campus_id', $filters['campus_id']);
            }
            if (isset($filters['filiere_id'])) {
                $query->join('classes as c', 'c.id', '=', 'l.class_id')->where('c.filiere_id', $filters['filiere_id']);
            }
        }
        if (isset($filters['outcome'])) {
            // Une évaluation au plus par passage : la jointure ne multiplie jamais les lignes.
            $query->leftJoin('evaluations as e', 'e.passage_id', '=', 'r.id');
            $filters['outcome'] === self::OUTCOME_NONE
                ? $query->whereNull('e.outcome')
                : $query->where('e.outcome', $filters['outcome']);
        }

        return $query;
    }

    /**
     * Chargement groupé (nombre de requêtes constant), indexé par identifiant.
     *
     * @param  list<int>  $ids
     * @return array<int, Passage>
     */
    private function load(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return Passage::query()->whereKey($ids)
            ->with([
                'learner.user' => fn ($q) => $q->withTrashed(),
                'learner.campus', 'learner.schoolClass.filiere',
                'evaluation.opportunities',
            ])
            ->get()->keyBy('id')->all();
    }

    /** @return array{passages: int, learners: int, to_evaluate: int} */
    private static function zeroCounts(): array
    {
        return ['passages' => 0, 'learners' => 0, 'to_evaluate' => 0];
    }
}
