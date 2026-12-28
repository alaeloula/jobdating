<?php

namespace App\Services\Stats;

use App\Enums\EvaluationTagType;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\Passage;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Service UNIQUE des statistiques (STAT-01 à 04, RG-STAT-01 à 10 ; plan T-60 v1.2, § 2.2). Lecture seule.
 * Les vues de l'écran et l'export de T-61 (RG-EXP-01) passent toutes par les mêmes méthodes.
 *
 * - Passages comptés : non annulés (RG-STAT-01), des événements choisis, filtrés selon la décision 9.
 * - Populations (décision 10) : inscriptions non retirées aux événements choisis, QUEL QUE SOIT l'état du
 *   compte, en identifiants distincts ; entreprises participantes, en identifiants distincts.
 * - Unités (décision 12) : suites en PASSAGES ; retenus et intéressants en APPRENANTS DISTINCTS, avec les
 *   passages correspondants ; « évalués » et « à évaluer » = statut du passage.
 * - Une évaluation au plus par passage : la jointure ne multiplie jamais les lignes ; l'opportunité est un
 *   EXISTS. Nombre de requêtes constant : uniquement des agrégats SQL et des chargements groupés.
 * - Les méthodes renvoient des données brutes ; les libellés viennent d'ici, une seule fois.
 */
final class StatsService
{
    public const TOP = 10;

    public const TOP_TAGS = 5;

    public const COMPANY_SORTS = ['name', 'passages', 'retained', 'considering', 'rejected', 'no_outcome', 'to_evaluate', 'learners', 'retained_learners', 'interested_learners'];

    public const LEARNER_SORTS = ['name', 'passages', 'companies', 'retained_by', 'cv', 'account'];

    /** Indicateurs par passage, réutilisés par toutes les vues (mêmes définitions partout). */
    private const PASSAGE_AGGREGATES = 'COUNT(*) AS passages, '
        ."SUM(p.status = 'evalue') AS evaluated, "
        ."SUM(p.status = 'a_evaluer') AS to_evaluate, "
        ."SUM(e.outcome = 'retenu') AS retained, "
        ."SUM(e.outcome = 'a_l_etude') AS considering, "
        ."SUM(e.outcome = 'non_retenu') AS rejected, "
        .'SUM(e.outcome IS NULL) AS no_outcome, '
        .'COUNT(DISTINCT p.learner_id) AS learners, '
        .'COUNT(DISTINCT p.company_id) AS companies, '
        ."COUNT(DISTINCT CASE WHEN e.outcome = 'retenu' THEN p.learner_id END) AS retained_learners, "
        ."COUNT(DISTINCT CASE WHEN e.outcome IN ('retenu', 'a_l_etude') THEN p.learner_id END) AS interested_learners";

    // ------------------------------------------------------------------ Bases communes

    /** Passages comptés et filtrés (décision 9). Évaluation jointe : au plus une ligne par passage. */
    public function passages(StatsFilters $f): Builder
    {
        $q = DB::table('passages as p')
            ->leftJoin('evaluations as e', 'e.passage_id', '=', 'p.id')
            ->where('p.status', '!=', Passage::CANCELLED)
            ->whereIn('p.event_id', $f->eventIds);

        if ($f->companyIds !== null) {
            $q->whereIn('p.company_id', $f->companyIds);
        }
        if ($f->restrictsLearners()) {
            $q->whereIn('p.learner_id', $this->applyLearnerAttributes(DB::table('learners as la')->select('la.id'), 'la', $f));
        }
        if ($f->outcomes !== null) {
            $values = array_values(array_diff($f->outcomes, [StatsFilters::OUTCOME_NONE]));
            $none = in_array(StatsFilters::OUTCOME_NONE, $f->outcomes, true);
            $q->where(function (Builder $w) use ($values, $none) {
                if ($values !== []) {
                    $w->orWhereIn('e.outcome', $values);
                }
                if ($none) {
                    $w->orWhereNull('e.outcome');
                }
            });
        }
        if ($f->statuses !== null) {
            $q->whereIn('p.status', $f->statuses);
        }
        if ($f->opportunityIds !== null) {
            $q->whereIn('e.opportunity_type_id', $f->opportunityIds);
        }

        return $q;
    }

