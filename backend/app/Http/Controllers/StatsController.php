<?php

namespace App\Http\Controllers;

use App\Http\Requests\StatsRequest;
use App\Models\Event;
use App\Services\Stats\StatsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Statistiques (STAT-01 à 04 ; plan T-60 v1.2, § 2.3). Administrateur et CME (rôle ET permission vérifiés
 * par la route ; Direction : T-62). Lecture seule ; chaque réponse rappelle les filtres appliqués (RG-FIL-05).
 */
class StatsController extends Controller
{
    public const OPTIONS_LIMIT = 20;

    public function __construct(private readonly StatsService $stats) {}

    public function overview(StatsRequest $request): JsonResponse
    {
        $filters = $request->filters();

        return response()->json(['filters' => $filters->summary(), 'event_ids' => $filters->eventIds] + $this->stats->overview($filters));
    }

    public function companies(StatsRequest $request): JsonResponse
    {
        $request->validate(['sort' => ['nullable', Rule::in(StatsService::COMPANY_SORTS)]], ['sort.in' => 'Tri non autorisé.']);
        $filters = $request->filters();
        $result = $this->stats->byCompany($filters, (string) $request->input('sort', 'passages'), (string) $request->input('direction', 'desc'));

        return response()->json(['filters' => $filters->summary(), 'event_ids' => $filters->eventIds] + $result);
    }

    /** Volet d'une entreprise : apprenants rencontrés et passages correspondants (demande du 07/12). */
    public function company(StatsRequest $request, int $id): JsonResponse
    {
        $detail = $this->stats->company($id, $request->filters());
        abort_if($detail === null, 404, 'Entreprise introuvable dans la sélection.');

        return response()->json($detail);
    }

    public function learners(StatsRequest $request): JsonResponse
    {
        $request->validate(['sort' => ['nullable', Rule::in(StatsService::LEARNER_SORTS)]], ['sort.in' => 'Tri non autorisé.']);
        $filters = $request->filters();
        $selection = $this->stats->byLearner($filters, (string) $request->input('sort', 'name'), (string) $request->input('direction', 'asc'));

        return response()->json([
            'filters' => $filters->summary(),
            'event_ids' => $filters->eventIds,
            'quick' => $filters->quick,
            'quick_counts' => $selection->quickCounts(),
            'sort' => $selection->sort,
            'direction' => $selection->direction,
        ] + $selection->page((int) $request->input('page', 1)));
    }

    public function learner(StatsRequest $request, int $id): JsonResponse
    {
        $detail = $this->stats->learner($id, $request->filters());
        abort_if($detail === null, 404, 'Apprenant introuvable dans la sélection.');

        return response()->json($detail);
    }

    /** Listes des filtres : événements (non archivés en tête), entreprises participantes, référentiels. */
    public function options(): JsonResponse
    {
        $events = Event::query()->orderByRaw('archived_at IS NOT NULL')->orderByDesc('date')->get()
            ->map(fn (Event $e) => ['id' => $e->id, 'label' => $e->fullName(), 'date' => $e->date->toDateString(),
                'current' => $e->current_marker !== null, 'archived' => $e->isArchived()])->all();

        $companies = DB::table('companies as co')
            ->whereExists(fn ($s) => $s->selectRaw('1')->from('event_companies as ec')->whereColumn('ec.company_id', 'co.id'))
            ->orderBy('co.name')->orderBy('co.id')->get(['co.id', 'co.name'])
            ->map(fn (object $c) => ['id' => (int) $c->id, 'label' => (string) $c->name])->all();

        $list = fn (string $table, string $label, string $order) => DB::table($table)->orderBy($order)->orderBy('id')->get(['id', $label])
            ->map(fn (object $r) => ['id' => (int) $r->id, 'label' => (string) $r->{$label}])->all();

        return response()->json([
            'events' => $events,
            'companies' => $companies,
            'filieres' => DB::table('filieres')->orderBy('code')->get(['id', 'code', 'label'])
                ->map(fn (object $f) => ['id' => (int) $f->id, 'label' => $f->code.' – '.$f->label])->all(),
            'campuses' => $list('campuses', 'name', 'name'),
            'classes' => $list('classes', 'name', 'name'),
            'opportunities' => $list('opportunity_types', 'label', 'position'),
        ]);
    }

    /**
     * Recherche d'apprenants (20 au plus) parmi les inscrits aux événements choisis, réduite par les filtres
     * filière, campus et classe (demande du 07/12). Libellés des identifiants déjà choisis (`ids[]`) renvoyés
     * même hors de ces critères : une sélection n'est jamais perdue à l'affichage.
     */
    public function learnerOptions(StatsRequest $request): JsonResponse
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'ids' => ['nullable', 'array', 'max:'.StatsRequest::MAX_VALUES],
            'ids.*' => ['integer', 'min:1'],
        ]);

        $base = fn () => DB::table('learners as l')->join('users as u', 'u.id', '=', 'l.user_id')->select(['l.id', 'u.first_name', 'u.last_name']);
        $map = fn (object $r) => ['id' => (int) $r->id, 'label' => trim($r->last_name.' '.$r->first_name)];

        $search = trim((string) ($data['search'] ?? ''));
        $results = $this->stats->learnerPopulation($request->filters()->withoutLearners())
            ->join('users as u', 'u.id', '=', 'l.user_id')->select(['l.id', 'u.first_name', 'u.last_name']);
        if ($search !== '') {
            $like = '%'.addcslashes($search, '%_\\').'%';
            $results->where(fn ($w) => $w->where('u.first_name', 'like', $like)->orWhere('u.last_name', 'like', $like)
                ->orWhereRaw("CONCAT(u.first_name, ' ', u.last_name) LIKE ?", [$like])
                ->orWhereRaw("CONCAT(u.last_name, ' ', u.first_name) LIKE ?", [$like]));
        }
        $results = $results->orderBy('u.last_name')->orderBy('u.first_name')->orderBy('l.id')->limit(self::OPTIONS_LIMIT)->get()->map($map)->all();

        $ids = array_map('intval', $data['ids'] ?? []);
        $selected = $ids === [] ? [] : $base()->whereIn('l.id', $ids)->get()->map($map)->all();

        return response()->json(['data' => $results, 'selected' => $selected]);
    }
}
