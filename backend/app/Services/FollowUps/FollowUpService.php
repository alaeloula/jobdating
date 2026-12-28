<?php

namespace App\Services\FollowUps;

use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Models\PassageFollowUpChange;
use App\Models\PassageFollowUpComment;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Stats\StatsService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Lecture du suivi des passages (T-44 ; plan v1.2, § 2.2). Tout part de `FollowUpQuery` ; requêtes en nombre
 * constant (chargements groupés). Le recruteur est facultatif et n'est qu'un CONTACT (décisions 9, 13, 15).
 */
final class FollowUpService
{
    public const PER_PAGE = 50;

    public const SORTS = ['date', 'learner', 'company', 'status'];

    /** Longueur de l'aperçu du dernier commentaire dans la liste (maquette V3). */
    public const EXCERPT = 80;

    /**
     * Liste paginée de la sélection filtrée.
     *
     * @return array{data: list<array<string, mixed>>, page: int, per_page: int, total: int, last_page: int, sort: string, direction: string}
     */
    public function list(FollowUpFilters $filters, string $sort = 'date', string $direction = 'desc', int $page = 1): array
    {
        $total = (clone FollowUpQuery::filtered($filters))->count('p.id');
        $lastPage = max(1, (int) ceil($total / self::PER_PAGE));
        $page = min(max(1, $page), $lastPage);

        $ids = self::sorted(FollowUpQuery::filtered($filters), $sort, $direction)
            ->forPage($page, self::PER_PAGE)->pluck('p.id')->map(fn ($id) => (int) $id)->all();

        return [
            'data' => $this->rows($ids),
            'page' => $page, 'per_page' => self::PER_PAGE, 'total' => $total, 'last_page' => $lastPage,
            'sort' => $sort, 'direction' => $direction,
        ];
    }

    /**
     * Identifiants de TOUTE la sélection filtrée, dans l'ordre de la liste (export).
     *
     * @return list<int>
     */
    public function orderedIds(FollowUpFilters $filters, string $sort = 'date', string $direction = 'desc'): array
    {
        return self::sorted(FollowUpQuery::filtered($filters), $sort, $direction)->pluck('p.id')->map(fn ($id) => (int) $id)->all();
    }

    /**
     * Compteurs de la sélection filtrée (décision 8) : « Passages » hors annulés, « dont annulés » à part ;
     * statuts effectifs pour TOUS les passages de la sélection (annulés compris).
     *
     * @return array{passages: int, cancelled: int, in_progress: int, successful: int, abandoned: int, followups: int}
     */
    public function counters(FollowUpFilters $filters): array
    {
        $row = FollowUpQuery::filtered($filters)->selectRaw(
            'SUM(p.status <> ?) AS passages, SUM(p.status = ?) AS cancelled, '
            .'SUM('.FollowUpQuery::EFFECTIVE_STATUS.' = ?) AS in_progress, '
            .'SUM('.FollowUpQuery::EFFECTIVE_STATUS.' = ?) AS successful, '
            .'SUM('.FollowUpQuery::EFFECTIVE_STATUS.' = ?) AS abandoned, '
            .'SUM('.FollowUpQuery::FOLLOWUP_REQUESTED.') AS followups',
            [Passage::CANCELLED, Passage::CANCELLED, PassageFollowUp::IN_PROGRESS, PassageFollowUp::SUCCESSFUL, PassageFollowUp::ABANDONED],
        )->first();

        return [
            'passages' => (int) ($row->passages ?? 0), 'cancelled' => (int) ($row->cancelled ?? 0),
            'in_progress' => (int) ($row->in_progress ?? 0), 'successful' => (int) ($row->successful ?? 0),
            'abandoned' => (int) ($row->abandoned ?? 0), 'followups' => (int) ($row->followups ?? 0),
        ];
    }