    /** Apprenants inscrits (non retirés) aux événements choisis, réduits par les filtres d'apprenant. */
    public function learnerPopulation(StatsFilters $f): Builder
    {
        $q = DB::table('learners as l')->whereExists(fn (Builder $s) => $s->selectRaw('1')->from('event_learners as el')
            ->whereColumn('el.learner_id', 'l.id')->whereIn('el.event_id', $f->eventIds)->whereNull('el.removed_at'));

        return $this->applyLearnerAttributes($q, 'l', $f);
    }

    /** Entreprises participant aux événements choisis, réduites par le filtre entreprise. */
    public function companyPopulation(StatsFilters $f): Builder
    {
        $q = DB::table('companies as co')->whereExists(fn (Builder $s) => $s->selectRaw('1')->from('event_companies as ec')
            ->whereColumn('ec.company_id', 'co.id')->whereIn('ec.event_id', $f->eventIds));
        if ($f->companyIds !== null) {
            $q->whereIn('co.id', $f->companyIds);
        }

        return $q;
    }

    // ------------------------------------------------------------------ Vue globale (STAT-01)

    /** @return array<string, mixed> */
    public function overview(StatsFilters $f): array
    {
        $totals = $this->totals($f);
        $base = $this->passages($f);

        return [
            'counters' => $totals + [
                'enrolled_learners' => $this->learnerPopulation($f)->count(),
                'participating_companies' => $this->companyPopulation($f)->count(),
            ],
            'outcomes' => self::outcomeBreakdown($totals),
            'opportunities' => $this->opportunities($base),
            'levels' => $this->levels($base),
            'tags' => $this->tags($base),
            'by_filiere' => $this->byFiliere($base),
            'by_campus' => $this->byCampus($base),
            'by_event' => $this->byEvent($base),
            'top_companies' => $this->topCompanies($base),
            'top_learners' => $this->topLearners($base),
        ];
    }

    /**
     * Compteurs de la sélection : une seule requête d'agrégats (la ligne Total des vues en dépend aussi).
     *
     * @return array<string, int|float|null>
     */
    public function totals(StatsFilters $f): array
    {
        $row = $this->passages($f)->selectRaw(self::PASSAGE_AGGREGATES)->first();
        $t = self::ints($row);
        $t['evaluation_rate'] = $t['passages'] === 0 ? null : round($t['evaluated'] * 100 / $t['passages'], 1);
        $t['retained_passages'] = $t['retained'];
        $t['interested_passages'] = $t['retained'] + $t['considering'];

        return $t;
    }

    // ------------------------------------------------------------------ Par entreprise (STAT-02)

    /**
     * Toutes les entreprises participantes (même sans passage correspondant), puis la ligne Total
     * recalculée sur la base (RG-STAT-10 : les apprenants distincts du total ne sont jamais une somme).
     *
     * @return array{rows: list<array<string, mixed>>, total: array<string, int|float|null>, sort: string, direction: string}
     */
    public function byCompany(StatsFilters $f, string $sort = 'passages', string $direction = 'desc'): array
    {
        $aggregates = $this->passages($f)->groupBy('p.company_id')->select('p.company_id')->selectRaw(self::PASSAGE_AGGREGATES);
        $q = $this->companyPopulation($f)->leftJoinSub($aggregates, 'a', 'a.company_id', '=', 'co.id')
            ->select(['co.id', 'co.name', 'a.passages', 'a.evaluated', 'a.to_evaluate', 'a.retained', 'a.considering',
                'a.rejected', 'a.no_outcome', 'a.learners', 'a.retained_learners', 'a.interested_learners']);

        $direction = $direction === 'asc' ? 'asc' : 'desc';
        $sort = in_array($sort, self::COMPANY_SORTS, true) ? $sort : 'passages';
        $sort === 'name' ? $q->orderBy('co.name', $direction) : $q->orderByRaw("COALESCE(a.{$sort}, 0) {$direction}");
        $q->orderBy('co.id');

        $rows = $q->get()->map(function (object $row): array {
            $values = self::ints($row, except: ['id', 'name']);

            return ['id' => (int) $row->id, 'name' => (string) $row->name] + $values
                + ['retained_passages' => $values['retained'], 'interested_passages' => $values['retained'] + $values['considering']];
        })->all();

        return ['rows' => $rows, 'total' => $this->totals($f), 'sort' => $sort, 'direction' => $direction];
    }

