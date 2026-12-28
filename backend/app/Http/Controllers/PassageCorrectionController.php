<?php

namespace App\Http\Controllers;

use App\Http\Resources\EvaluationResource;
use App\Http\Resources\PassageCorrectionResource;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\User;
use App\Services\Evaluations\EvaluationForm;
use App\Services\Evaluations\EvaluationService;
use App\Services\Passages\PassageCorrectionService;
use App\Services\Stats\StatsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Régularisation des passages (ADM-10, T-43) : rôle ADMINISTRATEUR et permission vérifiés par les routes.
 * `shown_learner_id` accompagne chaque écriture sur un passage : c'est l'apprenant AFFICHÉ, refusé s'il a changé entre-temps.
 */
class PassageCorrectionController extends Controller
{
    private const SHOWN = ['required', 'integer', 'min:1'];

    public function __construct(
        private readonly PassageCorrectionService $corrections,
        private readonly EvaluationService $evaluations,
    ) {}

    /** Événements où un passage peut être ajouté ; avec `event_id`, ses entreprises et ses apprenants inscrits. */
    public function options(Request $request): JsonResponse
    {
        $data = $request->validate(['event_id' => ['sometimes', 'integer', 'min:1']]);
        $events = Event::query()->whereNull('archived_at')->where('date', '<=', Event::today())->orderByDesc('date')->orderByDesc('id')->get();
        $event = isset($data['event_id']) ? $events->firstWhere('id', (int) $data['event_id']) : null;
        abort_if(isset($data['event_id']) && $event === null, 404, 'Cet événement n’accepte pas de passage.');

        return response()->json(['data' => [
            'events' => $events->map(fn (Event $e) => ['id' => $e->id, 'name' => $e->fullName(), 'date' => $e->date->toDateString(), 'current' => $e->is_current])->values()->all(),
            'companies' => $event === null ? [] : EventCompany::query()->where('event_id', $event->id)
                ->with(['company.user' => fn ($q) => $q->withTrashed()])->get()
                ->map(fn (EventCompany $p) => ['id' => $p->company_id, 'name' => $p->company->name,
                    'account' => StatsService::accountState($p->company->user->deleted_at, $p->company->user->deactivated_at)])
                ->sortBy(fn (array $c) => mb_strtolower($c['name']))->values()->all(),
            'learners' => $event === null ? [] : PassageCorrectionService::enrolled($event->id)
                ->with(['user', 'campus', 'schoolClass.filiere'])->get()
                ->map(fn (Learner $l) => PassageCorrectionResource::learner($l))
                ->sortBy(fn (array $l) => mb_strtolower($l['last_name'].' '.$l['first_name']))->values()->all(),
        ]]);
    }

    /** 201 (créé) ou 200 (double envoi reconnu). */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'event_id' => ['required', 'integer', 'min:1'],
            'company_id' => ['required', 'integer', 'min:1'],
            'learner_id' => ['required', 'integer', 'min:1'],
            // Présence obligatoire : « heure inconnue » est un choix explicite (null), jamais un oubli.
            'time' => ['present', 'nullable', 'string', 'date_format:H:i'],
            'attempt_id' => ['required', 'uuid'],
            'confirmed_meetings' => ['sometimes', 'integer', 'min:0'],
        ], [
            'event_id.*' => 'Choisissez un événement.', 'company_id.*' => 'Choisissez une entreprise.', 'learner_id.*' => 'Choisissez un apprenant.',
            'time.*' => 'Indiquez une heure valide, ou cochez « Je ne connais pas l’heure ».',
        ]);
        $result = $this->corrections->create($this->actor($request), (int) $data['event_id'], (int) $data['company_id'], (int) $data['learner_id'],
            $data['time'], strtolower((string) $data['attempt_id']), (int) ($data['confirmed_meetings'] ?? 0));

        return $this->present($request, $result['passage'], $result['created'] ? 201 : 200);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        // Une transaction, donc un seul instantané : passage, apprenant et évaluation du même état.
        return DB::transaction(function () use ($request, $id): JsonResponse {
            $passage = Passage::query()->find($id);
            abort_if($passage === null, 404, 'Passage introuvable.');

            return $this->present($request, $passage);
        });
    }

    public function evaluation(Request $request, int $id): JsonResponse
    {
        $shown = (int) $request->validate(['shown_learner_id' => self::SHOWN])['shown_learner_id'];
        $form = EvaluationForm::validated($request);
        $result = $this->evaluations->saveAsAdmin($this->actor($request), $id, $form['save_id'], $form['changes'], $shown);
        $evaluation = $result['evaluation'];

        return response()->json([
            'data' => $evaluation === null ? null : (new EvaluationResource($evaluation))->resolve($request),
            'saved_at' => now()->toIso8601String(),
            'replayed' => $result['replayed'],
        ]);
    }

    public function finish(Request $request, int $id): JsonResponse
    {
        $shown = (int) $request->validate(['shown_learner_id' => self::SHOWN])['shown_learner_id'];

        return $this->present($request, $this->corrections->finish($this->actor($request), $id, $shown));
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $shown = (int) $request->validate(['shown_learner_id' => self::SHOWN])['shown_learner_id'];

        return $this->present($request, $this->corrections->cancel($this->actor($request), $id, $shown));
    }

    public function learner(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'shown_learner_id' => self::SHOWN,
            // Dernier changement connu de l'écran (null : aucun) : une demande tardive ne défait pas une correction.
            'shown_learner_changed_at' => ['present', 'nullable', 'date'],
            'new_learner_id' => ['required', 'integer', 'min:1'],
            'confirmed_meetings' => ['sometimes', 'integer', 'min:0'],
        ], ['new_learner_id.*' => 'Choisissez un apprenant.']);

        return $this->present($request, $this->corrections->changeLearner($this->actor($request), $id,
            (int) $data['shown_learner_id'], $data['shown_learner_changed_at'], (int) $data['new_learner_id'], (int) ($data['confirmed_meetings'] ?? 0)));
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }

    private function present(Request $request, Passage $passage, int $status = 200): JsonResponse
    {
        return response()->json(['data' => (new PassageCorrectionResource($passage))->resolve($request)], $status);
    }
}
