<?php

namespace App\Http\Controllers;

use App\Enums\AlertList;
use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Enums\Role;
use App\Models\NotificationMessage;
use App\Models\User;
use App\Services\Alerts\AlertAudience;
use App\Services\Notifications\NotificationInbox;
use App\Services\Notifications\NotificationSender;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/** Notifications internes (NOTIF-01, T-41). Droits d'envoi vérifiés par les routes ; cibles, par le service. */
class NotificationController extends Controller
{
    public function __construct(private readonly NotificationInbox $inbox, private readonly NotificationSender $sender) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json($this->inbox->received($this->user($request), $this->before($request)));
    }

    public function unreadCount(Request $request): JsonResponse
    {
        return response()->json(['unread' => $this->inbox->unread($this->user($request))]);
    }

    public function read(Request $request, int $notification): Response
    {
        $this->inbox->markRead($this->user($request), $notification);

        return response()->noContent();
    }

    public function readAll(Request $request): Response
    {
        $data = $request->validate(['up_to' => ['required', 'integer', 'min:1']]);
        $this->inbox->markAllRead($this->user($request), (int) $data['up_to']);

        return response()->noContent();
    }

    public function sent(Request $request): JsonResponse
    {
        return response()->json($this->inbox->sent($this->before($request)));
    }

    /** Événement courant, pour les cibles « participants » et « apprenants inscrits ». */
    public function options(): JsonResponse
    {
        return response()->json(['event' => $this->inbox->currentEvent()]);
    }

    public function recipientsCount(Request $request): JsonResponse
    {
        $data = $request->validate($this->targetRules(), $this->messages());

        return response()->json(['count' => $this->sender->count($this->user($request), ...$this->target($data))]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'attempt_id' => ['required', 'uuid'],
            'type' => ['required', Rule::enum(NotificationType::class)],
            'title' => ['required', 'string', 'max:'.NotificationMessage::TITLE_MAX],
            'body' => ['required', 'string', 'max:'.NotificationMessage::BODY_MAX],
        ] + $this->targetRules(), $this->messages());

        [$message, $created] = $this->sender->send(
            $this->user($request),
            strtolower((string) $data['attempt_id']),
            NotificationType::from($data['type']),
            $data['title'],
            // Retours à la ligne identiques quel que soit l'appareil : un renvoi reste reconnu.
            str_replace("\r\n", "\n", $data['body']),
            ...$this->target($data),
        );

        return response()->json(['data' => ['id' => $message->id, 'recipients_count' => $message->recipients_count]], $created ? 201 : 200);
    }

    /** @return array<string, list<mixed>> */
    private function targetRules(): array
    {
        return [
            'target' => ['required', Rule::enum(NotificationTarget::class)->except([NotificationTarget::Staff])],
            'target_role' => ['nullable', 'required_if:target,'.NotificationTarget::Role->value, Rule::enum(Role::class)],
            'event_id' => ['nullable', 'required_if:target,'.NotificationTarget::EventParticipants->value.','.NotificationTarget::EventLearners->value.','.NotificationTarget::AlertLearners->value, 'integer', 'min:1'],
            // Liste d'alerte (T-42), réduite par les filtres affichés à l'écran.
            'list' => ['nullable', 'required_if:target,'.NotificationTarget::AlertLearners->value, Rule::in([AlertList::NoPassage->value, AlertList::FewPassages->value])],
            ...AlertAudience::rules(),
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{target: NotificationTarget, targetRole: Role|null, eventId: int|null, audience: AlertAudience|null}
     */
    private function target(array $data): array
    {
        $target = NotificationTarget::from($data['target']);

        return [
            'target' => $target,
            'targetRole' => $target === NotificationTarget::Role ? Role::from($data['target_role']) : null,
            'eventId' => $target->needsEvent() ? (int) $data['event_id'] : null,
            'audience' => $target === NotificationTarget::AlertLearners ? AlertAudience::from($data) : null,
        ];
    }

    /** @return array<string, string> */
    private function messages(): array
    {
        return [
            'title.required' => 'Écrivez un titre.',
            'title.max' => 'Le titre ne peut pas dépasser '.NotificationMessage::TITLE_MAX.' caractères.',
            'body.required' => 'Écrivez un message.',
            'body.max' => 'Le message ne peut pas dépasser '.NotificationMessage::BODY_MAX.' caractères.',
            'target.required' => 'Choisissez les destinataires.',
            '*_ids.*' => 'Filtre invalide.',
            'list.*' => 'Choisissez une liste d’alerte autorisée.',
            'target_role.required_if' => 'Choisissez un rôle.',
            'event_id.required_if' => 'Aucun événement courant : choisissez d’autres destinataires.',
        ];
    }

    private function before(Request $request): ?int
    {
        $data = $request->validate(['before' => ['nullable', 'integer', 'min:1']]);

        return isset($data['before']) ? (int) $data['before'] : null;
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
