<?php

namespace Tests\Feature\Exports;

use App\Models\Evaluation;
use App\Models\Passage;
use App\Services\Exports\ExportContext;
use App\Services\Exports\ExportRunner;
use App\Services\Exports\StatsExport;
use App\Services\Stats\StatsService;
use Carbon\CarbonImmutable;
use Tests\Feature\Stats\StatsTestCase;
use Tests\Support\ExportFile;

/**
 * Export des statistiques : fichier = écran pour les mêmes filtres (CDC 11.5, RG-EXP-01 ; plan T-61 v1.4,
 * § 2.5). PRÉPARATION seule (pas d'envoi ni de journal) : utilisable sous la transaction des tests.
 * Données fictives (StatsReference) ; valeurs du Détail écrites à la main.
 */
class StatsExportTest extends StatsTestCase
{
    /**
     * @param  array<string, mixed>  $filters  paramètres validés (comme la requête)
     * @return array{sheets: array<string, list<list<mixed>>>, rows: int}
     */
    private function export(array $filters, string $format = 'xlsx', ?string $view = null): array
    {
        $definition = new StatsExport(app(StatsService::class), $filters, $format, $view);
        $prepared = app(ExportRunner::class)->prepare($definition, $this->admin);
        try {
            return ['sheets' => ExportFile::read($prepared->path), 'rows' => $prepared->rowCount];
        } finally {
            $prepared->dir->release();
            self::assertDirectoryDoesNotExist($prepared->dir->path);
        }
    }

    /** @param list<mixed> $row @return list<mixed> */
    private static function trim(array $row): array
    {
        while ($row !== [] && end($row) === null) {
            array_pop($row);
        }

        return $row;
    }

    /** @param list<list<mixed>> $rows @return list<list<mixed>> */
    private static function trimAll(array $rows): array
    {
        return array_map(fn (array $r) => self::trim($r), $rows);
    }

    /** @param list<list<mixed>> $rows @return array<string, mixed> « libellé|unité » → valeur */
    private static function indicators(array $rows): array
    {
        $map = [];
        foreach (array_slice($rows, 1) as $r) {
            // Une rubrique en double ferait gonfler le fichier et son décompte : jamais écrasée en silence
            // (contre-revue du code T-61, suggestion 5).
            self::assertArrayNotHasKey($r[0].'|'.$r[2], $map, 'Rubrique en double : '.$r[0].' ('.$r[2].')');
            $map[$r[0].'|'.$r[2]] = $r[1];
        }

        return $map;
    }

    public function test_classeur_complet_onglets_et_mentions(): void
    {
        $sheets = $this->export($this->both())['sheets'];

        self::assertSame(['Filtres appliqués', 'Indicateurs', 'Par entreprise', 'Par apprenant', 'Détail', 'Croisé – Campus Nord', 'Croisé – Campus Sud'], array_keys($sheets));
        $mentions = self::trimAll($sheets['Filtres appliqués']);
        $author = (new ExportContext($this->admin, CarbonImmutable::now()))->authorLabel();
        self::assertSame(['Export', 'Statistiques – classeur complet'], $mentions[0]);
        self::assertSame('Généré le', $mentions[1][0]);
        self::assertStringContainsString('(heure du Maroc)', (string) $mentions[1][1]);
        self::assertSame(['Par', $author], $mentions[2]);
        self::assertSame(['Filtre', 'Valeurs'], $mentions[4]);
        self::assertSame(['Événement', 'JobDating 2026/2027, JobDating 2025/2026'], $mentions[5]);
    }

