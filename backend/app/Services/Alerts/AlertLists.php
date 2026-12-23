<?php

namespace App\Services\Alerts;

use App\Enums\AlertList;
use App\Models\AlertSettings;
use App\Models\Evaluation;
use App\Services\Stats\StatsFilters;
use App\Services\Stats\StatsService;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Listes d'alerte d'UN événement (STAT-06 et NOTIF-02, T-42 ; DECISIONS 23/12). Mêmes bases que « Statistiques »
 * (`StatsService`) : inscriptions non retirées quel que soit l'état du compte, passages annulés exclus, passage
 * compté dès le démarrage. Le nombre et la liste partent de la MÊME condition (`matching`).
 */
final class AlertLists
{
    private const LEARNER_LISTS = [AlertList::NoPassage, AlertList::FewPassages, AlertList::LowLevel, AlertList::OftenRejected, AlertList::BelowNotify];

    private const COMPANY_LISTS = [AlertList::ToEvaluate, AlertList::FewCompanyPassages];

    public function __construct(private readonly StatsService $stats) {}

    /**
     * Nombre de lignes de chaque liste, et taille des populations.
     *
     * @return array{lists: array<string, int>, learners: int, companies: int}
     */
    public function counts(int $eventId, AlertSettings $settings): array
    {
        $learners = $this->count($this->learners(new StatsFilters([$eventId])), self::LEARNER_LISTS, $settings);
        $companies = $this->count($this->companies($eventId), self::COMPANY_LISTS, $settings);

        return ['lists' => $learners['lists'] + $companies['lists'], 'learners' => $learners['total'], 'companies' => $companies['total']];
    }

    /** @return list<array<string, mixed>> */
    public function rows(int $eventId, AlertAudience $audience, AlertSettings $settings): array
    {
        return $audience->list->aboutCompanies()
            ? $this->companyRows($eventId, $audience->list, $settings)
            : $this->learnerRows($eventId, $audience, $settings);
    }

    /** @return list<int> comptes des apprenants de la liste, quel que soit leur état */
    public function userIds(int $eventId, AlertAudience $audience, AlertSettings $settings): array
    {
        return array_map('intval', array_values($this->matching($this->learners($this->filters($eventId, $audience)), $audience->list, $settings)
            ->pluck('s.user_id')->all()));
    }

    /** @return array<string, int> apprenants sous le seuil de notification, par campus (ordre alphabétique) */
    public function belowNotifyByCampus(int $eventId, AlertSettings $settings): array
    {
        return $this->matching($this->learners(new StatsFilters([$eventId])), AlertList::BelowNotify, $settings)
            ->join('campuses as cp', 'cp.id', '=', 's.campus_id')->groupBy('cp.id', 'cp.name')->orderBy('cp.name')
            ->selectRaw('cp.name AS campus, COUNT(*) AS n')->get()
            ->mapWithKeys(fn (object $r) => [(string) $r->campus => (int) $r->n])->all();
    }

    public function hasPassages(int $eventId): bool
    {
        return $this->stats->passages(new StatsFilters([$eventId]))->exists();
    }

    /** Liste ouverte par la notification : une des six alertes si son seuil est le même. */
    public function canonical(AlertList $list, AlertSettings $settings): AlertList
    {
        if ($list !== AlertList::BelowNotify) {
            return $list;
        }

        return match ($settings->notify_below) {
            1 => AlertList::NoPassage,
            $settings->few_passages_below => AlertList::FewPassages,
            default => $list,
        };
    }

    private function filters(int $eventId, AlertAudience $audience): StatsFilters
    {
        return new StatsFilters(
            [$eventId],
            filiereIds: $audience->filiereIds === [] ? null : $audience->filiereIds,
            campusIds: $audience->campusIds === [] ? null : $audience->campusIds,
        );
    }

    /** Une ligne par apprenant inscrit : passages, niveaux remplis et décisions. */
    private function learners(StatsFilters $f): Builder
    {
        $fields = array_map(fn (string $field) => 'e.'.$field, array_keys(Evaluation::CRITERIA));
        $sum = implode(' + ', array_map(fn (string $field) => "COALESCE({$field}, 0)", $fields));
        $filled = implode(' + ', array_map(fn (string $field) => "({$field} IS NOT NULL)", $fields));
        $aggregates = $this->stats->passages(new StatsFilters($f->eventIds))->groupBy('p.learner_id')->select('p.learner_id')->selectRaw(
            "COUNT(*) AS passages, SUM({$sum}) AS level_sum, SUM({$filled}) AS level_count, "
            ."SUM(({$filled}) > 0) AS leveled, "
            ."SUM(e.outcome IS NOT NULL) AS decisions, SUM(e.outcome = 'non_retenu') AS rejected"
        );
        $columns = [];
        foreach (['passages', 'level_sum', 'level_count', 'leveled', 'decisions', 'rejected'] as $name) {
            $columns[] = "COALESCE(a.{$name}, 0) AS {$name}";
        }

        return $this->stats->learnerPopulation($f)->leftJoinSub($aggregates, 'a', 'a.learner_id', '=', 'l.id')
            ->select(['l.id', 'l.user_id', 'l.campus_id', 'l.class_id'])->selectRaw(implode(', ', $columns));
    }

