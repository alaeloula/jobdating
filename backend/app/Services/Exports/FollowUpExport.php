<?php

namespace App\Services\Exports;

use App\Models\PassageFollowUpComment;
use App\Services\FollowUps\FollowUpFilters;
use App\Services\FollowUps\FollowUpService;
use Carbon\CarbonImmutable;

/**
 * Export du suivi des passages (T-44 ; plan v1.2, § 2.6 ; DECISIONS 16/11 et 20/11). Même requête
 * (`FollowUpQuery` via `FollowUpService`) et mêmes filtres que l'écran, toute la sélection, par morceaux.
 * Filtres construits DANS l'instantané ; refus 409 si l'événement courant implicite a changé (règle de T-61).
 *
 * - Excel : « Filtres appliqués », « Indicateurs », « Suivi » (une ligne par passage), « Commentaires » (une ligne
 *   par commentaire, passages de la même sélection seulement) ; le numéro du passage relie les deux onglets.
 * - CSV : une ligne par passage, avec les commentaires regroupés dans une colonne.
 * Recruteur facultatif (décision 15) : ses colonnes restent vides ; le contact de l'entreprise a ses colonnes à lui.
 * « Opportunité » (T-65) : choix de l'entreprise le jour J (« Autre : texte » compris), distinct du « Type final ».
 */
final class FollowUpExport implements ExportDefinition
{
    public const CHUNK = 200;

    public const HEADER = ['N° du passage', 'Événement', 'Date et heure', 'Nom', 'Prénom', 'Filière', 'Campus', 'Entreprise',
        'Choix du jour J', 'Entretien complémentaire', 'Recruteur à contacter', 'Fonction du recruteur', 'E-mail du recruteur',
        'Téléphone du recruteur', 'Contact de l’entreprise', 'E-mail du contact de l’entreprise', 'Opportunité', 'Statut de suivi', 'Type final',
        'Dernier changement de statut', 'Nombre de commentaires'];

    public const COMMENT_HEADER = ['N° du passage', 'Nom', 'Prénom', 'Entreprise', 'Auteur', 'Date', 'Corrigé', 'Commentaire'];

    /** @param array<string, mixed> $validated paramètres VALIDÉS par `FollowUpRequest` */
    public function __construct(
        private readonly FollowUpService $followUps,
        private readonly array $validated,
        private readonly string $format,
        private readonly string $sort = 'date',
        private readonly string $direction = 'desc',
        private readonly ?string $expectedCurrent = null,
    ) {}

    public function type(): string
    {
        return 'suivi_passages';
    }

    public function view(): ?string
    {
        return null;
    }

    public function format(): string
    {
        return $this->format;
    }

    public function fileStem(): string
    {
        return 'jobdating-suivi-passages';
    }

    public function write(ExportWriter $writer, ExportContext $context): array
    {
        $filters = FollowUpFilters::fromValidated($this->validated);
        if (! $filters->eventsChosen) {
            ExportOutdated::check($this->expectedCurrent, $filters->eventIds[0] ?? null);
        }
        $summary = array_map(fn (array $p) => ['label' => $p['label'], 'values' => $p['values']], $filters->summary());
        $writer->mentions('Suivi des passages', $summary, $context->generatedLabel(), $context->authorLabel());

        $ids = $this->followUps->orderedIds($filters, $this->sort, $this->direction);
        $csv = $this->format === 'csv';

        if (! $csv) {
            $c = $this->followUps->counters($filters);
            $writer->sheet('Indicateurs', ['Indicateur', 'Valeur']);
            foreach ([
                ['Passages (hors annulés)', $c['passages']], ['dont annulés', $c['cancelled']], ['En cours', $c['in_progress']],
                ['Concluants', $c['successful']], ['Abandonnés', $c['abandoned']], ['Entretiens complémentaires demandés', $c['followups']],
            ] as $row) {
                $writer->row($row);
            }
        }

        $writer->sheet('Suivi', $csv ? [...self::HEADER, 'Commentaires'] : self::HEADER);
        foreach (array_chunk($ids, self::CHUNK) as $chunk) {
            $comments = $csv ? $this->comments($chunk) : [];
            foreach ($this->followUps->rows($chunk) as $row) {
                $cells = self::cells($row);
                if ($csv) {
                    $cells[] = implode(' | ', array_map(fn (PassageFollowUpComment $c) => $c->created_at->setTimezone('Africa/Casablanca')->format('d/m/Y H:i')
                        .' — '.$c->author_label.($c->edited_at === null ? '' : ' (corrigé)').' : '.$c->body, $comments[$row['id']] ?? []));
                }
                $writer->row($cells);
            }
        }

        if (! $csv) {
            $writer->sheet('Commentaires', self::COMMENT_HEADER);
            foreach (array_chunk($ids, self::CHUNK) as $chunk) {
                $rows = collect($this->followUps->rows($chunk))->keyBy('id');
                foreach ($this->comments($chunk) as $passageId => $list) {
                    $row = $rows->get($passageId);
                    foreach ($list as $comment) {
                        $writer->row([$passageId, $row['learner']['last_name'] ?? null, $row['learner']['first_name'] ?? null, $row['company']['name'] ?? null,
                            $comment->author_label, $comment->created_at, $comment->edited_at !== null, $comment->body]);
                    }
                }
            }
        }

        return $summary;
    }

    /**
     * @param  array<string, mixed>  $row  ligne de `FollowUpService::rows()`
     * @return list<mixed>
     */
    public static function cells(array $row): array
    {
        $recruiter = $row['followup']['recruiter'];
        $contact = $row['followup']['company_contact'];

        return [
            $row['id'], $row['event']['name'], ExportCell::startedAt(CarbonImmutable::parse($row['started_at']), $row['start_time_known']),
            $row['learner']['last_name'], $row['learner']['first_name'], $row['learner']['filiere'], $row['learner']['campus'],
            $row['company']['name'], $row['day_choice']['label'], $row['followup']['requested'],
            // Sans nom : même texte qu'à l'écran (`CompanyRecruiter::displayName()`) ; les autres colonnes ne changent pas.
            $recruiter['name'] ?? $recruiter['email'] ?? $recruiter['phone'] ?? $recruiter['job_title'] ?? null,
            $recruiter['job_title'] ?? null, $recruiter['email'] ?? null, $recruiter['phone'] ?? null,
            $contact['name'] ?? null, $contact['email'] ?? null,
            $row['opportunity'], $row['status']['label'], $row['opportunity_type']['label'] ?? null,
            $row['status_updated_at'] === null ? null : CarbonImmutable::parse($row['status_updated_at']),
            $row['comments']['count'],
        ];
    }

    /**
     * Commentaires des passages donnés, du plus ancien au plus récent, groupés par passage.
     *
     * @param  list<int>  $passageIds
     * @return array<int, list<PassageFollowUpComment>>
     */
    private function comments(array $passageIds): array
    {
        $grouped = [];
        foreach (PassageFollowUpComment::query()->whereIn('passage_id', $passageIds)->orderBy('passage_id')->orderBy('created_at')->orderBy('id')->get() as $c) {
            $grouped[$c->passage_id][] = $c;
        }
        // Ordre des passages de la sélection.
        $ordered = [];
        foreach ($passageIds as $id) {
            if (isset($grouped[$id])) {
                $ordered[$id] = $grouped[$id];
            }
        }

        return $ordered;
    }
}