    // ------------------------------------------------------------------ Par apprenant (STAT-03)

    /** Sélection complète (raccourci compris) ; page(n) pour l'écran, all() pour l'export de T-61. */
    public function byLearner(StatsFilters $f, string $sort = 'name', string $direction = 'asc'): LearnerSelection
    {
        $direction = $direction === 'desc' ? 'desc' : 'asc';
        $sort = in_array($sort, self::LEARNER_SORTS, true) ? $sort : 'name';

        return new LearnerSelection($this->learnerRows($f), $this->learnerRows($f->withoutQuick()), $sort, $direction);
    }

    /**
     * Vue croisée apprenant × entreprise (décision 11 ; décision 14 du 07/12) : calculée ICI pour que
     * l'export de T-61 se contente de la mise en forme (une colonne par entreprise, « Done » dans chaque
     * case rencontrée, un onglet par campus). Mêmes filtres, même sélection d'apprenants (raccourci compris)
     * et mêmes entreprises que les vues. Une case n'existe que s'il y a au moins un passage compté.
     *
     * @return array{learners: list<array<string, mixed>>, companies: list<array{id: int, name: string}>, cells: list<array{learner_id: int, company_id: int, passages: int}>}
     */
    public function cross(StatsFilters $f): array
    {
        $learners = $this->byLearner($f)->all();
        $listed = array_flip(array_map(fn (array $l) => $l['id'], $learners));

        $companies = $this->companyPopulation($f)->orderBy('co.name')->orderBy('co.id')->get(['co.id', 'co.name'])
            ->map(fn (object $c) => ['id' => (int) $c->id, 'name' => (string) $c->name])->all();

        $cells = $this->passages($f)->groupBy('p.learner_id', 'p.company_id')
            ->selectRaw('p.learner_id, p.company_id, COUNT(*) AS passages')
            ->orderBy('p.learner_id')->orderBy('p.company_id')->get()
            ->filter(fn (object $c) => isset($listed[(int) $c->learner_id]))
            ->map(fn (object $c) => ['learner_id' => (int) $c->learner_id, 'company_id' => (int) $c->company_id, 'passages' => (int) $c->passages])
            ->values()->all();

        return ['learners' => $learners, 'companies' => $companies, 'cells' => $cells];
    }

