<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Créneau du programme d'un événement (ADM-08, T-15). Indicatif : aucun lien avec les passages ni les
 * statistiques (RG-PRG-03). Les heures sont stockées en `TIME` (« HH:MM:SS ») et exposées en « HH:MM ».
 *
 * @property int $id
 * @property int $event_id
 * @property string $starts_at
 * @property string $ends_at
 * @property string $label
 * @property string|null $description
 * @property string|null $room
 * @property string|null $speakers
 * @property-read Event $event
 */
class EventProgramItem extends Model
{
    /** `event_id` ne s'écrit que par `ProgramService`, depuis l'adresse (jamais depuis le corps). */
    protected $fillable = ['starts_at', 'ends_at', 'label', 'description', 'room', 'speakers'];

    protected function casts(): array
    {
        return ['event_id' => 'integer'];
    }

    /** @return BelongsTo<Event, $this> */
    public function event(): BelongsTo
    {
        return $this->belongsTo(Event::class);
    }

    public function startsAt(): string
    {
        return substr($this->starts_at, 0, 5);
    }

    public function endsAt(): string
    {
        return substr($this->ends_at, 0, 5);
    }

    /**
     * Projection publique, identique pour tous les lecteurs autorisés.
     *
     * @return array{id: int, starts_at: string, ends_at: string, label: string, description: string|null, room: string|null, speakers: string|null}
     */
    public function toProgramArray(): array
    {
        return [
            'id' => $this->id,
            'starts_at' => $this->startsAt(),
            'ends_at' => $this->endsAt(),
            'label' => $this->label,
            'description' => $this->description,
            'room' => $this->room,
            'speakers' => $this->speakers,
        ];
    }
}
