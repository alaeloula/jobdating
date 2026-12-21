<?php

namespace App\Http\Controllers;

use App\Http\Requests\FollowUpRequest;
use App\Models\PassageFollowUp;
use App\Models\PassageFollowUpComment;
use App\Models\User;
use App\Services\Exports\ExportOutdated;
use App\Services\Exports\ExportRunner;
use App\Services\Exports\FollowUpExport;
use App\Services\FollowUps\FollowUpCommentService;
use App\Services\FollowUps\FollowUpService;
use App\Services\FollowUps\FollowUpStatusService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * Suivi des passages par l'équipe CME (T-44 ; plan v1.2). Lecture : administrateur, CME, Direction
 * (`follow_up.view`) ; statut et commentaires : administrateur et CME (`follow_up.manage`) ; jamais
 * l'entreprise ni l'apprenant. Rôles et permissions vérifiés par les routes.
 */
class FollowUpController extends Controller
{
    public function __construct(private readonly FollowUpService $followUps) {}

    public function index(FollowUpRequest $request): JsonResponse
    {
        $filters = $request->filters();
        $data = $request->validated();
        $sort = (string) ($data['sort'] ?? 'date');
        $direction = (string) ($data['direction'] ?? ($sort === 'date' ? 'desc' : 'asc'));

        return response()->json([
            'filters' => $filters->summary(),
            'event_ids' => $filters->eventIds,
            'counters' => $this->followUps->counters($filters),
            'banner' => $this->followUps->banner($filters->eventIds),
            ...$this->followUps->list($filters, $sort, $direction, (int) ($data['page'] ?? 1)),
        ]);
    }

    public function options(): JsonResponse
    {
        return response()->json([
            ...$this->followUps->options(),
            'statuses' => array_map(fn (string $v, string $l) => ['value' => $v, 'label' => $l], array_keys(PassageFollowUp::STATUSES), PassageFollowUp::STATUSES),
        ]);
    }

    public function show(Request $request, int $passage): JsonResponse
    {
        $detail = $this->followUps->detail($passage, $this->user($request));
        abort_if($detail === null, 404, 'Passage introuvable.');

        return response()->json(['data' => $detail]);
    }

    /** Changement de statut (décision 12) : révision ET statut affichés exigés ; 409 si le suivi a changé. */
    public function status(Request $request, int $passage, FollowUpStatusService $service): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(PassageFollowUp::STATUSES))],
            'opportunity_type_id' => ['nullable', 'integer', 'min:1'],
            'expected_revision' => ['required', 'integer', 'min:0'],
            'expected_status' => ['required', Rule::in(array_keys(PassageFollowUp::STATUSES))],
        ], [
            'status.*' => 'Statut de suivi inconnu.',
            'opportunity_type_id.*' => 'Type final invalide.',
            'expected_revision.*' => 'Révision du suivi manquante ou invalide : rechargez le suivi.',
            'expected_status.*' => 'Statut affiché manquant ou invalide : rechargez le suivi.',
        ]);

        $service->change($passage, $data['status'], isset($data['opportunity_type_id']) ? (int) $data['opportunity_type_id'] : null,
            (int) $data['expected_revision'], $data['expected_status'], $this->user($request));

        return response()->json(['data' => $this->followUps->detail($passage, $this->user($request))]);
    }

    public function addComment(Request $request, int $passage, FollowUpCommentService $service): JsonResponse
    {
        $comment = $service->add($passage, $this->body($request), $this->user($request));

        return response()->json(['data' => FollowUpService::comment($comment, $this->user($request))], 201);
    }

    public function updateComment(Request $request, int $passage, int $comment, FollowUpCommentService $service): JsonResponse
    {
        $updated = $service->update($passage, $comment, $this->body($request), $this->user($request));

        return response()->json(['data' => FollowUpService::comment($updated, $this->user($request))]);
    }

    public function deleteComment(Request $request, int $passage, int $comment, FollowUpCommentService $service): Response
    {
        $service->delete($passage, $comment, $this->user($request));

        return response()->noContent();
    }

    /** Export (décision 10) : mêmes filtres et même tri que la liste ; administrateur, CME et Direction. */
    public function export(FollowUpRequest $request, ExportRunner $runner): Response
    {
        $data = $request->validate([
            'format' => ['required', Rule::in(['xlsx', 'csv'])],
            'current_event_id' => ExportOutdated::RULE,
        ], ['format.*' => 'Format d’export inconnu.', 'current_event_id.*' => 'Événement affiché invalide.']);
        $validated = $request->validated();
        $sort = (string) ($validated['sort'] ?? 'date');
        $direction = (string) ($validated['direction'] ?? ($sort === 'date' ? 'desc' : 'asc'));

        return $runner->download(
            new FollowUpExport($this->followUps, $validated, $data['format'], $sort, $direction, $data['current_event_id'] ?? null),
            $this->user($request), $request,
        );
    }

    /** Texte d'un commentaire : 1 à 2 000 caractères, espaces de début et de fin retirés (décision 6). */
    private function body(Request $request): string
    {
        $request->merge(['body' => is_string($request->input('body')) ? trim($request->input('body')) : $request->input('body')]);

        return (string) $request->validate(
            ['body' => ['required', 'string', 'max:'.PassageFollowUpComment::MAX_LENGTH]],
            ['body.required' => 'Écrivez un commentaire.', 'body.string' => 'Commentaire invalide.', 'body.max' => 'Le commentaire dépasse 2 000 caractères.'],
        )['body'];
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