    /**
     * Détail d'une entreprise (volet de « Par entreprise », demande du 07/12) : apprenants rencontrés, avec
     * chacun de leurs passages CORRESPONDANT aux filtres. Mêmes filtres que les vues (décision 9) ; une seule
     * requête. `null` si l'entreprise n'est pas dans la population.
     *
     * @return array{company: array{id: int, name: string}, passages: int, learners: list<array<string, mixed>>}|null
     */
    public function company(int $companyId, StatsFilters $f): ?array
    {
        $company = $this->companyPopulation($f)->where('co.id', $companyId)->first(['co.id', 'co.name']);
        if ($company === null) {
            return null;
        }

        $rows = $this->passages($f)->where('p.company_id', $companyId)
            ->join('learners as lp', 'lp.id', '=', 'p.learner_id')
            ->join('users as up', 'up.id', '=', 'lp.user_id')
            ->join('campuses as cpp', 'cpp.id', '=', 'lp.campus_id')
            ->join('classes as clp', 'clp.id', '=', 'lp.class_id')
            ->join('filieres as fip', 'fip.id', '=', 'clp.filiere_id')
            ->join('events as evp', 'evp.id', '=', 'p.event_id')
            ->orderBy('up.last_name')->orderBy('up.first_name')->orderBy('lp.id')->orderBy('p.started_at')->orderBy('p.id')
            ->get(['p.id', 'p.learner_id', 'p.started_at', 'p.start_time_known', 'p.status', 'e.outcome', 'up.first_name', 'up.last_name',
                'up.deactivated_at', 'up.deleted_at', 'cpp.name as campus', 'fip.code as filiere', 'evp.name as event_name', 'evp.school_year']);

        $learners = [];
        foreach ($rows as $row) {
            $id = (int) $row->learner_id;
            $learners[$id] ??= [
                'id' => $id, 'first_name' => (string) $row->first_name, 'last_name' => (string) $row->last_name,
                'campus' => (string) $row->campus, 'filiere' => (string) $row->filiere,
                'account' => self::accountState($row->deleted_at, $row->deactivated_at), 'retained' => false, 'passages' => [],
            ];
            $learners[$id]['retained'] = $learners[$id]['retained'] || $row->outcome === Evaluation::RETAINED;
            $learners[$id]['passages'][] = [
                'id' => (int) $row->id,
                'event' => $row->event_name.' '.$row->school_year,
                'started_at' => Carbon::parse($row->started_at)->toIso8601String(),
                'start_time_known' => (bool) $row->start_time_known,
                'status' => (string) $row->status,
                'outcome' => $row->outcome,
                'outcome_label' => StatsFilters::outcomeLabel($row->outcome),
            ];
        }

        return ['company' => ['id' => (int) $company->id, 'name' => (string) $company->name], 'passages' => $rows->count(), 'learners' => array_values($learners)];
    }

    /**
     * Détail des passages pour l'export (onglet « Détail », CSV `passages` ; plan T-61 v1.4, § 2.2) : MÊME
     * base `passages()` que toutes les vues (aucune autre définition des filtres), ordre chronologique,
     * parcours par morceaux et chargement groupé (nombre de requêtes borné par morceau).
     *
     * @return \Generator<int, array<string, mixed>>
     */
    public function passageRows(StatsFilters $f, int $chunk = 200): \Generator
    {
        $ids = $this->passages($f)->orderBy('p.started_at')->orderBy('p.id')->pluck('p.id')->map(fn ($id) => (int) $id)->all();

        foreach (array_chunk($ids, $chunk) as $slice) {
            $models = Passage::query()->whereKey($slice)->with([
                'company:id,name', 'event:id,name,school_year,date',
                'learner.user' => fn ($q) => $q->withTrashed(),
                'learner.campus', 'learner.schoolClass.filiere',
                'evaluation.opportunity', 'evaluation.tags',
            ])->get()->keyBy('id');

            foreach ($slice as $id) {
                /** @var Passage $passage */
                $passage = $models[$id];
                $detail = self::passageDetail($passage);
                $learner = $passage->learner;
                $user = $learner->user;
                yield $detail + [
                    'learner' => [
                        'id' => $learner->id,
                        'first_name' => (string) $user->first_name,
                        'last_name' => (string) $user->last_name,
                        'account' => self::accountState($user->deleted_at, $user->deactivated_at),
                        'filiere' => $learner->schoolClass->filiere->displayLabel(),
                        'campus' => $learner->campus->name,
                        'class' => $learner->schoolClass->name,
                    ],
                    'started' => $passage->started_at,
                ];
            }
        }
    }

