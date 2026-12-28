<?php

namespace App\Services\Exports;

use App\Models\Evaluation;
use App\Services\Stats\StatsFilters;
use App\Services\Stats\StatsService;

/**
 * Export des statistiques (STAT-05 ; plan T-61 v1.4, § 2.2). UNIQUEMENT des appels au service de T-60 avec le
 * MÊME `StatsFilters` que l'écran (RG-EXP-01) : aucun calcul ici, seulement la mise en forme.
 *
 * - xlsx (« complet ») : Filtres appliqués, Indicateurs, Par entreprise (+ Total), Par apprenant (toute la
 *   sélection), Détail, puis la vue croisée (un onglet par campus présent ; « Done » ; décision 1) ;
 * - csv : une vue (`passages`, `companies`, `learners`), mêmes colonnes que l'onglet correspondant.
 */
final class StatsExport implements ExportDefinition
{
    public const VIEWS = ['passages', 'companies', 'learners'];

    public const VIEW_LABELS = [
        'complet' => 'Statistiques – classeur complet',
        'passages' => 'Statistiques – détail des passages',
        'companies' => 'Statistiques – par entreprise',
        'learners' => 'Statistiques – par apprenant',
    ];

    public const COMPANY_HEADER = ['Entreprise', 'Passages', 'Passages évalués', 'Passages à évaluer', 'Adéquat (passages)', 'À l’étude (passages)',
        'Non adéquat (passages)', 'Suite non renseignée (passages)', 'Apprenants rencontrés', 'Apprenants adéquats', 'Apprenants intéressants'];

    public const LEARNER_HEADER = ['Nom', 'Prénom', 'Filière', 'Campus', 'Classe', 'Passages', 'Entreprises rencontrées',
        'Adéquat pour (entreprises)', 'Passages adéquats', 'CV disponible', 'État du compte'];

    public const ACCOUNT_LABELS = ['actif' => 'Actif', 'desactive' => 'Désactivé', 'supprime' => 'Supprimé'];

    /** Filtres construits DANS l'instantané de lecture (`write()`), jamais avant (revue du code T-61, constat 3). */
    private StatsFilters $filters;

    /**
     * @param  array<string, mixed>  $validated  paramètres VALIDÉS par `StatsRequest` (l'événement courant par défaut
     *                                           est résolu dans `write()`, donc dans l'instantané)
     */
    public function __construct(
        private readonly StatsService $stats,
        private readonly array $validated,
        private readonly string $format,
        private readonly ?string $csvView = null,
        private readonly string $companySort = 'passages',
        private readonly string $companyDirection = 'desc',
        private readonly string $learnerSort = 'name',
        private readonly string $learnerDirection = 'asc',
        private readonly ?string $expectedCurrent = null,
    ) {}

    public function type(): string
    {
        return 'statistiques';
    }

    public function view(): ?string
    {
        return $this->format === 'xlsx' ? 'complet' : $this->csvView;
    }

    public function format(): string
    {
        return $this->format;
    }

    public function fileStem(): string
    {
        return 'jobdating-statistiques'.($this->format === 'csv' ? '-'.$this->csvView : '');
    }

    public function write(ExportWriter $writer, ExportContext $context): array
    {
        $this->filters = StatsFilters::fromValidated($this->validated);
        if (! $this->filters->eventsChosen) {
            // Événement implicite (courant) : celui de l'instantané doit être celui de l'écran.
            ExportOutdated::check($this->expectedCurrent, $this->filters->eventIds[0] ?? null);
        }
        $summary = $this->filters->summary();
        $writer->mentions(self::VIEW_LABELS[$this->view() ?? 'complet'], $summary, $context->generatedLabel(), $context->authorLabel());

        if ($this->format === 'csv') {
            match ($this->csvView) {
                'companies' => $this->companies($writer),
                'learners' => $this->learners($writer),
                default => $this->detail($writer),
            };

            return $summary;
        }

        $this->indicators($writer);
        $this->companies($writer);
        $this->learners($writer);
        $this->detail($writer);
        $this->cross($writer);

        return $summary;
    }

    private function indicators(ExportWriter $w): void
    {
        $o = $this->stats->overview($this->filters);
        $c = $o['counters'];
        $w->sheet('Indicateurs', ['Indicateur', 'Valeur', 'Unité']);
        foreach ([
            ['Passages', $c['passages'], 'passages'],
            ['Apprenants rencontrés', $c['learners'], 'apprenants distincts'],
            ['Apprenants inscrits', $c['enrolled_learners'], 'apprenants distincts'],
            ['Entreprises actives', $c['companies'], 'entreprises distinctes'],
            ['Entreprises participantes', $c['participating_companies'], 'entreprises distinctes'],
            ['Passages évalués', $c['evaluated'], 'passages (statut)'],
            ['Passages à évaluer', $c['to_evaluate'], 'passages (statut)'],
            ['Taux d’évaluation', $c['evaluation_rate'], '%'],
            ['Apprenants intéressants', $c['interested_learners'], 'apprenants distincts'],
            ['Passages intéressants', $c['interested_passages'], 'passages'],
            ['Apprenants adéquats', $c['retained_learners'], 'apprenants distincts'],
            ['Passages adéquats', $c['retained_passages'], 'passages'],
        ] as $row) {
            $w->row($row);
        }
        foreach ($o['outcomes'] as $outcome) {
            $w->row(['Suite envisagée : '.$outcome['label'], $outcome['passages'], 'passages']);
        }
        foreach ($o['opportunities'] as $opportunity) {
            $w->row(['Opportunité : '.$opportunity['label'], $opportunity['passages'], 'passages']);
        }
        foreach ($o['levels'] as $level) {
            $w->row(['Niveau moyen : '.$level['label'], $level['average'], 'sur 4']);
            $w->row(['Valeurs renseignées : '.$level['label'], $level['count'], 'passages']);
            foreach ($level['distribution'] as $bucket) {
                $w->row(["Niveau {$bucket['level']} : ".$level['label'], $bucket['passages'], 'passages']);
            }
        }
        foreach ($o['tags']['strengths'] as $tag) {
            $w->row(['Point fort : '.$tag['label'], $tag['passages'], 'passages']);
        }
        foreach ($o['tags']['improvements'] as $tag) {
            $w->row(['Point à améliorer : '.$tag['label'], $tag['passages'], 'passages']);
        }
        foreach (['by_filiere' => 'Filière', 'by_campus' => 'Campus'] as $key => $label) {
            foreach ($o[$key] as $r) {
                $w->row(["{$label} : {$r['label']}", $r['passages'], 'passages']);
                $w->row(["{$label} : {$r['label']}", $r['learners'], 'apprenants distincts']);
            }
        }
        foreach ($o['by_event'] as $r) {
            $w->row(['Événement : '.$r['label'], $r['passages'], 'passages']);
        }
        foreach ($o['top_companies'] as $i => $r) {
            $w->row(['Classement entreprises n° '.($i + 1).' : '.$r['name'], $r['passages'], 'passages']);
        }
        foreach ($o['top_learners'] as $i => $r) {
            $w->row(['Classement apprenants n° '.($i + 1).' : '.$r['last_name'].' '.$r['first_name'], $r['passages'], 'passages']);
        }
    }

