<?php

namespace Tests\Feature\Exports;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\Exports\CompanyPassagesExport;
use App\Services\Exports\ExportContext;
use App\Services\Exports\ExportRunner;
use App\Services\Passages\CompanyPassageList;
use App\Support\PrivateTemp;
use Carbon\CarbonImmutable;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\Stats\StatsTestCase;
use Tests\Support\ExportFile;

/**
 * Export « Mes passages » (ENT-09 ; plan T-61 v1.4, § 2.5) : fichier = réponse `/me/passages` pour les mêmes
 * filtres et la même vue, en Excel et en CSV ; mentions avec l'événement courant ; autre entreprise jamais
 * présente ; droits. PRÉPARATION seule pour les contenus (sous la transaction des tests). Données fictives.
 */
class CompanyPassagesExportTest extends StatsTestCase
{
    /**
     * @param  array{status?: string, filiere_id?: int, campus_id?: int, outcome?: string}  $filters
     * @return array{sheets: array<string, list<list<mixed>>>, rows: int}
     */
    private function export(User $company, array $filters, string $view, string $format): array
    {
        $definition = new CompanyPassagesExport(app(CompanyPassageList::class), $company, $filters, $view, $format);
        $prepared = app(ExportRunner::class)->prepare($definition, $company);
        try {
            return ['sheets' => ExportFile::read($prepared->path), 'rows' => $prepared->rowCount];
        } finally {
            $prepared->dir->release();
        }
    }