    /** Requête des lignes « par apprenant » (sans tri ni pagination). */
    public function learnerRows(StatsFilters $f): Builder
    {
        $aggregates = $this->passages($f)->groupBy('p.learner_id')->select('p.learner_id')->selectRaw(
            'COUNT(*) AS passages, COUNT(DISTINCT p.company_id) AS companies, '
            ."COUNT(DISTINCT CASE WHEN e.outcome = 'retenu' THEN p.company_id END) AS retained_by, "
            ."SUM(e.outcome = 'retenu') AS retained_passages"
        );

        $q = $this->learnerPopulation($f)
            ->join('users as u', 'u.id', '=', 'l.user_id')
            ->join('campuses as cp', 'cp.id', '=', 'l.campus_id')
            ->join('classes as cl', 'cl.id', '=', 'l.class_id')
            ->join('filieres as fi', 'fi.id', '=', 'cl.filiere_id')
            ->leftJoin('cv_documents as cv', 'cv.learner_id', '=', 'l.id')
            ->leftJoinSub($aggregates, 'a', 'a.learner_id', '=', 'l.id')
            ->select(['l.id', 'u.first_name', 'u.last_name', 'u.deactivated_at', 'u.deleted_at',
                'cp.name as campus', 'cl.name as class', 'fi.code as filiere_code', 'fi.label as filiere'])
            ->selectRaw('cv.id IS NOT NULL AS has_cv')
            ->selectRaw('COALESCE(a.passages, 0) AS passages, COALESCE(a.companies, 0) AS companies, '
                .'COALESCE(a.retained_by, 0) AS retained_by, COALESCE(a.retained_passages, 0) AS retained_passages')
            ->selectRaw('CASE WHEN u.deleted_at IS NOT NULL THEN 2 WHEN u.deactivated_at IS NOT NULL THEN 1 ELSE 0 END AS account_rank');

        if ($f->quick === StatsFilters::QUICK_NO_PASSAGE) {
            $q->whereNull('a.learner_id');
        } elseif ($f->quick === StatsFilters::QUICK_RETAINED) {
            $q->where('a.retained_by', '>', 0);
        }

        return $q;
    }

    /** @return array<string, mixed> */
    public static function learnerRow(object $row): array
    {
        return [
            'id' => (int) $row->id,
            'first_name' => (string) $row->first_name,
            'last_name' => (string) $row->last_name,
            'campus' => (string) $row->campus,
            'class' => (string) $row->class,
            'filiere' => (string) $row->filiere_code,
            'passages' => (int) $row->passages,
            'companies' => (int) $row->companies,
            'retained_by' => (int) $row->retained_by,
            'retained_passages' => (int) $row->retained_passages,
            'has_cv' => (bool) $row->has_cv,
            'account' => self::accountState($row->deleted_at, $row->deactivated_at),
        ];
    }

    public static function accountState(mixed $deletedAt, mixed $deactivatedAt): string
    {
        return $deletedAt !== null ? 'supprime' : ($deactivatedAt !== null ? 'desactive' : 'actif');
    }