    /**
     * Bandeau des rappels (décisions 7 et 16) : par événement AFFICHÉ, jalon le plus récent atteint (date de
     * l'événement + 7, 30 ou 90 jours, heure du Maroc) et suivis « En cours » de TOUS ses passages, quels que
     * soient les autres filtres. Seuls les événements avec au moins un suivi « En cours » apparaissent.
     *
     * @param  list<int>  $eventIds
     * @return list<array{event_id: int, event: string, milestone: int, open_count: int}>
     */
    public function banner(array $eventIds, ?CarbonImmutable $now = null): array
    {
        if ($eventIds === []) {
            return [];
        }
        $today = ($now ?? CarbonImmutable::now())->setTimezone(Event::TIMEZONE)->toDateString();
        $open = $this->openCounts($eventIds);
        $banner = [];
        foreach (Event::query()->whereIn('id', $eventIds)->orderBy('date')->get() as $event) {
            $milestone = self::reachedMilestone($event, $today);
            $count = $open[$event->id] ?? 0;
            if ($milestone !== null && $count > 0) {
                $banner[] = ['event_id' => $event->id, 'event' => $event->fullName(), 'milestone' => $milestone, 'open_count' => $count];
            }
        }

        return $banner;
    }

    /**
     * Suivis « En cours » par événement (même expression du statut effectif que la liste).
     *
     * @param  list<int>  $eventIds
     * @return array<int, int>
     */
    public function openCounts(array $eventIds): array
    {
        return FollowUpQuery::forEvents($eventIds)
            ->whereRaw(FollowUpQuery::EFFECTIVE_STATUS.' = ?', [PassageFollowUp::IN_PROGRESS])
            ->groupBy('p.event_id')->selectRaw('p.event_id, COUNT(*) AS n')->pluck('n', 'p.event_id')
            ->map(fn ($n) => (int) $n)->all();
    }

    /** Jalon le plus récent atteint à la date `$today` (AAAA-MM-JJ, heure du Maroc), sinon `null`. */
    public static function reachedMilestone(Event $event, string $today): ?int
    {
        $reached = null;
        foreach ([7, 30, 90] as $days) {
            if ($event->date->copy()->addDays($days)->toDateString() <= $today) {
                $reached = $days;
            }
        }

        return $reached;
    }

    /**
     * Détail d'un passage (volet ; décisions 9, 12, 13, 15), ou `null` s'il n'existe pas.
     *
     * @return array<string, mixed>|null
     */
    public function detail(int $passageId, ?User $viewer = null): ?array
    {
        $rows = $this->rows([$passageId]);
        if ($rows === []) {
            return null;
        }
        $row = $rows[0];

        $passage = Passage::query()->with(['event', 'company', 'evaluation.opportunity', 'evaluation.tags'])->findOrFail($passageId);
        $evaluation = $passage->evaluation;
        $editor = $evaluation === null ? null : User::withTrashed()->find($evaluation->updated_by);

        $row['evaluation'] = $evaluation === null ? null : StatsService::passageDetail($passage);
        // « Dernière modification par » : le COMPTE qui a enregistré l'évaluation (jamais le recruteur choisi).
        $row['last_saved'] = $evaluation === null ? null : [
            'by' => $editor === null ? 'Compte supprimé' : AuditLogger::userLabel($editor),
            'at' => $evaluation->updated_at->toIso8601String(),
        ];
        $types = OpportunityType::query()->pluck('label', 'id');
        $row['history'] = PassageFollowUpChange::query()->where('passage_id', $passageId)->orderByDesc('id')->get()
            ->map(fn (PassageFollowUpChange $c) => [
                'id' => $c->id,
                'from' => ['value' => $c->from_status, 'label' => PassageFollowUp::STATUSES[$c->from_status] ?? $c->from_status],
                'to' => ['value' => $c->to_status, 'label' => PassageFollowUp::STATUSES[$c->to_status] ?? $c->to_status],
                'opportunity_type' => $c->opportunity_type_id === null ? null : ['id' => $c->opportunity_type_id, 'label' => $types[$c->opportunity_type_id] ?? '—'],
                'by' => $c->actor_label,
                'at' => $c->created_at->toIso8601String(),
            ])->all();
        // Commentaires du plus récent au plus ancien ; ordre stable à date égale (identifiant).
        $row['comments'] = PassageFollowUpComment::query()->where('passage_id', $passageId)->orderByDesc('created_at')->orderByDesc('id')->get()
            ->map(fn (PassageFollowUpComment $c) => self::comment($c, $viewer))->all();

        return $row;
    }

