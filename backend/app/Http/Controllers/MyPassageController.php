<?php

namespace App\Http\Controllers;

use App\Http\Resources\PassageResource;
use App\Models\Passage;
use App\Models\User;
use App\Services\Passages\PassageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Passages de l'entreprise connectée (ENT-04, plan T-30 v1.3, § 2.4). L'entreprise et l'événement sont
 * TOUJOURS déduits du compte ; tout autre champ reçu (`company_id`, `event_id`, heures, statut…) est ignoré.
 */
class MyPassageController extends Controller
{
    public function __construct(private readonly PassageService $passages) {}

    /** Démarrer : 201 (créé) ou 200 (tentative reprise, ou double soumission rendue). */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'learner_id' => ['required', 'integer', 'min:1'],
            'attempt_id' => ['required', 'uuid'],
            'new_meeting' => ['sometimes', 'boolean'],
        ]);

        $result = $this->passages->start(
            $this->actor($request),
            (int) $data['learner_id'],
            strtolower((string) $data['attempt_id']),
            (bool) ($data['new_meeting'] ?? false),
        );

        return $this->present($request, $result['passage'], $result['created'] ? 201 : 200);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        // Une transaction, donc un seul instantané : jamais l'apprenant d'avant une correction avec l'évaluation d'après (T-43).
        return DB::transaction(fn () => $this->present($request, $this->passages->find($this->actor($request), $id)));
    }

    public function finish(Request $request, int $id): JsonResponse
    {
        return $this->present($request, $this->passages->finish($this->actor($request), $id, $this->shownLearner($request)));
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        return $this->present($request, $this->passages->cancel($this->actor($request), $id, $this->shownLearner($request)));
    }

    /** Apprenant affiché (T-43) ; absent des pages ouvertes avant la mise à jour. */
    private function shownLearner(Request $request): ?int
    {
        $shown = $request->validate(['shown_learner_id' => ['sometimes', 'integer', 'min:1']])['shown_learner_id'] ?? null;

        return $shown === null ? null : (int) $shown;
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }

    private function present(Request $request, Passage $passage, int $status = 200): JsonResponse
    {
        return response()->json(['data' => (new PassageResource($passage))->resolve($request)], $status);
    }
}