    /**
     * Détail d'un apprenant (volet STAT-03) : passages CORRESPONDANT aux filtres, entreprises rencontrées et
     * événements inscrits sans passage correspondant. `null` si l'apprenant n'est pas dans la population.
     *
     * @return array<string, mixed>|null
     */
    public function learner(int $learnerId, StatsFilters $f): ?array
    {
        $row = $this->learnerRows($f->withoutQuick())->where('l.id', $learnerId)->first();
        if ($row === null) {
            return null;
        }

        $ids = $this->passages($f)->where('p.learner_id', $learnerId)
            ->orderBy('p.started_at')->orderBy('p.id')->pluck('p.id')->map(fn ($id) => (int) $id)->all();
        $models = $ids === [] ? collect() : Passage::query()->whereKey($ids)
            ->with(['company:id,name', 'event:id,name,school_year,date', 'evaluation.opportunity', 'evaluation.tags'])
            ->get()->keyBy('id');

        $passages = [];
        $companies = [];
        foreach ($ids as $id) {
            /** @var Passage $passage */
            $passage = $models[$id];
            $passages[] = self::passageDetail($passage);
            $companies[$passage->company_id] ??= ['id' => (int) $passage->company_id, 'name' => (string) $passage->company->name, 'passages' => 0];
            $companies[$passage->company_id]['passages']++;
        }

        $eventsWithPassage = array_unique(array_map(fn (array $p) => $p['event']['id'], $passages));
        $enrolled = Event::query()->whereIn('id', $f->eventIds)
            ->whereExists(fn (Builder $s) => $s->selectRaw('1')->from('event_learners as el')
                ->whereColumn('el.event_id', 'events.id')->where('el.learner_id', $learnerId)->whereNull('el.removed_at'))
            ->orderByDesc('date')->get();

        return [
            'learner' => self::learnerRow($row),
            'companies' => array_values($companies),
            'passages' => $passages,
            'events_without_passage' => $enrolled->reject(fn (Event $e) => in_array($e->id, $eventsWithPassage, true))
                ->map(fn (Event $e) => ['id' => $e->id, 'name' => $e->fullName(), 'date' => $e->date->toDateString()])->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    public static function passageDetail(Passage $passage): array
    {
        $evaluation = $passage->evaluation;
        $levels = [];
        foreach (Evaluation::CRITERIA as $field => [$label, $scale]) {
            $value = $evaluation?->{$field};
            $levels[] = ['key' => $field, 'label' => $label, 'value' => $value === null ? null : (int) $value,
                'value_label' => $value === null ? null : ($scale[(int) $value] ?? null)];
        }
        $tags = $evaluation === null ? collect() : $evaluation->tags->sortBy('label');

        return [
            'id' => $passage->id,
            'company' => ['id' => $passage->company_id, 'name' => $passage->company->name],
            'event' => ['id' => $passage->event_id, 'name' => $passage->event->fullName()],
            'started_at' => $passage->started_at->toIso8601String(),
            'start_time_known' => $passage->start_time_known,
            'status' => $passage->status,
            'outcome' => $evaluation?->outcome,
            'outcome_label' => StatsFilters::outcomeLabel($evaluation?->outcome),
            // Une opportunité au plus depuis T-65 ; le détail montre « Autre : texte » (plan T-65 § 1.9).
            'opportunities' => (($label = $evaluation?->opportunityLabel()) === null ? [] : [$label]),
            'levels' => $levels,
            'strengths' => $tags->filter(fn ($t) => $t->type === EvaluationTagType::Strength)->pluck('label')->values()->all(),
            'improvements' => $tags->filter(fn ($t) => $t->type === EvaluationTagType::Improvement)->pluck('label')->values()->all(),
            'comment' => $evaluation?->comment,
            'followup_requested' => $evaluation !== null && $evaluation->followup_requested,
        ];
    }

    // ------------------------------------------------------------------ Répartitions

    /**
     * @param  array<string, int|float|null>  $totals
     * @return list<array{key: string, label: string, passages: int}>
     */
    private static function outcomeBreakdown(array $totals): array
    {
        return [
            ['key' => Evaluation::RETAINED, 'label' => Evaluation::OUTCOMES[Evaluation::RETAINED], 'passages' => (int) $totals['retained']],
            ['key' => Evaluation::CONSIDERING, 'label' => Evaluation::OUTCOMES[Evaluation::CONSIDERING], 'passages' => (int) $totals['considering']],
            ['key' => Evaluation::REJECTED, 'label' => Evaluation::OUTCOMES[Evaluation::REJECTED], 'passages' => (int) $totals['rejected']],
            ['key' => StatsFilters::OUTCOME_NONE, 'label' => StatsFilters::outcomeLabel(null), 'passages' => (int) $totals['no_outcome']],
        ];
    }

    /**
     * Passages par opportunité : une opportunité au plus par évaluation depuis T-65 ; la somme vaut le nombre
     * de passages avec opportunité. « Autre » est une catégorie (sans le détail des textes). Séries : types
     * actifs, plus les inactifs présents dans les résultats.
     *
     * @return list<array{id: int, label: string, passages: int}>
     */
    private function opportunities(Builder $base): array
    {
        $counts = (clone $base)->whereNotNull('e.opportunity_type_id')
            ->groupBy('e.opportunity_type_id')->selectRaw('e.opportunity_type_id AS id, COUNT(DISTINCT p.id) AS n')
            ->pluck('n', 'id')->map(fn ($n) => (int) $n);

        return DB::table('opportunity_types')->orderBy('position')->orderBy('label')->get(['id', 'label', 'active'])
            ->filter(fn (object $t) => $t->active || $counts->has($t->id))
            ->map(fn (object $t) => ['id' => (int) $t->id, 'label' => (string) $t->label, 'passages' => $counts->get($t->id, 0)])
            ->values()->all();
    }

    /**
     * Niveaux par critère : moyenne à une décimale (`null` sans valeur, RG-STAT-09), répartition 1 à 4.
     *
     * @return list<array<string, mixed>>
     */
    private function levels(Builder $base): array
    {
        $select = [];
        foreach (array_keys(Evaluation::CRITERIA) as $field) {
            $select[] = "AVG(e.{$field}) AS {$field}_avg, COUNT(e.{$field}) AS {$field}_count";
            foreach ([1, 2, 3, 4] as $level) {
                $select[] = "SUM(e.{$field} = {$level}) AS {$field}_{$level}";
            }
        }
        $row = (clone $base)->selectRaw(implode(', ', $select))->first();

        $levels = [];
        foreach (Evaluation::CRITERIA as $field => [$label, $scale]) {
            $count = (int) ($row->{"{$field}_count"} ?? 0);
            $levels[] = [
                'key' => $field,
                'label' => $label,
                'average' => $count === 0 ? null : round((float) $row->{"{$field}_avg"}, 1),
                'count' => $count,
                'distribution' => array_map(fn (int $level) => ['level' => $level, 'label' => $scale[$level], 'passages' => (int) ($row->{"{$field}_{$level}"} ?? 0)], [1, 2, 3, 4]),
            ];
        }

        return $levels;
    }

    /**
     * Les 5 points forts et les 5 points à améliorer les plus cités (en passages ; départage : libellé).
     *
     * @return array{strengths: list<array{id: int, label: string, passages: int}>, improvements: list<array{id: int, label: string, passages: int}>}
     */
    private function tags(Builder $base): array
    {
        $rows = (clone $base)->join('evaluation_tags as et', 'et.evaluation_id', '=', 'e.id')
            ->join('evaluation_tags_ref as tr', 'tr.id', '=', 'et.tag_id')
            ->groupBy('tr.id', 'tr.type', 'tr.label')
            ->selectRaw('tr.id, tr.type, tr.label, COUNT(DISTINCT p.id) AS n')
            ->orderByDesc('n')->orderBy('tr.label')->orderBy('tr.id')->get();

        $pick = fn (EvaluationTagType $type) => $rows->where('type', $type->value)->take(self::TOP_TAGS)
            ->map(fn (object $t) => ['id' => (int) $t->id, 'label' => (string) $t->label, 'passages' => (int) $t->n])->values()->all();

        return ['strengths' => $pick(EvaluationTagType::Strength), 'improvements' => $pick(EvaluationTagType::Improvement)];
    }

    /** @return list<array{id: int, label: string, passages: int, learners: int}> */
    private function byFiliere(Builder $base): array
    {
        return (clone $base)->join('learners as lf', 'lf.id', '=', 'p.learner_id')
            ->join('classes as cf', 'cf.id', '=', 'lf.class_id')->join('filieres as ff', 'ff.id', '=', 'cf.filiere_id')
            ->groupBy('ff.id', 'ff.code', 'ff.label')
            ->selectRaw('ff.id, ff.code, ff.label, COUNT(*) AS passages, COUNT(DISTINCT p.learner_id) AS learners')
            ->orderByDesc('passages')->orderBy('ff.code')->get()
            ->map(fn (object $r) => ['id' => (int) $r->id, 'label' => $r->code.' – '.$r->label, 'passages' => (int) $r->passages, 'learners' => (int) $r->learners])
            ->all();
    }

    /** @return list<array{id: int, label: string, passages: int, learners: int}> */
    private function byCampus(Builder $base): array
    {
        return (clone $base)->join('learners as lc', 'lc.id', '=', 'p.learner_id')->join('campuses as cc', 'cc.id', '=', 'lc.campus_id')
            ->groupBy('cc.id', 'cc.name')
            ->selectRaw('cc.id, cc.name, COUNT(*) AS passages, COUNT(DISTINCT p.learner_id) AS learners')
            ->orderByDesc('passages')->orderBy('cc.name')->get()
            ->map(fn (object $r) => ['id' => (int) $r->id, 'label' => (string) $r->name, 'passages' => (int) $r->passages, 'learners' => (int) $r->learners])
            ->all();
    }

    /**
     * Passages par événement (CDC 5.3 : avec une entreprise filtrée, ses passages par événement).
     *
     * @return list<array<string, mixed>>
     */
    private function byEvent(Builder $base): array
    {
        return (clone $base)->join('events as ev', 'ev.id', '=', 'p.event_id')
            ->groupBy('ev.id', 'ev.name', 'ev.school_year', 'ev.date')
            ->selectRaw('ev.id, ev.name, ev.school_year, ev.date, COUNT(*) AS passages, COUNT(DISTINCT p.learner_id) AS learners, COUNT(DISTINCT p.company_id) AS companies')
            ->orderByDesc('ev.date')->get()
            ->map(fn (object $r) => ['id' => (int) $r->id, 'label' => $r->name.' '.$r->school_year, 'date' => substr((string) $r->date, 0, 10),
                'passages' => (int) $r->passages, 'learners' => (int) $r->learners, 'companies' => (int) $r->companies])
            ->all();
    }

    /** @return list<array{id: int, name: string, passages: int, learners: int}> */
    private function topCompanies(Builder $base): array
    {
        return (clone $base)->join('companies as ct', 'ct.id', '=', 'p.company_id')
            ->groupBy('ct.id', 'ct.name')
            ->selectRaw('ct.id, ct.name, COUNT(*) AS passages, COUNT(DISTINCT p.learner_id) AS learners')
            ->orderByDesc('passages')->orderBy('ct.name')->orderBy('ct.id')->limit(self::TOP)->get()
            ->map(fn (object $r) => ['id' => (int) $r->id, 'name' => (string) $r->name, 'passages' => (int) $r->passages, 'learners' => (int) $r->learners])
            ->all();
    }

    /** @return list<array<string, mixed>> */
    private function topLearners(Builder $base): array
    {
        return (clone $base)->join('learners as lt', 'lt.id', '=', 'p.learner_id')->join('users as ut', 'ut.id', '=', 'lt.user_id')
            ->groupBy('lt.id', 'ut.first_name', 'ut.last_name')
            ->selectRaw('lt.id, ut.first_name, ut.last_name, COUNT(*) AS passages, COUNT(DISTINCT p.company_id) AS companies')
            ->orderByDesc('passages')->orderBy('ut.last_name')->orderBy('ut.first_name')->orderBy('lt.id')->limit(self::TOP)->get()
            ->map(fn (object $r) => ['id' => (int) $r->id, 'first_name' => (string) $r->first_name, 'last_name' => (string) $r->last_name,
                'passages' => (int) $r->passages, 'companies' => (int) $r->companies])
            ->all();
    }

    // ------------------------------------------------------------------ Outils

    private function applyLearnerAttributes(Builder $q, string $alias, StatsFilters $f): Builder
    {
        if ($f->learnerIds !== null) {
            $q->whereIn("{$alias}.id", $f->learnerIds);
        }
        if ($f->campusIds !== null) {
            $q->whereIn("{$alias}.campus_id", $f->campusIds);
        }
        if ($f->classIds !== null) {
            $q->whereIn("{$alias}.class_id", $f->classIds);
        }
        if ($f->filiereIds !== null) {
            $q->whereIn("{$alias}.class_id", DB::table('classes')->select('id')->whereIn('filiere_id', $f->filiereIds));
        }

        return $q;
    }

    /**
     * Valeurs d'agrégats converties en entiers (SUM d'un ensemble vide = NULL → 0, RG-STAT-09).
     *
     * @param  list<string>  $except
     * @return array<string, int>
     */
    private static function ints(?object $row, array $except = []): array
    {
        $keys = ['passages', 'evaluated', 'to_evaluate', 'retained', 'considering', 'rejected', 'no_outcome',
            'learners', 'companies', 'retained_learners', 'interested_learners'];
        $values = [];
        foreach ($keys as $key) {
            if (in_array($key, $except, true) || ($row !== null && ! property_exists($row, $key))) {
                continue;
            }
            $values[$key] = (int) ($row->{$key} ?? 0);
        }

        return $values;
    }
}
