<?php

namespace App\Http\Controllers;

use App\Enums\Role;
use App\Models\Learner;
use App\Models\User;
use App\Services\Passages\LearnerPassageList;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * « Mes passages » de l'apprenant connecté (APP-02, T-40b). L'apprenant est TOUJOURS celui du compte : aucun
 * identifiant reçu n'est lu (RG-ACC-02, RG-ACC-04). Réponse en liste blanche (service), sans aucune donnée
 * d'évaluation (RG-EVA-04, PC-12).
 */
class MyLearnerPassageController extends Controller
{
    public function __construct(private readonly LearnerPassageList $passages) {}

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->currentRole() === Role::Apprenant, 403);
        $learner = Learner::query()->where('user_id', $user->getKey())->first();

        return response()->json(['data' => $this->passages->forLearner($learner)]);
    }
}