    public function test_indicateurs_egaux_a_l_ecran(): void
    {
        $r = $this->ref;
        foreach ([[], $this->both(), $this->both() + ['company_ids' => [$r->x->id]], $this->both() + ['filiere_ids' => [$r->filiere['PHP']->id]], $this->both() + ['outcomes' => ['a_l_etude']]] as $filters) {
            $screen = $this->stats('overview', $filters)->json();
            $file = self::indicators($this->export($filters)['sheets']['Indicateurs']);
            $c = $screen['counters'];

            // Ensemble COMPLET des rubriques (revue du code T-61, trou de test) : aucune ligne en moins ni en plus.
            $expected = [
                'Passages|passages' => $c['passages'], 'Apprenants rencontrés|apprenants distincts' => $c['learners'],
                'Apprenants inscrits|apprenants distincts' => $c['enrolled_learners'], 'Entreprises actives|entreprises distinctes' => $c['companies'],
                'Entreprises participantes|entreprises distinctes' => $c['participating_companies'], 'Passages évalués|passages (statut)' => $c['evaluated'],
                'Passages à évaluer|passages (statut)' => $c['to_evaluate'], 'Taux d’évaluation|%' => $c['evaluation_rate'],
                'Apprenants intéressants|apprenants distincts' => $c['interested_learners'], 'Passages intéressants|passages' => $c['interested_passages'],
                'Apprenants retenus|apprenants distincts' => $c['retained_learners'], 'Passages retenus|passages' => $c['retained_passages'],
            ];
            foreach ($screen['outcomes'] as $o) {
                $expected['Suite envisagée : '.$o['label'].'|passages'] = $o['passages'];
            }
            foreach ($screen['opportunities'] as $o) {
                $expected['Opportunité : '.$o['label'].'|passages'] = $o['passages'];
            }
            foreach ($screen['levels'] as $l) {
                $expected['Niveau moyen : '.$l['label'].'|sur 4'] = $l['average'];
                $expected['Valeurs renseignées : '.$l['label'].'|passages'] = $l['count'];
                foreach ($l['distribution'] as $b) {
                    $expected['Niveau '.$b['level'].' : '.$l['label'].'|passages'] = $b['passages'];
                }
            }
            foreach ($screen['tags']['strengths'] as $t) {
                $expected['Point fort : '.$t['label'].'|passages'] = $t['passages'];
            }
            foreach ($screen['tags']['improvements'] as $t) {
                $expected['Point à améliorer : '.$t['label'].'|passages'] = $t['passages'];
            }
            foreach (['by_filiere' => 'Filière', 'by_campus' => 'Campus'] as $key => $label) {
                foreach ($screen[$key] as $x) {
                    $expected[$label.' : '.$x['label'].'|passages'] = $x['passages'];
                    $expected[$label.' : '.$x['label'].'|apprenants distincts'] = $x['learners'];
                }
            }
            foreach ($screen['by_event'] as $e) {
                $expected['Événement : '.$e['label'].'|passages'] = $e['passages'];
            }
            foreach ($screen['top_companies'] as $i => $t) {
                $expected['Classement entreprises n° '.($i + 1).' : '.$t['name'].'|passages'] = $t['passages'];
            }
            foreach ($screen['top_learners'] as $i => $t) {
                $expected['Classement apprenants n° '.($i + 1).' : '.$t['last_name'].' '.$t['first_name'].'|passages'] = $t['passages'];
            }
            self::assertNotEmpty($screen['by_event']);
            self::assertEquals($expected, $file, json_encode($filters) ?: '');
        }
    }

    public function test_par_entreprise_egal_a_l_ecran_total_compris(): void
    {
        $r = $this->ref;
        foreach ([$this->both(), $this->both() + ['filiere_ids' => [$r->filiere['PHP']->id]]] as $filters) {
            $screen = $this->stats('companies', $filters)->json();
            $cells = fn (string $name, array $x) => [$name, $x['passages'], $x['evaluated'], $x['to_evaluate'], $x['retained'], $x['considering'],
                $x['rejected'], $x['no_outcome'], $x['learners'], $x['retained_learners'], $x['interested_learners']];
            $expected = [...array_map(fn ($row) => $cells($row['name'], $row), $screen['rows']), $cells('Total', $screen['total'])];

            foreach (['xlsx' => null, 'csv' => 'companies'] as $format => $view) {
                $file = $this->export($filters, $format, $view);
                $table = ExportFile::table($format === 'csv' ? $file['sheets']['csv'] : $file['sheets']['Par entreprise'], $format === 'csv');
                self::assertSame(StatsExport::COMPANY_HEADER, $table['header']);
                self::assertEquals($expected, $table['rows'], $format);
                if ($format === 'csv') {
                    // Décision 12 : 3 lignes de données, la ligne Total n'est pas comptée.
                    self::assertSame(3, $file['rows']);
                }
            }
        }
    }