    /** Une ligne par entreprise participante. */
    private function companies(int $eventId): Builder
    {
        $f = new StatsFilters([$eventId]);
        $aggregates = $this->stats->passages($f)->groupBy('p.company_id')->select('p.company_id')
            ->selectRaw("COUNT(*) AS passages, SUM(p.status = 'a_evaluer') AS to_evaluate");

        return $this->stats->companyPopulation($f)->leftJoinSub($aggregates, 'a', 'a.company_id', '=', 'co.id')
            ->select(['co.id', 'co.name'])->selectRaw('COALESCE(a.passages, 0) AS passages, COALESCE(a.to_evaluate, 0) AS to_evaluate');
    }

    private function matching(Builder $base, AlertList $list, AlertSettings $settings): Builder
    {
        [$sql, $bindings] = $this->condition($list, $settings);

        return DB::query()->fromSub($base, 's')->whereRaw($sql, $bindings);
    }

    /** @return array{string, list<int>} */
    private function condition(AlertList $list, AlertSettings $s): array
    {
        return match ($list) {
            AlertList::NoPassage => ['s.passages = 0', []],
            AlertList::FewPassages => ['s.passages < ?', [$s->few_passages_below]],
            AlertList::BelowNotify => ['s.passages < ?', [$s->notify_below]],
            // Moyenne de toutes les notes remplies, comparée sans division ni arrondi.
            AlertList::LowLevel => ['s.leveled >= ? AND s.level_sum * 10 < s.level_count * ?', [AlertSettings::MIN_LEVELED, $s->low_level_tenths]],
            AlertList::OftenRejected => ['s.decisions >= ? AND s.rejected * 100 >= s.decisions * ?', [AlertSettings::MIN_DECISIONS, $s->rejected_rate]],
            AlertList::ToEvaluate => ['s.to_evaluate >= ?', [$s->to_evaluate_from]],
            AlertList::FewCompanyPassages => ['s.passages < ?', [$s->company_passages_below]],
        };
    }

    /**
     * @param  list<AlertList>  $lists
     * @return array{lists: array<string, int>, total: int}
     */
    private function count(Builder $base, array $lists, AlertSettings $settings): array
    {
        $q = DB::query()->fromSub($base, 's')->selectRaw('COUNT(*) AS total');
        foreach ($lists as $i => $list) {
            [$sql, $bindings] = $this->condition($list, $settings);
            $q->selectRaw("SUM({$sql}) AS n{$i}", $bindings);
        }
        $row = $q->first();
        $counts = [];
        foreach ($lists as $i => $list) {
            $counts[$list->value] = (int) ($row->{"n{$i}"} ?? 0);
        }

        return ['lists' => $counts, 'total' => (int) ($row->total ?? 0)];
    }

    /** @return list<array<string, mixed>> */
    private function learnerRows(int $eventId, AlertAudience $audience, AlertSettings $settings): array
    {
        $q = $this->matching($this->learners($this->filters($eventId, $audience)), $audience->list, $settings)
            ->join('users as u', 'u.id', '=', 's.user_id')
            ->join('campuses as cp', 'cp.id', '=', 's.campus_id')
            ->join('classes as cl', 'cl.id', '=', 's.class_id')
            ->join('filieres as fi', 'fi.id', '=', 'cl.filiere_id')
            ->select(['s.*', 'u.first_name', 'u.last_name', 'u.deactivated_at', 'u.deleted_at', 'cp.name as campus', 'fi.code as filiere']);
        // Les cas les plus préoccupants d'abord, puis l'ordre alphabétique.
        match ($audience->list) {
            AlertList::LowLevel => $q->orderByRaw('s.level_sum / s.level_count'),
            AlertList::OftenRejected => $q->orderByRaw('s.rejected / s.decisions DESC'),
            default => $q->orderBy('s.passages'),
        };

        return array_values($q->orderBy('u.last_name')->orderBy('u.first_name')->orderBy('s.id')->get()->map(fn (object $r) => [
            'id' => (int) $r->id,
            'first_name' => (string) $r->first_name,
            'last_name' => (string) $r->last_name,
            'campus' => (string) $r->campus,
            'filiere' => (string) $r->filiere,
            'passages' => (int) $r->passages,
            // Arrondi vers le BAS : jamais « 2 » affiché pour une moyenne sous 2.
            'average' => (int) $r->level_count === 0 ? null : intdiv((int) $r->level_sum * 10, (int) $r->level_count) / 10,
            'decisions' => (int) $r->decisions,
            'rejected' => (int) $r->rejected,
            'account' => StatsService::accountState($r->deleted_at, $r->deactivated_at),
        ])->all());
    }

    /** @return list<array<string, mixed>> */
    private function companyRows(int $eventId, AlertList $list, AlertSettings $settings): array
    {
        $q = $this->matching($this->companies($eventId), $list, $settings)
            ->join('event_companies as ec', fn ($j) => $j->on('ec.company_id', '=', 's.id')->where('ec.event_id', '=', $eventId))
            ->select(['s.*', 'ec.floor', 'ec.table_label']);
        $list === AlertList::ToEvaluate ? $q->orderByDesc('s.to_evaluate') : $q->orderBy('s.passages');

        return array_values($q->orderBy('s.name')->orderBy('s.id')->get()->map(fn (object $r) => [
            'id' => (int) $r->id,
            'name' => (string) $r->name,
            'floor' => $r->floor,
            'table' => $r->table_label,
            'passages' => (int) $r->passages,
            'to_evaluate' => (int) $r->to_evaluate,
        ])->all());
    }
}
