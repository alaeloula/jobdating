<?php

namespace App\Services\Exports;

use App\Models\Evaluation;
use App\Models\Event;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\User;
use App\Services\Passages\CompanyPassageList;

/**
 * Export « Mes passages » de l'entreprise (ENT-09 ; plan T-61 v1.4, § 2.2). UNIQUEMENT `CompanyPassageList::list()`
 * avec les filtres et la vue de l'écran : même périmètre (son entreprise, l'événement COURANT), mêmes lignes,
 * même ordre. Colonnes = celles de l'écran, rien au-delà (ni commentaire, ni niveaux, ni CV, ni e-mail).
 */
final class CompanyPassagesExport implements ExportDefinition
{
    public const VIEWS = ['passages', 'learners'];

    public const VIEW_LABELS = [
        'passages' => 'Mes passages – liste des passages',
        'learners' => 'Mes passages – par apprenant',
    ];

    public const PASSAGE_HEADER = ['Nom', 'Prénom', 'Filière', 'Campus', 'Date et heure', 'Rencontre n°', 'Statut', 'Suite envisagée', 'Opportunités'];

    public const LEARNER_HEADER = ['Nom', 'Prénom', 'Filière', 'Campus', 'Passages', 'Dernier passage', 'Statut du dernier passage'];

    public const STATUSES = [Passage::TO_EVALUATE => 'À évaluer', Passage::EVALUATED => 'Évalué'];

    /**
     * @param  array{status?: string, filiere_id?: int, campus_id?: int, outcome?: string}  $filters  paramètres VALIDÉS
     */
    public function __construct(
        private readonly CompanyPassageList $list,
        private readonly User $actor,
        private readonly array $filters,
        private readonly string $listView,
        private readonly string $format,
        private readonly ?string $expectedCurrent = null,
    ) {}

    public function type(): string
    {
        return 'mes_passages';
    }

    public function view(): string
    {
        return $this->listView;
    }

    public function format(): string
    {
        return $this->format;
    }

    public function fileStem(): string
    {
        return 'jobdating-mes-passages'.($this->listView === 'learners' ? '-par-apprenant' : '');
    }

    public function write(ExportWriter $writer, ExportContext $context): array
    {
        $result = $this->list->list($this->actor, $this->filters, $this->listView);
        // Événement courant de l'instantané = celui de la liste affichée (2e contre-revue du code T-61, constat 2).
        ExportOutdated::check($this->expectedCurrent, isset($result['event_id']) ? (int) $result['event_id'] : null);
        $summary = $this->summary($result);
        $writer->mentions(self::VIEW_LABELS[$this->listView], $summary, $context->generatedLabel(), $context->authorLabel());

        if ($this->listView === 'learners') {
            $writer->sheet('Par apprenant', self::LEARNER_HEADER);
            foreach ($result['data'] as $row) {
                /** @var Passage $last */
                $last = $row['last'];
                $writer->row([...self::learnerCells($last), $row['meetings'], $last->started_at, self::STATUSES[$last->status] ?? $last->status]);
            }

            return $summary;
        }

        $writer->sheet('Passages', self::PASSAGE_HEADER);
        foreach ($result['data'] as $row) {
            /** @var Passage $passage */
            $passage = $row['passage'];
            $evaluation = $passage->evaluation;
            $outcome = $evaluation?->outcome;
            $writer->row([
                ...self::learnerCells($passage),
                $passage->started_at,
                $row['number'],
                self::STATUSES[$passage->status] ?? $passage->status,
                $outcome === null ? null : (Evaluation::OUTCOMES[$outcome] ?? $outcome),
                $evaluation === null ? null : $evaluation->opportunities
                    ->sortBy(fn ($o) => [$o->position, $o->id])
                    ->map(fn ($o) => $o->displayLabel())->implode(', '),
            ]);
        }

        return $summary;
    }

    /** @return list<string> */
    private static function learnerCells(Passage $passage): array
    {
        $learner = $passage->learner;

        return [$learner->user->last_name, $learner->user->first_name, $learner->schoolClass->filiere->displayLabel(), $learner->campus->displayLabel()];
    }

    /**
     * Mentions (décision 15) : l'événement RÉELLEMENT exporté (courant) et les filtres de l'écran.
     *
     * @param  array<string, mixed>  $result
     * @return list<array{label: string, values: list<string>}>
     */
    private function summary(array $result): array
    {
        $event = isset($result['event_id']) ? Event::query()->find($result['event_id']) : null;
        // Motif exact d'un fichier vide (revue du code T-61, constat 8) : pas d'événement courant, ou événement
        // courant auquel l'entreprise ne participe pas (son nom n'est alors pas révélé).
        $none = Event::query()->current()->exists() ? 'Votre entreprise ne participe pas à l’événement courant' : 'Aucun événement courant';
        $parts = [['label' => 'Événement', 'values' => [$event === null ? $none : $event->fullName().' (courant)']]];
        $parts[] = ['label' => 'Statut', 'values' => [isset($this->filters['status']) ? self::STATUSES[$this->filters['status']] : 'Tous']];
        if (isset($this->filters['filiere_id'])) {
            $filiere = Filiere::query()->find($this->filters['filiere_id']);
            $parts[] = ['label' => 'Filière', 'values' => [$filiere?->displayLabel() ?? 'Filière n° '.$this->filters['filiere_id']]];
        }
        if (isset($this->filters['campus_id'])) {
            $campus = Campus::query()->find($this->filters['campus_id']);
            $parts[] = ['label' => 'Campus', 'values' => [$campus?->displayLabel() ?? 'Campus n° '.$this->filters['campus_id']]];
        }
        if (isset($this->filters['outcome'])) {
            $parts[] = ['label' => 'Suite envisagée', 'values' => [$this->filters['outcome'] === CompanyPassageList::OUTCOME_NONE
                ? 'Non renseignée' : (Evaluation::OUTCOMES[$this->filters['outcome']] ?? $this->filters['outcome'])]];
        }

        return $parts;
    }
}