    public function test_par_apprenant_toute_la_selection(): void
    {
        $r = $this->ref;
        for ($i = 1; $i <= 55; $i++) {
            $r->learner('P'.str_pad((string) $i, 2, '0', STR_PAD_LEFT), 'JAV', 'Sud', [$r->e1]);
        }
        foreach ([[], ['quick' => 'sans_passage'], ['company_ids' => [$r->x->id]]] as $filters) {
            $screen = [];
            for ($page = 1; ; $page++) {
                $json = $this->stats('learners', $filters + ['page' => $page])->json();
                $screen = [...$screen, ...$json['data']];
                if ($page >= $json['last_page']) {
                    break;
                }
            }
            $expected = array_map(fn (array $l) => self::trim([$l['last_name'], $l['first_name'], $l['filiere'], $l['campus'], $l['class'], $l['passages'], $l['companies'],
                $l['retained_by'], $l['retained_passages'], $l['has_cv'] ? 'Oui' : 'Non', StatsExport::ACCOUNT_LABELS[$l['account']]]), $screen);

            $file = $this->export($filters, 'csv', 'learners');
            $rows = self::trimAll(ExportFile::table($file['sheets']['csv'], true)['rows']);
            // CSV : tout est texte ; comparaison sur la représentation texte.
            self::assertSame(array_map(fn ($row) => array_map('strval', $row), $expected), $rows);
            self::assertGreaterThan(50, count($rows));
            self::assertSame(count($rows), $file['rows']);
        }
    }

    public function test_vue_croisee_un_onglet_par_campus(): void
    {
        $r = $this->ref;
        $sheets = $this->export($this->both())['sheets'];

        self::assertSame(['Nom et prénom', 'Entretiens', 'Entreprise X fictive', 'Entreprise Y fictive', 'Entreprise Z fictive'], $sheets['Croisé – Campus Nord'][0]);
        self::assertSame([
            ['Prénom A Fictif-A', 4, 'Done', 'Done'],
            ['Prénom D Fictif-D', 0],
            ['Prénom F Fictif-F', 0],
        ], self::trimAll(array_slice($sheets['Croisé – Campus Nord'], 1, -2)));
        self::assertSame([['Prénom B Fictif-B', 1, 'Done'], ['Prénom C Fictif-C', 0]], self::trimAll(array_slice($sheets['Croisé – Campus Sud'], 1, -2)));
        // Libellé d'origine du campus en fin d'onglet, hors décompte (revue du code T-61, constat 5).
        self::assertSame([[], ['Campus : Campus Nord']], self::trimAll(array_slice($sheets['Croisé – Campus Nord'], -2)));

        // Campus filtré → un seul onglet croisé (remarque du 08/12 : une CME exporte son campus).
        $north = $this->export($this->both() + ['campus_ids' => [$r->campus['Nord']->id]])['sheets'];
        self::assertSame(['Croisé – Campus Nord'], array_values(array_filter(array_keys($north), fn ($n) => str_starts_with($n, 'Croisé'))));

        // Deux campus dont les noms d'onglets se confondent après normalisation : le libellé exact reste lisible.
        $r->campus['Nord']->forceFill(['name' => 'R/A'])->save();
        $r->campus['Sud']->forceFill(['name' => 'R:A'])->save();
        $same = $this->export($this->both())['sheets'];
        self::assertSame(['Campus : R/A'], self::trim(end($same['Croisé – R-A'])));
        self::assertSame(['Campus : R:A'], self::trim(end($same['Croisé – R-A (2)'])));
    }

