<?php

namespace App\Http\Controllers;

use App\Models\Event;
use App\Models\User;
use App\Services\Events\ProgramService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Programme de l'événement (ADM-08, T-15). Lecture : administrateur, CME et Direction (`program.view`
 * ET l'un de ces rôles : la permission appartient aux cinq rôles, revue du plan, constat 1). Gestion :
 * `program.manage` (administrateur, CME). L'entreprise et l'apprenant lisent le programme du courant
 * dans leurs réponses `/me/...`, jamais ici.
 */
class EventProgramController extends Controller
{
    public function __construct(private readonly ProgramService $program) {}

    public function index(int $id): JsonResponse
    {
        return response()->json(['data' => $this->view(Event::query()->findOrFail($id))]);
    }

    /** Événement courant et son programme (page « Programme » de la CME et de la Direction), ou null. */
    public function current(): JsonResponse
    {
        $event = Event::query()->current()->first();

        return response()->json(['data' => $event === null ? null : $this->view($event)]);
    }

    public function store(Request $request, int $id): JsonResponse
    {
        $event = Event::query()->findOrFail($id);
        $data = $request->validate($this->rules(true), $this->messages());
        $item = $this->program->create($event, $data, $this->actor($request));

        return response()->json(['data' => $item->toProgramArray()], 201);
    }

    public function update(Request $request, int $id, int $item): JsonResponse
    {
        $event = Event::query()->findOrFail($id);
        $data = $request->validate($this->rules(false), $this->messages());

        return response()->json(['data' => $this->program->update($event, $item, $data, $this->actor($request))->toProgramArray()]);
    }

    public function destroy(Request $request, int $id, int $item): JsonResponse
    {
        $this->program->delete(Event::query()->findOrFail($id), $item, $this->actor($request));

        return response()->json(null, 204);
    }

    /**
     * @return array{event: array<string, mixed>, items: list<array<string, mixed>>}
     */
    private function view(Event $event): array
    {
        return [
            'event' => [
                'id' => $event->id,
                'name' => $event->fullName(),
                'date' => $event->date->toDateString(),
                'location' => $event->location,
                'status' => $event->status(),
                'is_current' => $event->is_current,
                'archived' => $event->isArchived(),
            ],
            'items' => $this->program->forEvent($event->id),
        ];
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }

    /**
     * Heures « HH:MM » strictes (00:00 à 23:59, sans secondes). `event_id` n'est jamais lu dans le corps.
     *
     * @return array<string, mixed>
     */
    private function rules(bool $creating): array
    {
        $required = $creating ? 'required' : 'sometimes';

        return [
            'starts_at' => [$required, 'string', 'date_format:H:i'],
            'ends_at' => [$required, 'string', 'date_format:H:i'],
            'label' => [$required, 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:1000'],
            'room' => ['nullable', 'string', 'max:150'],
            'speakers' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    private function messages(): array
    {
        return [
            'required' => 'Ce champ est obligatoire.',
            'string' => 'Valeur invalide.',
            'max' => 'Ce champ est trop long.',
            'date_format' => 'Heure invalide (format HH:MM).',
        ];
    }
}
