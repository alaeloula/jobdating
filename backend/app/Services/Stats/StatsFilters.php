<?php

namespace App\Services\Stats;

use App\Models\Company;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\Referentials\SchoolClass;
use Illuminate\Support\Facades\DB;

/**
 * Critères des statistiques (STAT-04, RG-FIL-01 à 06 ; plan T-60 v1.2, § 2.1 et décision 9). Immuable.
 *
 * Construit depuis des paramètres VALIDÉS. Trois cas toujours distincts :
 * - filtre absent (`null`) : aucune restriction ;
 * - sélection explicite (liste non vide), même d'identifiants inconnus : RESTE un filtre (aucun passage
 *   correspondant), jamais transformée en absence de filtre ni en retour à l'événement courant ;
 * - aucun événement courant et aucun choix : liste d'événements vide, résultats vides, sans erreur.
 *
 * OU entre les valeurs d'un filtre, ET entre filtres (RG-FIL-01). Réutilisé tel quel par T-61 (export)
 * et, pour les critères seulement, par T-44 (décision 13).
 */
final class StatsFilters
{
    public const OUTCOME_NONE = 'none';

    public const QUICK_NO_PASSAGE = 'sans_passage';

    public const QUICK_RETAINED = 'retenus';

    public const QUICKS = [
        self::QUICK_NO_PASSAGE => 'Sans passage correspondant',
        self::QUICK_RETAINED => 'Adéquats au moins une fois',
    ];

    public const STATUSES = [
        Passage::TO_EVALUATE => 'À évaluer',
        Passage::EVALUATED => 'Évalué',
    ];

    /**
     * @param  list<int>  $eventIds
     * @param  list<int>|null  $companyIds
     * @param  list<int>|null  $learnerIds
     * @param  list<int>|null  $filiereIds
     * @param  list<int>|null  $campusIds
     * @param  list<int>|null  $classIds
     * @param  list<string>|null  $outcomes
     * @param  list<int>|null  $opportunityIds
     * @param  list<string>|null  $statuses
     */
    public function __construct(
        public readonly array $eventIds,
        public readonly bool $eventsChosen = false,
        public readonly ?array $companyIds = null,
        public readonly ?array $learnerIds = null,
        public readonly ?array $filiereIds = null,
        public readonly ?array $campusIds = null,
        public readonly ?array $classIds = null,
        public readonly ?array $outcomes = null,
        public readonly ?array $opportunityIds = null,
        public readonly ?array $statuses = null,
        public readonly ?string $quick = null,
    ) {}

    /**
     * Valeurs acceptées pour `outcomes[]`.
     *
     * @return list<string>
     */
    public static function outcomeValues(): array
    {
        return [...array_keys(Evaluation::OUTCOMES), self::OUTCOME_NONE];
    }