    public function test_detail_valeurs_ecrites_a_la_main(): void
    {
        $r = $this->ref;
        // Compléments du test (contre-revue du plan, constat 6) : D (désactivé) évalué, F (supprimé) sans évaluation.
        $r->passage($r->d, $r->y, $r->e1, '13:00', Passage::EVALUATED, ['outcome' => Evaluation::REJECTED, 'level_fit' => 2]);
        $r->passage($r->f, $r->z, $r->e1, '13:30', Passage::EVALUATED);

        $e1 = 'JobDating 2026/2027';
        $expected = [
            ['JobDating 2025/2026', '10/12/2025 11:00', 'Entreprise X fictive', 'Fictif-A', 'Prénom A', 'Actif', 'JAV – Java fictif', 'Campus Nord', 'CLASSE-JAV', 'Évalué', 'Retenu', null, 3, null, null, null, null, null, null, 'Non'],
            [$e1, '15/12/2026 09:00', 'Entreprise X fictive', 'Fictif-A', 'Prénom A', 'Actif', 'JAV – Java fictif', 'Campus Nord', 'CLASSE-JAV', 'Évalué', 'Retenu', 'Stage fictif, Emploi fictif', 4, 3, null, null, 'Curiosité fictive, Rigueur fictive', 'Oral fictif', 'Commentaire fictif', 'Oui'],
            [$e1, '15/12/2026 09:30', 'Entreprise Y fictive', 'Fictif-A', 'Prénom A', 'Actif', 'JAV – Java fictif', 'Campus Nord', 'CLASSE-JAV', 'Évalué', 'Retenu', null, 2, null, null, null, 'Rigueur fictive', null, null, 'Non'],
            [$e1, '15/12/2026 10:00', 'Entreprise X fictive', 'Fictif-A', 'Prénom A', 'Actif', 'JAV – Java fictif', 'Campus Nord', 'CLASSE-JAV', 'À évaluer', 'Retenu', 'Stage fictif', null, null, null, null, null, null, null, 'Non'],
            [$e1, '15/12/2026 13:00', 'Entreprise Y fictive', 'Fictif-D', 'Prénom D', 'Désactivé', 'PHP – PHP fictif', 'Campus Nord', 'CLASSE-PHP', 'Évalué', 'Non retenu', null, null, null, null, 2, null, null, null, 'Non'],
            [$e1, '15/12/2026 13:30', 'Entreprise Z fictive', 'Fictif-F', 'Prénom F', 'Supprimé', 'JAV – Java fictif', 'Campus Nord', 'CLASSE-JAV', 'Évalué', 'Non renseignée', null, null, null, null, null, null, null, null, 'Non'],
            [$e1, '15/12/2026 14:00', 'Entreprise X fictive', 'Fictif-B', 'Prénom B', 'Actif', 'PHP – PHP fictif', 'Campus Sud', 'CLASSE-PHP', 'Évalué', 'À l’étude', 'Emploi fictif', null, 2, null, null, null, 'Oral fictif', null, 'Non'],
        ];

        $xlsx = $this->export($this->both());
        $table = ExportFile::table($xlsx['sheets']['Détail']);
        self::assertSame(StatsExport::detailHeader(), $table['header']);
        // Le passage annulé de F (témoin) n'apparaît pas.
        self::assertSame(array_map(fn ($row) => self::trim($row), $expected), self::trimAll($table['rows']));

        $csv = $this->export($this->both(), 'csv', 'passages');
        $csvRows = self::trimAll(ExportFile::table($csv['sheets']['csv'], true)['rows']);
        self::assertSame(array_map(fn ($row) => self::trim(array_map(fn ($v) => $v === null ? null : (string) $v, $row)), $expected), $csvRows);
        self::assertSame(7, $csv['rows']);
    }

    public function test_mentions_du_csv(): void
    {
        $rows = $this->export($this->both() + ['company_ids' => [$this->ref->x->id]], 'csv', 'companies')['sheets']['csv'];

        self::assertSame('Export : Statistiques – par entreprise', $rows[0][0]);
        self::assertSame('Filtres : Événement = JobDating 2026/2027, JobDating 2025/2026 ; Entreprise = Entreprise X fictive', $rows[1][0]);
        self::assertMatchesRegularExpression('/^Généré le \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2} \(heure du Maroc\) par .+$/', (string) $rows[2][0]);
        self::assertSame([null], $rows[3]);
        self::assertSame(StatsExport::COMPANY_HEADER, $rows[4]);
    }

    public function test_neutralisation_et_noms_d_onglets(): void
    {
        $r = $this->ref;
        $r->z->forceFill(['name' => '=Entreprise piège'])->save();
        $r->b->user->forceFill(['last_name' => '-Fictif-B'])->save();
        $r->campus['Nord']->forceFill(['name' => 'Rabat / Centre'])->save();
        $r->p['p1']->evaluation->forceFill(['comment' => '@commentaire piège'])->save();

        $sheets = $this->export($this->both() + ['company_ids' => [$r->x->id, $r->z->id]])['sheets'];

        self::assertContains('Croisé – Rabat - Centre', array_keys($sheets));
        self::assertContains("'=Entreprise piège", $sheets['Croisé – Rabat - Centre'][0]);
        self::assertSame("'=Entreprise piège", ExportFile::table($sheets['Par entreprise'])['rows'][1][0]);
        // Mention de filtre : la cellule commence par « Entreprise X… », rien à neutraliser ; le nom piège seul le serait.
        self::assertContains(['Entreprise', 'Entreprise X fictive, =Entreprise piège'], self::trimAll($sheets['Filtres appliqués']));
        $learners = ExportFile::table($sheets['Par apprenant'])['rows'];
        self::assertContains("'-Fictif-B", array_column($learners, 0));
        self::assertContains('Rabat / Centre', array_column($learners, 3));
        $detail = ExportFile::table($sheets['Détail'])['rows'];
        self::assertContains("'@commentaire piège", array_column($detail, 18));
        // Les nombres restent des nombres.
        self::assertSame(4, ExportFile::table($sheets['Par entreprise'])['rows'][0][1]);
    }
}
