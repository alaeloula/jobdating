<?php

namespace App\Http\Controllers;

use App\Http\Resources\EvaluationResource;
use App\Models\User;
use App\Services\Companies\CompanyLearnerScope;
use App\Services\Evaluations\EvaluationForm;
use App\Services\Evaluations\EvaluationService;
use App\Services\Evaluations\RecruiterService;
use App\Services\Evaluations\RecruiterView;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Grille d'évaluation et recruteurs de l'entreprise connectée (ENT-05, plan T-31 v1.2, § 2.5). L'entreprise
 * et l'événement sont TOUJOURS déduits du compte ; tout autre champ reçu est ignoré.
 */
class MyEvaluationController extends Controller
{
    public function __construct(
        private readonly EvaluationService $evaluations,
        private readonly RecruiterService $recruiters,
        private readonly CompanyLearnerScope $scope,
    ) {}

    /** Sauvegarde automatique d'une ou plusieurs rubriques (valeurs absolues). */
    public function save(Request $request, int $id): JsonResponse
    {
        $form = EvaluationForm::validated($request);
        // Apprenant affiché (T-43) : absent des pages ouvertes avant la mise à jour.
        $shown = $request->validate(['shown_learner_id' => ['sometimes', 'integer', 'min:1']])['shown_learner_id'] ?? null;
        $result = $this->evaluations->save($this->actor($request), $id, $form['save_id'], $form['changes'], $shown === null ? null : (int) $shown);
        $evaluation = $result['evaluation'];

        return response()->json([
            'data' => $evaluation === null ? null : (new EvaluationResource($evaluation))->resolve($request),
            'saved_at' => now()->toIso8601String(),
            'replayed' => $result['replayed'],
        ]);
    }

    /** Valeurs proposées : référentiels ACTIFS (ordre CME), recruteurs de l'entreprise, dernier recruteur choisi. */
    public function options(Request $request): JsonResponse
    {
        $company = $this->scope->company($this->actor($request));
        abort_if($company === null, 403);
        abort_if($this->scope->context($company) === null, 404);

        return response()->json(['data' => EvaluationForm::options($company)]);
    }

    public function addRecruiter(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:150'],
            'email' => ['nullable', 'string', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'job_title' => ['nullable', 'string', 'max:150'],
        ]);
        $recruiter = $this->recruiters->create($this->actor($request), $data);

        return response()->json(['data' => RecruiterView::of($recruiter)], 201);
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