    /** @return array<string, mixed> */
    public static function comment(PassageFollowUpComment $comment, ?User $viewer = null): array
    {
        $mine = $viewer !== null && $comment->user_id !== null && $comment->user_id === $viewer->id;

        return [
            'id' => $comment->id,
            'author' => $comment->author_label,
            'mine' => $mine,
            'body' => $comment->body,
            'created_at' => $comment->created_at->toIso8601String(),
            'edited_at' => $comment->edited_at?->toIso8601String(),
            'can_edit' => $viewer !== null && $viewer->can('follow_up.manage') && ($mine || $viewer->hasRole('administrateur')),
        ];
    }

    /**
     * Listes des filtres : événements, entreprises, filières, campus, types (actifs et déjà utilisés).
     *
     * @return array<string, list<array<string, mixed>>>
     */
    public function options(): array
    {
        $usedTypes = PassageFollowUp::query()->whereNotNull('opportunity_type_id')->distinct()->pluck('opportunity_type_id')->all();

        return [
            'events' => Event::query()->orderByDesc('date')->get()
                ->map(fn (Event $e) => ['id' => $e->id, 'label' => $e->fullName(), 'date' => $e->date->toDateString(), 'current' => (bool) $e->is_current])->all(),
            'companies' => Company::query()->orderBy('name')->get(['id', 'name'])->map(fn (Company $c) => ['id' => $c->id, 'label' => $c->name])->all(),
            'filieres' => Filiere::query()->orderBy('code')->get()->map(fn (Filiere $f) => ['id' => $f->id, 'label' => $f->displayLabel()])->all(),
            'campuses' => Campus::query()->orderBy('name')->get()->map(fn (Campus $c) => ['id' => $c->id, 'label' => $c->displayLabel()])->all(),
            'opportunity_types' => OpportunityType::query()->where(fn ($q) => $q->where('active', true)->orWhereIn('id', $usedTypes))
                ->orderBy('position')->get()->map(fn (OpportunityType $o) => ['id' => $o->id, 'label' => $o->label, 'active' => (bool) $o->active])->all(),
        ];
    }