    /** @param array<string, mixed> $query */
    private function screen(User $company, array $query): array
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($company, 'web')->getJson('/api/v1/me/passages?'.http_build_query($query))->assertOk()->json('data');
    }

    private static function at(string $iso): string
    {
        return Carbon::parse($iso)->setTimezone('Africa/Casablanca')->format('d/m/Y H:i');
    }

    /**
     * Lignes attendues, construites depuis la réponse JSON de l'écran.
     *
     * @param  list<array<string, mixed>>  $data
     * @return list<list<mixed>>
     */
    private static function expected(array $data, string $view): array
    {
        $statuses = CompanyPassagesExport::STATUSES;

        return array_map(function (array $r) use ($view, $statuses): array {
            $learner = [$r['learner']['last_name'], $r['learner']['first_name'], $r['learner']['filiere']['label'], $r['learner']['campus']['label']];
            if ($view === 'learners') {
                return [...$learner, $r['meetings'], self::at($r['last']['started_at']), $statuses[$r['last']['status']]];
            }

            return [...$learner, self::at($r['started_at']), $r['number'], $statuses[$r['status']], $r['outcome']['label'] ?? null,
                $r['opportunities'] === [] ? null : implode(', ', $r['opportunities'])];
        }, $data);
    }

    /** @param list<list<mixed>> $rows @return list<list<mixed>> */
    private static function trimAll(array $rows): array
    {
        return array_map(function (array $row): array {
            while ($row !== [] && end($row) === null) {
                array_pop($row);
            }

            return $row;
        }, $rows);
    }

    public function test_fichier_egal_ecran_pour_plusieurs_filtres_vues_et_formats(): void
    {
        $x = $this->ref->x->user;
        $cases = [
            [[], 'passages'],
            [['status' => 'a_evaluer'], 'passages'],
            [['outcome' => 'retenu'], 'passages'],
            [['outcome' => 'none'], 'passages'],
            [['campus_id' => $this->ref->b->campus_id], 'passages'],
            [[], 'learners'],
            [['status' => 'evalue'], 'learners'],
        ];
        $nonEmpty = 0;
        foreach ($cases as [$filters, $view]) {
            $data = $this->screen($x, $filters + ['view' => $view]);
            $expected = self::trimAll(self::expected($data, $view));
            $nonEmpty += $data === [] ? 0 : 1;
            foreach (['xlsx', 'csv'] as $format) {
                $file = $this->export($x, $filters, $view, $format);
                $sheet = $format === 'xlsx' ? $file['sheets'][$view === 'learners' ? 'Par apprenant' : 'Passages'] : $file['sheets']['csv'];
                $table = ExportFile::table($sheet, $format === 'csv');
                $label = json_encode($filters).' '.$view.' '.$format;

                self::assertSame($view === 'learners' ? CompanyPassagesExport::LEARNER_HEADER : CompanyPassagesExport::PASSAGE_HEADER, $table['header'], $label);
                // Un CSV relu ne connaît que du texte : nombres attendus sous forme de texte.
                $want = $format === 'csv' ? array_map(fn (array $r) => array_map(fn ($v) => is_int($v) ? (string) $v : $v, $r), $expected) : $expected;
                self::assertSame($want, self::trimAll($table['rows']), $label);
                self::assertSame(count($data), $file['rows'], $label);
            }
        }
        // Le jeu couvre des cas non vides (p1, p2, p3 de X à l'événement courant) et la vue par apprenant.
        self::assertGreaterThanOrEqual(5, $nonEmpty);
    }

    public function test_detail_ecrit_a_la_main_pour_x(): void
    {
        $rows = ExportFile::table($this->export($this->ref->x->user, [], 'passages', 'xlsx')['sheets']['Passages'])['rows'];
        $a = $this->ref->a->user;
        $b = $this->ref->b->user;

        // Ordre de l'écran : du plus récent au plus ancien ; c1 (annulé) et p5 (autre événement) absents.
        self::assertSame([
            [$b->last_name, $b->first_name, '15/12/2026 14:00', 1, 'Évalué', 'À l’étude', 'Emploi fictif'],
            [$a->last_name, $a->first_name, '15/12/2026 10:00', 2, 'À évaluer', 'Retenu', 'Stage fictif'],
            [$a->last_name, $a->first_name, '15/12/2026 09:00', 1, 'Évalué', 'Retenu', 'Stage fictif, Emploi fictif'],
        ], array_map(fn (array $r) => [$r[0], $r[1], $r[4], $r[5], $r[6], $r[7], $r[8]], $rows));
    }

    public function test_mentions_evenement_courant_filtres_et_neutralisation(): void
    {
        $x = $this->ref->x->user;
        $this->ref->a->user->forceFill(['last_name' => '=Fictif'])->save();
        $context = ['campus_id' => $this->ref->a->campus_id, 'outcome' => 'none', 'status' => 'a_evaluer'];

        $mentions = $this->export($x, $context, 'passages', 'xlsx')['sheets']['Filtres appliqués'];
        $flat = array_map(fn (array $r) => implode('|', array_filter($r, fn ($v) => $v !== null)), $mentions);
        self::assertContains('Export|Mes passages – liste des passages', $flat);
        self::assertContains('Événement|'.$this->ref->e1->fullName().' (courant)', $flat);
        self::assertContains('Statut|À évaluer', $flat);
        self::assertContains('Campus|'.$this->ref->a->campus->displayLabel(), $flat);
        self::assertContains('Suite envisagée|Non renseignée', $flat);
        self::assertContains('Par|'.(new ExportContext($x, CarbonImmutable::now()))->authorLabel(), $flat);

        $csv = $this->export($x, [], 'learners', 'csv')['sheets']['csv'];
        self::assertStringStartsWith('Export : Mes passages – par apprenant', (string) $csv[0][0]);
        self::assertStringContainsString($this->ref->e1->fullName().' (courant)', (string) $csv[1][0]);
        self::assertStringStartsWith('Généré le ', (string) $csv[2][0]);
        // Texte commençant par « = » : neutralisé, jamais une formule.
        self::assertContains("'=Fictif", array_column(ExportFile::table($csv, true)['rows'], 0));
    }

    public function test_entreprise_non_participante_ou_sans_evenement_courant_motif_exact(): void
    {
        // Z retirée de l'événement courant E1 (revue du code T-61, constat 8) : fichier vide, motif exact, E1 non nommé.
        DB::table('event_companies')->where('company_id', $this->ref->z->id)->delete();
        $file = $this->export($this->ref->z->user, [], 'passages', 'xlsx');
        self::assertContains(['Événement', 'Votre entreprise ne participe pas à l’événement courant'], $file['sheets']['Filtres appliqués']);
        self::assertSame([], ExportFile::table($file['sheets']['Passages'])['rows']);
        self::assertSame(0, $file['rows']);

        // Plus aucun événement courant.
        $this->ref->e1->forceFill(['is_current' => false])->save();
        $csv = $this->export($this->ref->x->user, [], 'passages', 'csv')['sheets']['csv'];
        self::assertSame('Filtres : Événement = Aucun événement courant ; Statut = Tous', $csv[1][0]);
    }

    public function test_autre_entreprise_jamais_presente(): void
    {
        $y = $this->ref->y->user;
        foreach (['xlsx', 'csv'] as $format) {
            $file = $this->export($y, [], 'passages', $format);
            $sheet = $format === 'xlsx' ? $file['sheets']['Passages'] : $file['sheets']['csv'];
            $rows = ExportFile::table($sheet, $format === 'csv')['rows'];
            // Y : p4 seulement (A–Y 09:30), jamais les passages de X.
            self::assertSame([['15/12/2026 09:30', 'Retenu']], array_map(fn (array $r) => [$r[4], $r[7]], $rows));
        }
    }

    private function exportCall(User $as, array $query, string $method = 'GET'): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as, 'web')->call($method, '/api/v1/me/passages/export?'.http_build_query($query), [], [], [],
            ['HTTP_ACCEPT' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost']);
    }

    private function tempDirs(): int
    {
        return is_dir(PrivateTemp::root()) ? count(File::directories(PrivateTemp::root())) : 0;
    }

    public function test_droits_validation_et_head(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $x = $this->ref->x->user;
        $dirs = $this->tempDirs();
        foreach ([$this->admin, User::factory()->withRole(Role::Cme)->create(), User::factory()->withRole(Role::Direction)->create(), $this->ref->a->user] as $other) {
            $this->exportCall($other, ['format' => 'csv'])->assertForbidden();
        }
        $this->exportCall($x, ['format' => 'pdf'])->assertUnprocessable()->assertJsonValidationErrors('format');
        $this->exportCall($x, ['format' => 'csv', 'view' => 'autre'])->assertUnprocessable()->assertJsonValidationErrors('view');
        $this->exportCall($x, ['format' => 'csv'], 'HEAD')->assertStatus(405);
        // Autorisé : sous la transaction des tests, la garde refuse le téléchargement (500, aucun fichier).
        $this->exportCall($x, ['format' => 'csv', 'company_id' => $this->ref->y->id])->assertStatus(500)->assertJsonPath('message', ExportRunner::FAILED);

        $role = SpatieRole::findByName(Role::Entreprise->value, 'web');
        foreach ([Permission::ExportsCreate, Permission::PassagesCreate] as $permission) {
            $role->revokePermissionTo($permission->value);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            $x->unsetRelation('roles')->unsetRelation('permissions');
            foreach (['xlsx', 'csv'] as $format) {
                $this->exportCall($x, ['format' => $format])->assertForbidden();
            }
            $role->givePermissionTo($permission->value);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            $x->unsetRelation('roles')->unsetRelation('permissions');
        }

        self::assertSame(0, ExportLog::query()->count());
        self::assertSame($dirs, $this->tempDirs());
    }

    public function test_limite_commune_de_dix_exports_par_minute(): void
    {
        $x = $this->ref->x->user;
        for ($i = 0; $i < 10; $i++) {
            $this->exportCall($x, ['format' => 'csv'])->assertStatus(500);
        }
        $this->exportCall($x, ['format' => 'xlsx'])->assertStatus(429);
    }
}