    private function companies(ExportWriter $w): void
    {
        $result = $this->stats->byCompany($this->filters, $this->companySort, $this->companyDirection);
        $w->sheet('Par entreprise', self::COMPANY_HEADER);
        foreach ($result['rows'] as $r) {
            $w->row(self::companyCells($r['name'], $r));
        }
        $w->row(self::companyCells('Total', $result['total']), counted: false);
    }

    /**
     * @param  array<string, mixed>  $r
     * @return list<mixed>
     */
    private static function companyCells(string $name, array $r): array
    {
        return [$name, $r['passages'], $r['evaluated'], $r['to_evaluate'], $r['retained'], $r['considering'],
            $r['rejected'], $r['no_outcome'], $r['learners'], $r['retained_learners'], $r['interested_learners']];
    }

    private function learners(ExportWriter $w): void
    {
        $w->sheet('Par apprenant', self::LEARNER_HEADER);
        foreach ($this->stats->byLearner($this->filters, $this->learnerSort, $this->learnerDirection)->all() as $r) {
            $w->row([$r['last_name'], $r['first_name'], $r['filiere'], $r['campus'], $r['class'], $r['passages'], $r['companies'],
                $r['retained_by'], $r['retained_passages'], $r['has_cv'], self::ACCOUNT_LABELS[$r['account']]]);
        }
    }

    /** @return list<string> */
    public static function detailHeader(): array
    {
        $criteria = array_map(fn (array $c) => $c[0], array_values(Evaluation::CRITERIA));

        return ['Événement', 'Date et heure', 'Entreprise', 'Nom', 'Prénom', 'État du compte', 'Filière', 'Campus', 'Classe',
            'Statut', 'Suite envisagée', 'Opportunités', ...$criteria, 'Points forts', 'Points à améliorer', 'Commentaire', 'Entretien complémentaire'];
    }

    private function detail(ExportWriter $w): void
    {
        $w->sheet('Détail', self::detailHeader());
        foreach ($this->stats->passageRows($this->filters) as $p) {
            $levels = array_map(fn (array $l) => $l['value'], $p['levels']);
            $w->row([
                $p['event']['name'], ExportCell::startedAt($p['started'], $p['start_time_known']), $p['company']['name'],
                $p['learner']['last_name'], $p['learner']['first_name'], self::ACCOUNT_LABELS[$p['learner']['account']],
                $p['learner']['filiere'], $p['learner']['campus'], $p['learner']['class'],
                $p['status'] === 'evalue' ? 'Évalué' : 'À évaluer', $p['outcome_label'], implode(', ', $p['opportunities']),
                ...$levels,
                implode(', ', $p['strengths']), implode(', ', $p['improvements']), $p['comment'], $p['followup_requested'],
            ]);
        }
    }

    /** Vue croisée (décisions 1 et 14) : un onglet par campus présent dans la sélection. */
    private function cross(ExportWriter $w): void
    {
        $cross = $this->stats->cross($this->filters);
        $cells = [];
        foreach ($cross['cells'] as $cell) {
            $cells[$cell['learner_id']][$cell['company_id']] = $cell['passages'];
        }
        $byCampus = [];
        foreach ($cross['learners'] as $learner) {
            $byCampus[$learner['campus']][] = $learner;
        }
        ksort($byCampus);

        foreach ($byCampus as $campus => $learners) {
            $w->sheet('Croisé – '.$campus, ['Nom et prénom', 'Entretiens', ...array_map(fn (array $c) => $c['name'], $cross['companies'])]);
            foreach ($learners as $learner) {
                $met = $cells[$learner['id']] ?? [];
                $w->row([
                    trim($learner['first_name'].' '.$learner['last_name']),
                    $learner['passages'],
                    ...array_map(fn (array $c) => isset($met[$c['id']]) ? 'Done' : null, $cross['companies']),
                ]);
            }
            // Libellé d'origine du campus (le nom d'onglet est normalisé et peut porter un suffixe) : décision 14,
            // revue du code T-61, constat 5. Hors décompte des lignes.
            $w->row([null], false);
            $w->row(['Campus : '.$campus], false);
        }
    }
}