    /**
     * Lignes de la liste, dans l'ordre des identifiants donnés ; chargements groupés (nombre de requêtes constant).
     *
     * @param  list<int>  $ids
     * @return list<array<string, mixed>>
     */
    public function rows(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $base = DB::table('passages as p')
            ->leftJoin('evaluations as e', 'e.passage_id', '=', 'p.id')
            ->leftJoin('passage_follow_ups as f', 'f.passage_id', '=', 'p.id')
            ->whereIn('p.id', $ids)
            ->select(['p.id', 'p.event_id', 'p.company_id', 'p.learner_id', 'p.started_at', 'p.status',
                'e.recruiter_id', 'e.opportunity_type_id as evaluation_opportunity_id', 'e.opportunity_other',
                'f.opportunity_type_id', 'f.revision', 'f.updated_at as follow_up_updated_at'])
            ->selectRaw(FollowUpQuery::EFFECTIVE_STATUS.' AS effective_status')
            ->selectRaw(FollowUpQuery::DAY_CHOICE.' AS day_choice')
            ->selectRaw(FollowUpQuery::FOLLOWUP_REQUESTED.' AS followup_requested')
            ->selectRaw(FollowUpQuery::COMMENTS_COUNT.' AS comments_count')
            ->get()->keyBy('id');

        $passages = Passage::query()->whereKey($ids)
            ->with(['event', 'company', 'learner.user' => fn ($q) => $q->withTrashed(), 'learner.campus', 'learner.schoolClass.filiere'])
            ->get()->keyBy('id');
        $recruiters = CompanyRecruiter::query()->whereKey($base->pluck('recruiter_id')->filter()->unique()->all())->get()->keyBy('id');
        $types = OpportunityType::query()->whereKey($base->pluck('opportunity_type_id')
            ->merge($base->pluck('evaluation_opportunity_id'))->filter()->unique()->values()->all())->get()->keyBy('id');
        $lastComments = PassageFollowUpComment::query()->whereIn('id', DB::table('passage_follow_up_comments')
            ->whereIn('passage_id', $ids)->groupBy('passage_id')->selectRaw('MAX(id)'))->get()->keyBy('passage_id');

        $rows = [];
        foreach ($ids as $id) {
            $b = $base->get($id);
            $passage = $passages->get($id);
            if ($b === null || $passage === null) {
                continue;
            }
            $learner = $passage->learner;
            $recruiter = $b->recruiter_id === null ? null : $recruiters->get((int) $b->recruiter_id);
            $requested = (bool) $b->followup_requested;
            $type = $b->opportunity_type_id === null ? null : $types->get((int) $b->opportunity_type_id);
            $chosen = $b->evaluation_opportunity_id === null ? null : $types->get((int) $b->evaluation_opportunity_id);
            $last = $lastComments->get($id);
            $rows[] = [
                'id' => $passage->id,
                'event' => ['id' => $passage->event_id, 'name' => $passage->event->fullName()],
                'started_at' => $passage->started_at->toIso8601String(),
                'start_time_known' => $passage->start_time_known,
                'cancelled' => $passage->status === Passage::CANCELLED,
                'cancelled_by_admin' => $passage->cancelled_by_admin,
                'admin_mention' => $passage->adminMention(),
                'learner' => [
                    'id' => $learner->id, 'first_name' => $learner->user->first_name, 'last_name' => $learner->user->last_name,
                    'filiere' => $learner->schoolClass->filiere->displayLabel(), 'campus' => $learner->campus->displayLabel(),
                ],
                'company' => ['id' => $passage->company_id, 'name' => $passage->company->name],
                'day_choice' => ['value' => (string) $b->day_choice, 'label' => FollowUpFilters::dayChoiceLabel((string) $b->day_choice)],
                // Entretien complémentaire (décisions 13 et 15) : le recruteur est FACULTATIF ; sans lui, contact de
                // l'entreprise s'il existe ; aucun nom de personne déduit. Même contact si le recruteur n'a ni e-mail ni
                // téléphone (T-67).
                'followup' => [
                    'requested' => $requested,
                    'recruiter' => $requested && $recruiter !== null ? [
                        'name' => $recruiter->name, 'job_title' => $recruiter->job_title, 'email' => $recruiter->email, 'phone' => $recruiter->phone,
                    ] : null,
                    'company_contact' => $requested && $recruiter?->email === null && $recruiter?->phone === null && ($passage->company->contact_name !== null || $passage->company->contact_email !== null)
                        ? ['name' => $passage->company->contact_name, 'email' => $passage->company->contact_email] : null,
                ],
                'status' => ['value' => (string) $b->effective_status, 'label' => PassageFollowUp::STATUSES[(string) $b->effective_status] ?? (string) $b->effective_status],
                'opportunity_type' => $type === null ? null : ['id' => $type->id, 'label' => $type->label, 'active' => (bool) $type->active],
                // Opportunité envisagée par l'entreprise le jour J (T-65), distincte du type final.
                'opportunity' => $chosen === null ? null : Evaluation::formatOpportunity($chosen->label, $chosen->isOther(), $b->opportunity_other),
                'revision' => (int) ($b->revision ?? 0),
                'status_updated_at' => $b->follow_up_updated_at === null ? null : CarbonImmutable::parse($b->follow_up_updated_at)->toIso8601String(),
                'comments' => [
                    'count' => (int) $b->comments_count,
                    'last' => $last === null ? null : [
                        'excerpt' => mb_strlen($last->body) > self::EXCERPT ? mb_substr($last->body, 0, self::EXCERPT).'…' : $last->body,
                        'author' => $last->author_label, 'created_at' => $last->created_at->toIso8601String(),
                    ],
                ],
            ];
        }

        return $rows;
    }

    private static function sorted(Builder $q, string $sort, string $direction): Builder
    {
        $dir = $direction === 'asc' ? 'asc' : 'desc';
        match ($sort) {
            'learner' => $q->join('learners as sl', 'sl.id', '=', 'p.learner_id')->join('users as su', 'su.id', '=', 'sl.user_id')
                ->orderBy('su.last_name', $dir)->orderBy('su.first_name', $dir),
            'company' => $q->join('companies as sc', 'sc.id', '=', 'p.company_id')->orderBy('sc.name', $dir),
            'status' => $q->orderByRaw(FollowUpQuery::EFFECTIVE_STATUS.' '.$dir),
            default => $q->orderBy('p.started_at', $dir),
        };

        return $q->orderBy('p.id', $dir)->select('p.id');
    }
}
