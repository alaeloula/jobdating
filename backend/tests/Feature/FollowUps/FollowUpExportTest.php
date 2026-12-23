<?php

namespace Tests\Feature\FollowUps;

use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Passage;
use App\Models\PassageFollowUpComment;
use App\Models\Referentials\OpportunityType;
use App\Services\Exports\ExportOutdated;
use App\Services\Exports\ExportRunner;
use App\Services\Exports\FollowUpExport;
use App\Services\FollowUps\FollowUpService;
use Tests\Support\ExportFile;

/**
 * Export du suivi (T-44 ; plan v1.2, décisions 10 et 15, § 2.6) : même sélection et même ordre que l'écran,
 * colonnes clés écrites à la main, recruteur facultatif dans les DEUX formats, commentaires de la seule sélection,
 * neutralisation, plus de 50 passages, refus 409 de l'événement implicite. PRÉPARATION seule (transaction des tests).
 */
class FollowUpExportTest extends FollowUpTestCase
{
    /**
     * @param  array<string, mixed>  $validated
     * @return array{sheets: array<string, list<list<mixed>>>, rows: int}
     */
    private function export(array $validated = [], string $format = 'xlsx', ?string $expected = null): array
    {
        $prepared = app(ExportRunner::class)->prepare(new FollowUpExport(app(FollowUpService::class), $validated, $format, 'date', 'desc', $expected), $this->admin);
        try {
            return ['sheets' => ExportFile::read($prepared->path), 'rows' => $prepared->rowCount];
        } finally {
            $prepared->dir->release();
        }
    }

    /** @param list<mixed> $row @return array<string, mixed> colonne => valeur */
    private static function named(array $header, array $row): array
    {
        return array_combine($header, array_pad($row, count($header), null));
    }

    public function test_excel_onglets_colonnes_cles_ecrites_a_la_main(): void
    {
        $r = $this->ref;
        $sheets = $this->export()['sheets'];
        self::assertSame(['Filtres appliqués', 'Indicateurs', 'Suivi', 'Commentaires'], array_keys($sheets));

        $table = ExportFile::table($sheets['Suivi']);
        self::assertSame(FollowUpExport::HEADER, $table['header']);
        $rows = array_map(fn (array $row) => self::named(FollowUpExport::HEADER, $row), $table['rows']);
        self::assertSame([$r->p['c1']->id, $r->p['p3']->id, $r->p['p2']->id, $r->p['p4']->id, $r->p['p1']->id], array_column($rows, 'N° du passage'));
        self::assertSame(['Abandonné (annulé)', 'À l’étude', 'Adéquat', 'Adéquat', 'Adéquat'], array_column($rows, 'Choix du jour J'));
        self::assertSame(['Non', 'Non', 'Non', 'Non', 'Oui'], array_column($rows, 'Entretien complémentaire'));
        self::assertSame(['Abandonné', 'En cours', 'En cours', 'En cours', 'En cours'], array_column($rows, 'Statut de suivi'));
        self::assertSame('15/12/2026 15:00', $rows[0]['Date et heure']);

        $indicators = array_column(array_slice($sheets['Indicateurs'], 1), 1, 0);
        self::assertEquals(['Passages (hors annulés)' => 4, 'dont annulés' => 1, 'En cours' => 4, 'Concluants' => 0, 'Abandonnés' => 1, 'Entretiens complémentaires demandés' => 1], $indicators);
    }

