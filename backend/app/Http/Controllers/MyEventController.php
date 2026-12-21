<?php

namespace App\Http\Controllers;

use App\Enums\Role;
use App\Models\Company;
use App\Models\Learner;
use App\Models\User;
use App\Services\Events\EventParticipationService;
use App\Services\Events\ProgramService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Événement du compte connecté (ENT-01, APP-00, décisions 10 et 12 du 23/11) : toujours l'événement
 * COURANT et toujours le propriétaire du compte. Aucun identifiant reçu n'est utilisé (RG-ACC-02).
 */
class MyEventController extends Controller
{
    public function __construct(
        private readonly EventParticipationService $participation,
        private readonly ProgramService $program,
    ) {}

    public function company(Request $request): JsonResponse
    {
        $user = $this->actor($request);
        abort_unless($user->currentRole() === Role::Entreprise, 403);
        $company = Company::query()->where('user_id', $user->getKey())->firstOrFail();

        $view = $this->participation->companyView($company);
        // Programme (T-15) ajouté ICI, après la vérification de participation au courant : `companyView`
        // est aussi le contexte de la fiche de connexion, son contrat reste inchangé.
        if ($view !== null) {
            $view['program'] = $this->program->forEvent($view['id']);
        }

        return response()->json(['data' => $view]);
    }

    public function learner(Request $request): JsonResponse
    {
        $user = $this->actor($request);
        abort_unless($user->currentRole() === Role::Apprenant, 403);
        $learner = Learner::query()->where('user_id', $user->getKey())->first();

        $view = $learner === null ? null : $this->participation->learnerView($learner);
        // Programme (T-15) : seulement après la vérification d'inscription au courant.
        if ($view !== null) {
            $view['program'] = $this->program->forEvent((int) $view['event']['id']);
        }

        return response()->json(['data' => $view]);
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
