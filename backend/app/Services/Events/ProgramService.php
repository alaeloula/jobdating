<?php

namespace App\Services\Events;

use App\Enums\AuditAction;
use App\Models\Event;
use App\Models\EventProgramItem;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Programme de l'événement (ADM-08, plan T-15 v1.1, § 2.2). Indicatif : aucun lien avec les passages
 * ni les statistiques (RG-PRG-03).
 *
 * Chaque écriture (ajout, modification, suppression) suit le même ordre, dans une transaction : verrou de
 * la ligne de l'événement en premier, relecture de son état (archivé ?), puis du créneau rattaché ; les
 * règles RG-PRG-01 et 02 sont contrôlées sur les valeurs FUSIONNÉES avec le créneau relu après le verrou
 * (revue du plan, constat 2). Le journal est écrit dans la même transaction.
 */
class ProgramService
{
    private const ATTEMPTS = 3;

    /** Champs modifiables et leur nom dans le journal. */
    private const AUDIT_KEYS = [
        'starts_at' => 'debut',
        'ends_at' => 'fin',
        'label' => 'libelle',
        'description' => 'description',
        'room' => 'salle',
        'speakers' => 'intervenants',
    ];

    public function __construct(private readonly AuditLogger $audit) {}

    /**
     * Créneaux d'un événement, par heure de début (puis fin, puis identifiant : ordre stable).
     *
     * @return list<array{id: int, starts_at: string, ends_at: string, label: string, description: string|null, room: string|null, speakers: string|null}>
     */
    public function forEvent(int $eventId): array
    {
        return EventProgramItem::query()->where('event_id', $eventId)
            ->orderBy('starts_at')->orderBy('ends_at')->orderBy('id')->get()
            ->map(fn (EventProgramItem $item) => $item->toProgramArray())->values()->all();
    }

    /**
     * @param  array<string, mixed>  $data  champs validés ; `starts_at` et `ends_at` en « HH:MM »
     */
    public function create(Event $event, array $data, User $actor): EventProgramItem
    {
        return $this->guarded(fn () => DB::transaction(function () use ($event, $data, $actor): EventProgramItem {
            $locked = $this->lockWritable($event);
            $values = $this->normalize($data);
            $this->assertSlot($locked, $values['starts_at'], $values['ends_at'], null);

            $item = new EventProgramItem;
            $item->fill($values);
            $item->forceFill(['event_id' => $locked->id])->save();
            $this->audit->record(AuditAction::ProgramItemCreated, $locked, new: ['creneau' => $item->id] + $this->snapshot($item), actor: $actor);

            return $item;
        }, self::ATTEMPTS));
    }

    /**
     * Modification partielle : seuls les champs envoyés changent, contrôlés avec les autres valeurs relues.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(Event $event, int $itemId, array $data, User $actor): EventProgramItem
    {
        return $this->guarded(fn () => DB::transaction(function () use ($event, $itemId, $data, $actor): EventProgramItem {
            $locked = $this->lockWritable($event);
            $item = $this->lockItem($locked, $itemId);
            $before = $this->snapshot($item);

            $item->fill($this->normalize($data));
            $this->assertSlot($locked, (string) $item->starts_at, (string) $item->ends_at, $item->id);

            $after = $this->snapshot($item);
            $changed = array_keys(array_filter($after, fn ($value, $key) => $value !== $before[$key], ARRAY_FILTER_USE_BOTH));
            if ($changed !== []) {
                $item->save();
                $keep = array_flip($changed);
                $this->audit->record(
                    AuditAction::ProgramItemUpdated,
                    $locked,
                    ['creneau' => $item->id] + array_intersect_key($before, $keep),
                    ['creneau' => $item->id] + array_intersect_key($after, $keep),
                    actor: $actor,
                );
            }

            return $item;
        }, self::ATTEMPTS));
    }

    public function delete(Event $event, int $itemId, User $actor): void
    {
        $this->guarded(fn () => DB::transaction(function () use ($event, $itemId, $actor): void {
            $locked = $this->lockWritable($event);
            $item = $this->lockItem($locked, $itemId);

            $this->audit->record(AuditAction::ProgramItemDeleted, $locked, old: ['creneau' => $item->id] + $this->snapshot($item), actor: $actor);
            $item->delete();
        }, self::ATTEMPTS));
    }

    // ------------------------------------------------------------------ Règles

    /**
     * RG-PRG-02 (fin après début) puis RG-PRG-01 (aucun chevauchement dans le même événement). Deux
     * créneaux qui se touchent (12:30–12:45 puis 12:45–14:15) sont permis : seul un intervalle commun de
     * durée non nulle est refusé. Lu APRÈS le verrou de l'événement : deux écritures ne se croisent pas.
     */
    private function assertSlot(Event $event, string $start, string $end, ?int $exceptId): void
    {
        $start = substr($start, 0, 5);
        $end = substr($end, 0, 5);
        if ($end <= $start) {
            throw ValidationException::withMessages(['ends_at' => 'L’heure de fin doit être après l’heure de début.']);
        }

        $overlap = EventProgramItem::query()->where('event_id', $event->id)
            ->when($exceptId !== null, fn ($q) => $q->whereKeyNot($exceptId))
            ->where('starts_at', '<', $end.':00')
            ->where('ends_at', '>', $start.':00')
            ->orderBy('starts_at')->orderBy('id')
            ->first();
        if ($overlap !== null) {
            throw ValidationException::withMessages(['starts_at' => sprintf(
                'Ce créneau chevauche « %s » (%s – %s).',
                $overlap->label,
                $overlap->startsAt(),
                $overlap->endsAt(),
            )]);
        }
    }

    // ------------------------------------------------------------------ Outils

    /** Verrou de l'événement en premier ; archivé = lecture seule (décision du 01/12). */
    private function lockWritable(Event $event): Event
    {
        $locked = Event::query()->whereKey($event->id)->lockForUpdate()->firstOrFail();
        if ($locked->isArchived()) {
            throw EventRuleException::archived();
        }

        return $locked;
    }

    /** Créneau relu après le verrou de l'événement ; un créneau d'un autre événement est introuvable (404). */
    private function lockItem(Event $event, int $itemId): EventProgramItem
    {
        return EventProgramItem::query()->where('event_id', $event->id)->whereKey($itemId)->lockForUpdate()->firstOrFail();
    }

    /**
     * Heures « HH:MM » → « HH:MM:00 » ; seuls les champs reçus sont gardés.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function normalize(array $data): array
    {
        $values = array_intersect_key($data, self::AUDIT_KEYS);
        foreach (['starts_at', 'ends_at'] as $key) {
            if (isset($values[$key])) {
                $values[$key] = substr((string) $values[$key], 0, 5).':00';
            }
        }

        return $values;
    }

    /**
     * Valeurs lisibles dans le journal, même après la suppression du créneau ou de l'événement.
     *
     * @return array<string, string|null>
     */
    private function snapshot(EventProgramItem $item): array
    {
        $values = [];
        foreach (self::AUDIT_KEYS as $field => $key) {
            $value = $item->getAttribute($field);
            $values[$key] = in_array($field, ['starts_at', 'ends_at'], true) ? substr((string) $value, 0, 5) : $value;
        }

        return $values;
    }

    /**
     * Interblocage ou attente trop longue après les reprises : 409 « réessayez », rien n'est modifié.
     *
     * @template T
     *
     * @param  callable(): T  $operation
     * @return T
     */
    private function guarded(callable $operation): mixed
    {
        try {
            return $operation();
        } catch (QueryException $e) {
            if (in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true)) {
                throw EventRuleException::busy();
            }
            throw $e;
        }
    }
}