    public function test_recruteur_facultatif_dans_les_deux_formats(): void
    {
        $r = $this->ref;
        $p1 = $r->p['p1']->id;
        $this->setStatus($p1, ['status' => 'concluant', 'opportunity_type_id' => $r->stage->id] + $this->current($p1))->assertOk();

        foreach (['xlsx', 'csv'] as $format) {
            $sheet = $format === 'xlsx' ? $this->export([], 'xlsx')['sheets']['Suivi'] : $this->export([], 'csv')['sheets']['csv'];
            $header = $format === 'xlsx' ? FollowUpExport::HEADER : [...FollowUpExport::HEADER, 'Commentaires'];
            $row = collect(ExportFile::table($sheet, $format === 'csv')['rows'])->map(fn ($x) => self::named($header, $x))
                ->firstWhere('N° du passage', $format === 'csv' ? (string) $p1 : $p1);
            self::assertNotNull($row, $format);
            // Concluant / type, entretien demandé, AUCUN recruteur ni contact : colonnes vides, ligne présente.
            self::assertSame(['Concluant', 'Stage fictif', 'Oui'], [$row['Statut de suivi'], $row['Type final'], $row['Entretien complémentaire']], $format);
            self::assertSame('Stage fictif', $row['Opportunité'], $format);
            foreach (['Recruteur à contacter', 'Fonction du recruteur', 'E-mail du recruteur', 'Téléphone du recruteur', 'Contact de l’entreprise', 'E-mail du contact de l’entreprise'] as $column) {
                self::assertNull($row[$column], "{$format} : {$column}");
            }
        }

        // Contact de l'entreprise présent : colonnes du CONTACT, jamais celles d'un recruteur.
        $r->x->forceFill(['contact_name' => 'Contact Fictif', 'contact_email' => 'contact@example.test'])->save();
        $row = collect(ExportFile::table($this->export()['sheets']['Suivi'])['rows'])->map(fn ($x) => self::named(FollowUpExport::HEADER, $x))->firstWhere('N° du passage', $p1);
        self::assertSame(['Contact Fictif', 'contact@example.test', null], [$row['Contact de l’entreprise'], $row['E-mail du contact de l’entreprise'], $row['Recruteur à contacter']]);
    }

    /** T-67 : recruteur sans nom, même texte qu'à l'écran dans « Recruteur à contacter » ; les autres colonnes ne changent pas. */
    public function test_recruteur_sans_nom_dans_les_deux_formats(): void
    {
        $r = $this->ref;
        $p1 = $r->p['p1']->id;
        $empty = ['name' => null, 'email' => null, 'phone' => null, 'job_title' => null];
        $recruiter = CompanyRecruiter::query()->forceCreate(['company_id' => $r->p['p1']->company_id, 'job_title' => 'Responsable RH']);
        Evaluation::query()->where('passage_id', $p1)->update(['recruiter_id' => $recruiter->id]);

        foreach ([
            [['job_title' => 'Responsable RH'], ['Responsable RH', 'Responsable RH', null, null]],
            [['email' => 'seul@example.test'], ['seul@example.test', null, 'seul@example.test', null]],
            [['phone' => '0611111111', 'job_title' => 'RH'], ['0611111111', 'RH', null, '0611111111']],
        ] as [$details, $expected]) {
            $recruiter->forceFill($details + $empty)->save();
            foreach (['xlsx', 'csv'] as $format) {
                $sheet = $this->export([], $format)['sheets'][$format === 'xlsx' ? 'Suivi' : 'csv'];
                $header = $format === 'xlsx' ? FollowUpExport::HEADER : [...FollowUpExport::HEADER, 'Commentaires'];
                $row = collect(ExportFile::table($sheet, $format === 'csv')['rows'])->map(fn ($x) => self::named($header, $x))
                    ->firstWhere('N° du passage', $format === 'csv' ? (string) $p1 : $p1);
                self::assertNotNull($row, $format);
                self::assertSame($expected, [$row['Recruteur à contacter'], $row['Fonction du recruteur'], $row['E-mail du recruteur'], $row['Téléphone du recruteur']], $format);
            }
        }
    }