    /**
     * @param  array<string, mixed>  $data  paramètres VALIDÉS (voir StatsRequest)
     */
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
            companyIds: self::ints($data['company_ids'] ?? null),
            learnerIds: self::ints($data['learner_ids'] ?? null),
            filiereIds: self::ints($data['filiere_ids'] ?? null),
            campusIds: self::ints($data['campus_ids'] ?? null),
            classIds: self::ints($data['class_ids'] ?? null),
            outcomes: self::strings($data['outcomes'] ?? null),
            opportunityIds: self::ints($data['opportunity_ids'] ?? null),
            statuses: self::strings($data['statuses'] ?? null),
            quick: isset($data['quick']) && $data['quick'] !== '' ? (string) $data['quick'] : null,
        );
    }

    /** Un filtre réduit la population d'apprenants (décision 9). */
    public function restrictsLearners(): bool
    {
        return $this->learnerIds !== null || $this->filiereIds !== null || $this->campusIds !== null || $this->classIds !== null;
    }

    /** Copie sans raccourci : les nombres des raccourcis se calculent sur la sélection hors raccourci. */
    public function withoutQuick(): self
    {
        return new self($this->eventIds, $this->eventsChosen, $this->companyIds, $this->learnerIds, $this->filiereIds,
            $this->campusIds, $this->classIds, $this->outcomes, $this->opportunityIds, $this->statuses, null);
    }

    /** Copie sans filtre d'apprenant : liste de choix du filtre « Apprenant » (filière, campus, classe gardés). */
    public function withoutLearners(): self
    {
        return new self($this->eventIds, $this->eventsChosen, $this->companyIds, null, $this->filiereIds,
            $this->campusIds, $this->classIds, $this->outcomes, $this->opportunityIds, $this->statuses, $this->quick);
    }

    /**
     * Résumé lisible des filtres actifs, raccourci compris (RG-FIL-05). Un identifiant inconnu reste
     * visible (« inconnu ») : le résumé ne cache jamais un filtre appliqué. Requêtes en nombre constant.
     *
     * @return list<array{key: string, label: string, values: list<string>}>
     */
    public function summary(): array
    {
        $parts = [];
        $parts[] = ['key' => 'events', 'label' => 'Événement', 'values' => $this->eventIds === []
            ? ['Aucun événement courant']
            : self::labels($this->eventIds, Event::query()->whereIn('id', $this->eventIds)->get()
                ->mapWithKeys(fn (Event $e) => [$e->id => $e->fullName().($this->eventsChosen ? '' : ' (courant)')])->all())];

        if ($this->companyIds !== null) {
            $parts[] = ['key' => 'companies', 'label' => 'Entreprise', 'values' => self::labels($this->companyIds,
                Company::query()->whereIn('id', $this->companyIds)->pluck('name', 'id')->all())];
        }
        if ($this->learnerIds !== null) {
            $names = DB::table('learners')->whereIn('learners.id', $this->learnerIds)
                ->join('users', 'users.id', '=', 'learners.user_id')
                ->get(['learners.id', 'users.first_name', 'users.last_name'])
                ->mapWithKeys(fn (object $l) => [(int) $l->id => trim($l->first_name.' '.$l->last_name)])->all();
            $parts[] = ['key' => 'learners', 'label' => 'Apprenant', 'values' => self::labels($this->learnerIds, $names)];
        }
        if ($this->filiereIds !== null) {
            $parts[] = ['key' => 'filieres', 'label' => 'Filière', 'values' => self::labels($this->filiereIds,
                Filiere::query()->whereIn('id', $this->filiereIds)->get()->mapWithKeys(fn (Filiere $f) => [$f->id => $f->displayLabel()])->all())];
        }
        if ($this->campusIds !== null) {
            $parts[] = ['key' => 'campuses', 'label' => 'Campus', 'values' => self::labels($this->campusIds,
                Campus::query()->whereIn('id', $this->campusIds)->pluck('name', 'id')->all())];
        }
        if ($this->classIds !== null) {
            $parts[] = ['key' => 'classes', 'label' => 'Classe', 'values' => self::labels($this->classIds,
                SchoolClass::query()->whereIn('id', $this->classIds)->pluck('name', 'id')->all())];
        }
        if ($this->outcomes !== null) {
            $parts[] = ['key' => 'outcomes', 'label' => 'Suite envisagée', 'values' => array_map(fn (string $o) => self::outcomeLabel($o), $this->outcomes)];
        }
        if ($this->opportunityIds !== null) {
            $parts[] = ['key' => 'opportunities', 'label' => 'Opportunité', 'values' => self::labels($this->opportunityIds,
                OpportunityType::query()->whereIn('id', $this->opportunityIds)->pluck('label', 'id')->all())];
        }
        if ($this->statuses !== null) {
            $parts[] = ['key' => 'statuses', 'label' => 'Statut du passage', 'values' => array_map(fn (string $s) => self::STATUSES[$s] ?? $s, $this->statuses)];
        }
        if ($this->quick !== null) {
            $parts[] = ['key' => 'quick', 'label' => 'Raccourci', 'values' => [self::QUICKS[$this->quick] ?? $this->quick]];
        }

        return $parts;
    }

    public static function outcomeLabel(?string $outcome): string
    {
        return $outcome === null || $outcome === self::OUTCOME_NONE ? 'Non renseignée' : (Evaluation::OUTCOMES[$outcome] ?? $outcome);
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
        if (! is_array($values) || $values === []) {
            return null;
        }

        return array_values(array_unique(array_map('intval', $values)));
    }

    /** @return list<string>|null */
    private static function strings(mixed $values): ?array
    {
        if (! is_array($values) || $values === []) {
            return null;
        }

        return array_values(array_unique(array_map('strval', $values)));
    }
}
