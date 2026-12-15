<?php

namespace App\Services\FollowUps;

use App\Models\Company;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\PassageFollowUp;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;

/**
 * Filtres du suivi des passages (T-44 ; plan v1.2, § 2.2 ; DECISIONS 16/11 ; V3, Figure 7). Mêmes règles que les
 * statistiques (RG-FIL-01 à 06) : ET entre filtres, OU entre valeurs ; événement courant par défaut (implicite)
 * distingué d'un événement choisi ; un identifiant inconnu reste un filtre (aucun résultat), jamais « tout ».
 */
final class FollowUpFilters
{
    public const DAY_NONE = 'none';

    public const DAY_CANCELLED = 'annule';

    public const YES = 'oui';

    public const NO = 'non';

    /**
     * @param  list<int>  $eventIds
     * @param  list<string>|null  $statuses  statut de suivi EFFECTIF
     * @param  list<string>|null  $dayChoices  choix du jour J (suite, `none`, `annule`)
     * @param  list<int>|null  $opportunityTypeIds  type final
     * @param  list<int>|null  $companyIds
     * @param  list<int>|null  $filiereIds
     * @param  list<int>|null  $campusIds
     */
    public function __construct(
        public readonly array $eventIds,
        public readonly bool $eventsChosen = false,
        public readonly ?array $statuses = null,
        public readonly ?array $dayChoices = null,
        public readonly ?string $followup = null,
        public readonly ?array $opportunityTypeIds = null,
        public readonly ?array $companyIds = null,
        public readonly ?array $filiereIds = null,
        public readonly ?array $campusIds = null,
        public readonly ?string $withComments = null,
    ) {}

    /** @return list<string> */
    public static function dayChoiceValues(): array
    {
        return [...array_keys(Evaluation::OUTCOMES), self::DAY_NONE, self::DAY_CANCELLED];
    }

    public static function dayChoiceLabel(string $value): string
    {
        return match ($value) {
            self::DAY_NONE => 'Non renseigné',
            self::DAY_CANCELLED => 'Abandonné (annulé)',
            default => Evaluation::OUTCOMES[$value] ?? $value,
        };
    }

    /** @param array<string, mixed> $data paramètres VALIDÉS (voir FollowUpRequest) */
    public static function fromValidated(array $data): self
    {
        $events = self::ints($data['event_ids'] ?? null);
        $chosen = $events !== null;
        if (! $chosen) {
            $current = Event::query()->current()->value('id');
            $events = $current === null ? [] : [(int) $current];
        }

        return new self(
            eventIds: $events,
            eventsChosen: $chosen,
            statuses: self::strings($data['statuses'] ?? null),
            dayChoices: self::strings($data['day_choices'] ?? null),
            followup: self::yesNo($data['followup'] ?? null),
            opportunityTypeIds: self::ints($data['opportunity_type_ids'] ?? null),
            companyIds: self::ints($data['company_ids'] ?? null),
            filiereIds: self::ints($data['filiere_ids'] ?? null),
            campusIds: self::ints($data['campus_ids'] ?? null),
            withComments: self::yesNo($data['with_comments'] ?? null),
        );
    }

    /**
     * Résumé lisible des filtres actifs (RG-FIL-05 ; mentions de l'export). Un identifiant inconnu reste visible.
     *
     * @return list<array{key: string, label: string, values: list<string>}>
     */
    public function summary(): array
    {
        $parts = [['key' => 'events', 'label' => 'Événement', 'values' => $this->eventIds === []
            ? ['Aucun événement courant']
            : self::labels($this->eventIds, Event::query()->whereIn('id', $this->eventIds)->get()
                ->mapWithKeys(fn (Event $e) => [$e->id => $e->fullName().($this->eventsChosen ? '' : ' (courant)')])->all())]];
        if ($this->statuses !== null) {
            $parts[] = ['key' => 'statuses', 'label' => 'Statut de suivi', 'values' => array_map(fn (string $s) => PassageFollowUp::STATUSES[$s] ?? $s, $this->statuses)];
        }
        if ($this->dayChoices !== null) {
            $parts[] = ['key' => 'day_choices', 'label' => 'Choix du jour J', 'values' => array_map(fn (string $c) => self::dayChoiceLabel($c), $this->dayChoices)];
        }
        if ($this->followup !== null) {
            $parts[] = ['key' => 'followup', 'label' => 'Entretien complémentaire', 'values' => [$this->followup === self::YES ? 'Demandé' : 'Non demandé']];
        }
        if ($this->opportunityTypeIds !== null) {
            $parts[] = ['key' => 'opportunity_type_ids', 'label' => 'Type final', 'values' => self::labels($this->opportunityTypeIds,
                OpportunityType::query()->whereIn('id', $this->opportunityTypeIds)->pluck('label', 'id')->all())];
        }
        if ($this->companyIds !== null) {
            $parts[] = ['key' => 'company_ids', 'label' => 'Entreprise', 'values' => self::labels($this->companyIds,
                Company::query()->whereIn('id', $this->companyIds)->pluck('name', 'id')->all())];
        }
        if ($this->filiereIds !== null) {
            $parts[] = ['key' => 'filiere_ids', 'label' => 'Filière', 'values' => self::labels($this->filiereIds,
                Filiere::query()->whereIn('id', $this->filiereIds)->get()->mapWithKeys(fn (Filiere $f) => [$f->id => $f->displayLabel()])->all())];
        }
        if ($this->campusIds !== null) {
            $parts[] = ['key' => 'campus_ids', 'label' => 'Campus', 'values' => self::labels($this->campusIds,
                Campus::query()->whereIn('id', $this->campusIds)->pluck('name', 'id')->all())];
        }
        if ($this->withComments !== null) {
            $parts[] = ['key' => 'with_comments', 'label' => 'Commentaires', 'values' => [$this->withComments === self::YES ? 'Avec commentaires' : 'Sans commentaire']];
        }

        return $parts;
    }

    /**
     * @param  list<int>  $ids
     * @param  array<int, string>  $known
     * @return list<string>
     */
    private static function labels(array $ids, array $known): array
    {
        return array_map(fn (int $id) => $known[$id] ?? "Inconnu (n° {$id})", $ids);
    }

    /** @return list<int>|null */
    private static function ints(mixed $values): ?array
    {
        return is_array($values) && $values !== [] ? array_values(array_unique(array_map('intval', $values))) : null;
    }

    /** @return list<string>|null */
    private static function strings(mixed $values): ?array
    {
        return is_array($values) && $values !== [] ? array_values(array_unique(array_map('strval', $values))) : null;
    }

    private static function yesNo(mixed $value): ?string
    {
        return $value === self::YES || $value === self::NO ? $value : null;
    }
}
