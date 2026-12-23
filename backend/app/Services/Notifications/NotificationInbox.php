<?php

namespace App\Services\Notifications;

use App\Enums\Role;
use App\Models\Event;
use App\Models\NotificationMessage;
use App\Models\NotificationRecipient;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/** Notifications reçues par un compte et messages envoyés (RG-NOT-02, T-41). */
class NotificationInbox
{
    public const PER_PAGE = 20;

    public function unread(User $user): int
    {
        return $this->mine($user)->whereNull('read_at')->count();
    }

    /**
     * Page suivante par `before` (dernier numéro affiché) : un message arrivé entre-temps ne décale rien.
     *
     * @return array{data: list<array<string, mixed>>, next_before: int|null}
     */
    public function received(User $user, ?int $before): array
    {
        $rows = $this->mine($user)->with('message')->when($before !== null, fn (Builder $q) => $q->where('id', '<', $before))
            ->orderByDesc('id')->limit(self::PER_PAGE + 1)->get();
        $page = $rows->take(self::PER_PAGE);

        return [
            'data' => array_values($page->map(fn (NotificationRecipient $n) => [
                'id' => $n->id,
                'type' => $n->message->type->value,
                'title' => $n->message->title,
                'body' => $n->message->body,
                'sender' => $n->message->sender_label,
                'link' => $n->message->link?->value,
                'event_id' => $n->message->link === null ? null : $n->message->event_id,
                'sent_at' => $n->message->created_at->toIso8601String(),
                'read' => $n->read_at !== null,
            ])->all()),
            'next_before' => $rows->count() > self::PER_PAGE ? $page->last()?->id : null,
        ];
    }

    /** Notification d'un autre compte : introuvable (404). */
    public function markRead(User $user, int $id): void
    {
        $notification = $this->mine($user)->whereKey($id)->firstOrFail();
        if ($notification->read_at === null) {
            $notification->forceFill(['read_at' => now()])->save();
        }
    }

    /** Jusqu'à la plus récente AFFICHÉE : un message arrivé entre-temps reste non lu. */
    public function markAllRead(User $user, int $upTo): void
    {
        $this->mine($user)->whereNull('read_at')->where('id', '<=', $upTo)->update(['read_at' => now()]);
    }

    /**
     * Messages envoyés par l'administrateur et la CME ; jamais ceux des entreprises, adressés à la CME seule.
     *
     * @return array{data: list<array<string, mixed>>, next_before: int|null}
     */
    public function sent(?int $before): array
    {
        $rows = NotificationMessage::query()->whereIn('sender_role', [Role::Administrateur->value, Role::Cme->value])
            ->when($before !== null, fn (Builder $q) => $q->where('id', '<', $before))
            ->orderByDesc('id')->limit(self::PER_PAGE + 1)->get();
        $page = $rows->take(self::PER_PAGE);

        return [
            'data' => array_values($page->map(fn (NotificationMessage $m) => [
                'id' => $m->id,
                'type' => $m->type->value,
                'title' => $m->title,
                'body' => $m->body,
                'sender' => $m->sender_label,
                'target' => $m->target->value,
                'target_role' => $m->target_role?->value,
                'target_list' => $m->target_filter === null ? null : explode(':', $m->target_filter)[0],
                'recipients_count' => $m->recipients_count,
                'sent_at' => $m->created_at->toIso8601String(),
            ])->all()),
            'next_before' => $rows->count() > self::PER_PAGE ? $page->last()?->id : null,
        ];
    }

    /** @return array{id: int, name: string}|null */
    public function currentEvent(): ?array
    {
        $event = Event::query()->current()->first();

        return $event === null ? null : ['id' => $event->id, 'name' => $event->fullName()];
    }

    /** @return Builder<NotificationRecipient> */
    private function mine(User $user): Builder
    {
        return NotificationRecipient::query()->where('user_id', $user->id);
    }
}
