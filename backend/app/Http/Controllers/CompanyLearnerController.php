<?php

namespace App\Http\Controllers;

use App\Http\Resources\CompanyLearnerResource;
use App\Http\Resources\CompanyLearnerSheetResource;
use App\Models\Company;
use App\Models\Event;
use App\Models\Learner;
use App\Models\User;
use App\Services\Companies\CompanyLearnerDirectory;
use App\Services\Companies\CompanyLearnerScope;
use App\Services\Passages\CompanyMeetings;
use App\Services\Passages\PassageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * « Apprenants » de l'espace entreprise (ENT-02, plan T-23 v1.1). Seuls les paramètres validés sont
 * transmis au service ; tout autre paramètre (`event_id`, `company_id`, `status`…) est ignoré.
 */
class CompanyLearnerController extends Controller
{
    public function __construct(private readonly CompanyLearnerDirectory $directory, private readonly CompanyLearnerScope $scope) {}

    /**
     * Fiche d'un apprenant (ENT-03, plan T-24 v1.1). Inexistant ou hors périmètre : MÊME 404 générique
     * (décision 5) ; compte sans fiche entreprise : 403 (comme la liste).
     */
    public function show(Request $request, int $id): JsonResponse
    {
        /** @var User $viewer */
        $viewer = $request->user();
        abort_if($this->scope->company($viewer) === null, 403);

        $learner = Learner::query()->with([
            'user', 'campus', 'promotion', 'schoolClass.filiere', 'cv',
            'competences' => fn ($q) => $q->where('competences.active', true),
        ])->find($id);
        abort_if($learner === null || ! $this->scope->includes($viewer, $learner), 404);

        // Rencontres de CETTE entreprise (T-30) : nombre, dernière, et démarrage possible (jour J).
        /** @var Company $company */
        $company = $this->scope->company($viewer);
        /** @var Event $event */
        $event = Event::query()->current()->firstOrFail();
        $learner->loadCount(['passages as meetings' => CompanyMeetings::constraint($event->id, $company->id)]);

        return response()->json(['data' => (new CompanyLearnerSheetResource($learner))->resolve($request) + [
            'last_meeting' => CompanyMeetings::last($event->id, $company->id, $learner->id),
            'can_start' => PassageService::isOpen($event),
        ]]);
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'cv' => ['nullable', Rule::in(['with'])],
            'filiere_id' => ['nullable', 'integer'],
            'campus_id' => ['nullable', 'integer'],
            'class_id' => ['nullable', 'integer'],
            'promotion_id' => ['nullable', 'integer'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $filters = [];
        $search = trim((string) ($data['search'] ?? ''));
        if ($search !== '') {
            $filters['search'] = $search;
        }
        if (($data['cv'] ?? null) === 'with') {
            $filters['cv'] = 'with';
        }
        foreach (['filiere_id', 'campus_id', 'class_id', 'promotion_id'] as $key) {
            if (isset($data[$key])) {
                $filters[$key] = (int) $data[$key];
            }
        }

        /** @var User $viewer */
        $viewer = $request->user();
        $result = $this->directory->list($viewer, $filters, (int) ($data['page'] ?? 1));

        if ($result['state'] === 'not_participating') {
            return response()->json(['state' => 'not_participating', 'event' => null, 'placement' => null, 'data' => [], 'meta' => null]);
        }

        $context = $result['context'];
        $page = $result['page'];

        return response()->json([
            'state' => 'open',
            'event' => ['id' => $context['id'], 'name' => $context['name'], 'date' => $context['date'], 'location' => $context['location']],
            'placement' => ['floor' => $context['floor'], 'table_label' => $context['table_label']],
            'data' => CompanyLearnerResource::collection($page->getCollection())->resolve($request),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }
}