    /** T-65 : « Opportunité » (choix de l'entreprise le jour J, « Autre : texte » compris), distincte du « Type final ». */
    public function test_colonne_opportunite_distincte_du_type_final(): void
    {
        $r = $this->ref;
        $autre = OpportunityType::query()->forceCreate(['label' => 'Autre fictive', 'position' => 9, 'seed_key' => OpportunityType::OTHER_KEY]);
        Evaluation::query()->where('passage_id', $r->p['p3']->id)->update(['opportunity_type_id' => $autre->id, 'opportunity_other' => 'Mission fictive']);
        $p3 = $r->p['p3']->id;
        $this->setStatus($p3, ['status' => 'concluant', 'opportunity_type_id' => $r->emploi->id] + $this->current($p3))->assertOk();

        foreach (['xlsx', 'csv'] as $format) {
            $sheet = $format === 'xlsx' ? $this->export([], 'xlsx')['sheets']['Suivi'] : $this->export([], 'csv')['sheets']['csv'];
            $header = $format === 'xlsx' ? FollowUpExport::HEADER : [...FollowUpExport::HEADER, 'Commentaires'];
            $rows = collect(ExportFile::table($sheet, $format === 'csv')['rows'])->map(fn ($x) => self::named($header, $x))->keyBy('N° du passage');
            $row = $rows->get($format === 'csv' ? (string) $p3 : $p3);
            self::assertSame(['Autre fictive : Mission fictive', 'Emploi fictif'], [$row['Opportunité'], $row['Type final']], $format);
            // Passage sans opportunité : cellule vide.
            self::assertNull($rows->get($format === 'csv' ? (string) $r->p['p4']->id : $r->p['p4']->id)['Opportunité'], $format);
        }
    }

    public function test_commentaires_de_la_seule_selection_neutralises_csv_regroupes(): void
    {
        $r = $this->ref;
        foreach ([[$r->p['p3']->id, '=Formule fictive'], [$r->p['p3']->id, 'Relance fictive'], [$r->p['p5']->id, 'Autre événement']] as [$passage, $body]) {
            PassageFollowUpComment::query()->forceCreate(['passage_id' => $passage, 'user_id' => $this->cme->id, 'author_label' => 'Cme Fictive', 'body' => $body]);
        }

        $comments = ExportFile::table($this->export()['sheets']['Commentaires'])['rows'];
        // p5 (E2) n'est pas dans la sélection : son commentaire est absent (témoin négatif).
        self::assertSame([$r->p['p3']->id, $r->p['p3']->id], array_column($comments, 0));
        self::assertSame(["'=Formule fictive", 'Relance fictive'], array_column($comments, 7));
        // Filtre excluant p3 : aucun commentaire.
        self::assertSame([], ExportFile::table($this->export(['company_ids' => [$r->y->id]])['sheets']['Commentaires'])['rows']);

        $csv = ExportFile::table($this->export([], 'csv')['sheets']['csv'], true)['rows'];
        $p3 = collect($csv)->firstWhere(0, (string) $r->p['p3']->id);
        self::assertStringContainsString('Cme Fictive : =Formule fictive | ', (string) end($p3));
        self::assertStringEndsWith('Cme Fictive : Relance fictive', (string) end($p3));
    }

    public function test_plus_de_50_passages_et_refus_409_de_l_evenement_implicite(): void
    {
        $r = $this->ref;
        for ($i = 0; $i < 55; $i++) {
            $r->passage($r->c, $r->z, $r->e1, sprintf('08:%02d', $i), Passage::EVALUATED, ['outcome' => Evaluation::REJECTED]);
        }
        $file = $this->export([], 'csv');
        self::assertCount(60, ExportFile::table($file['sheets']['csv'], true)['rows']);
        self::assertSame(60, $file['rows']);

        // Événement courant affiché = E1 : accepté ; un autre identifiant (ou « none ») : refus 409.
        $this->export([], 'csv', (string) $r->e1->id);
        foreach ([(string) $r->e2->id, 'none'] as $expected) {
            try {
                $this->export([], 'csv', $expected);
                self::fail('Refus attendu pour '.$expected);
            } catch (ExportOutdated) {
                self::addToAssertionCount(1);
            }
        }
        // Événement CHOISI : jamais refusé.
        $this->export(['event_ids' => [$r->e2->id]], 'csv', 'none');
    }
}
