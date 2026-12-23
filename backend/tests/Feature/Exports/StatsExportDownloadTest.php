<?php

namespace Tests\Feature\Exports;

use App\Enums\Role;
use App\Models\Event;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\Exports\ExportRunner;
use App\Services\Exports\ExportWriter;
use App\Support\PrivateTemp;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Database\Events\TransactionCommitted;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event as Events;
use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\Group;
use RuntimeException;
use Tests\Fixtures\StatsReference;
use Tests\Support\ExportFile;
use Tests\Support\RemovesLeftoverTempDirs;
use Tests\TestCase;

/**
 * Téléchargements RÉELS de l'export des statistiques sur des données VALIDÉES (plan T-61 v1.4, décision 11 ;
 * § 2.5 : envoi différé, durabilité du journal vue depuis une seconde connexion AVANT le premier octet,
 * échecs, confirmation perdue, reconnexion, instantané cohérent). Données fictives (StatsReference).
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
class StatsExportDownloadTest extends TestCase
{
    use DatabaseMigrations;
    use RemovesLeftoverTempDirs;

    private StatsReference $ref;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->rememberTempDirs();
        Carbon::setTestNow(Carbon::parse('2026-12-16 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->ref = StatsReference::build();
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
        // Seconde connexion réelle (autre session MySQL) pour observer ce qui est VALIDÉ.
        config(['database.connections.second' => config('database.connections.'.config('database.default'))]);
    }

    protected function tearDown(): void
    {
        DB::purge('second');
        // L'annulation des migrations (DatabaseMigrations) refuse les comptes sans e-mail (entreprises) :
        // e-mails fictifs ajoutés juste avant.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        Carbon::setTestNow();
        $this->removeLeftoverTempDirs();
        parent::tearDown();
    }

    /** @param array<string, mixed> $query */
    private function download(array $query): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($this->admin, 'web')->get('/api/v1/stats/export?'.http_build_query($query), ['Accept' => 'application/json', 'Origin' => 'http://localhost']);
    }

    private function committedLogs(): int
    {
        return DB::connection('second')->table('export_logs')->count();
    }

    private function tempDirs(): int
    {
        return is_dir(PrivateTemp::root()) ? count(File::directories(PrivateTemp::root())) : 0;
    }

    /** Remplace l'écriture du fichier par une version instrumentée. */
    private function hook(Closure $wrap): void
    {
        $runner = new class($wrap) extends ExportRunner
        {
            public function __construct(private readonly Closure $wrap) {}

            protected function makeWriter(string $extension, string $path, string $tempFolder): ExportWriter
            {
                return ($this->wrap)(parent::makeWriter($extension, $path, $tempFolder));
            }
        };
        $this->app->instance(ExportRunner::class, $runner);
    }

    /** @param array<string, Closure> $on  clés : `sheet:<nom>`, `row:<n>`, `close` */
    private static function instrumented(ExportWriter $inner, array $on): ExportWriter
    {
        return new class($inner, $on) implements ExportWriter
        {
            private int $rows = 0;

            /** @param array<string, Closure> $on */
            public function __construct(private readonly ExportWriter $inner, private readonly array $on) {}

            public function extension(): string
            {
                return $this->inner->extension();
            }

            public function contentType(): string
            {
                return $this->inner->contentType();
            }

            public function mentions(string $title, array $filters, string $generatedAt, string $author): void
            {
                $this->inner->mentions($title, $filters, $generatedAt, $author);
            }

            public function sheet(string $label, array $header): void
            {
                ($this->on['sheet:'.$label] ?? fn () => null)();
                $this->inner->sheet($label, $header);
            }

            public function row(array $values, bool $counted = true): void
            {
                $this->rows++;
                ($this->on['row:'.$this->rows] ?? fn () => null)();
                $this->inner->row($values, $counted);
            }

            public function dataRows(): int
            {
                return $this->inner->dataRows();
            }

            public function close(): void
            {
                $this->inner->close();
                ($this->on['close'] ?? fn () => null)();
            }
        };
    }

    private function assertFailedCleanly(TestResponse $response, int $dirsBefore, int $logs = 0): void
    {
        $response->assertStatus(500)->assertJsonPath('message', ExportRunner::FAILED);
        self::assertNull($response->headers->get('X-Export-Size'));
        self::assertStringNotContainsString('PK', (string) $response->getContent());
        self::assertSame($logs, $this->committedLogs());
        // Action d'audit validée avec la ligne du journal des exports, jamais sans elle (revue T-61, constat 1).
        self::assertSame($logs, DB::connection('second')->table('audit_logs')->where('action', 'export.prepared')->count());
        self::assertSame($dirsBefore, $this->tempDirs());
    }

    public function test_journal_valide_avant_le_premier_octet_puis_envoi_et_nettoyage(): void
    {
        $before = $this->tempDirs();
        $response = $this->download(['format' => 'xlsx', 'event_ids' => [$this->ref->e1->id, $this->ref->e2->id]]);

        $response->assertOk();
        // AVANT toute lecture du contenu : la ligne est déjà validée (vue par une autre session MySQL).
        self::assertSame(1, $this->committedLogs());
        self::assertSame($before + 1, $this->tempDirs());
        self::assertMatchesRegularExpression('/^attachment; filename="jobdating-statistiques-\d{8}-\d{4}\.xlsx"$/', (string) $response->headers->get('Content-Disposition'));
        self::assertSame('no-store, private', $response->headers->get('Cache-Control'));

        $content = $response->streamedContent();
        self::assertSame((int) $response->headers->get('X-Export-Size'), strlen($content));
        self::assertSame((int) $response->headers->get('Content-Length'), strlen($content));
        self::assertSame($before, $this->tempDirs());

        $sheets = ExportFile::readXlsxBytes($content);
        self::assertSame(4, ExportFile::table($sheets['Par entreprise'])['rows'][0][1]);

        $log = ExportLog::query()->sole();
        self::assertSame(['statistiques', 'complet', 'xlsx', $this->admin->id], [$log->type, $log->view, $log->format, $log->user_id]);
        self::assertSame('Événement', $log->filters[0]['label']);
        // Décision 12 : lignes de données de tous les tableaux, sans mentions, en-têtes ni Total.
        self::assertGreaterThan(10, $log->row_count);
    }

    public function test_csv_mentions_bom_et_journal(): void
    {
        $response = $this->download(['format' => 'csv', 'view' => 'companies']);
        $content = $response->assertOk()->streamedContent();

        // BOM UTF-8, puis la 1re mention (entre guillemets : elle contient des espaces).
        self::assertStringStartsWith("\xEF\xBB\xBF\"Export : Statistiques – par entreprise\"\n", $content);
        self::assertSame('text/csv; charset=UTF-8', $response->headers->get('Content-Type'));
        $log = ExportLog::query()->sole();
        self::assertSame(['companies', 'csv', 3], [$log->view, $log->format, $log->row_count]);
    }

    public function test_echec_au_milieu_des_lignes(): void
    {
        $before = $this->tempDirs();
        $this->hook(fn (ExportWriter $w) => self::instrumented($w, ['row:2' => fn () => throw new RuntimeException('panne fictive')]));

        $this->assertFailedCleanly($this->download(['format' => 'csv', 'view' => 'companies']), $before);
    }

    public function test_echec_a_la_fermeture_de_l_excel(): void
    {
        $before = $this->tempDirs();
        $this->hook(fn (ExportWriter $w) => self::instrumented($w, ['close' => fn () => throw new RuntimeException('fermeture impossible')]));

        $this->assertFailedCleanly($this->download(['format' => 'xlsx']), $before);
    }

    public function test_echec_a_l_ecriture_du_journal(): void
    {
        $before = $this->tempDirs();
        ExportLog::creating(fn () => throw new RuntimeException('journal indisponible'));

        $this->assertFailedCleanly($this->download(['format' => 'xlsx']), $before);
    }

    public function test_confirmation_du_journal_perdue_au_plus_une_ligne_et_aucun_envoi(): void
    {
        $before = $this->tempDirs();
        // Validation réussie côté serveur, puis « confirmation perdue » : exception juste après le commit du journal.
        Events::listen(TransactionCommitted::class, function () {
            if (DB::connection('second')->table('export_logs')->count() > 0) {
                throw new RuntimeException('confirmation perdue');
            }
        });

        $this->assertFailedCleanly($this->download(['format' => 'xlsx']), $before, logs: 1);
    }

    public function test_reconnexion_avant_la_lecture_export_annule(): void
    {
        $before = $this->tempDirs();
        $done = false;
        DB::connection()->beforeStartingTransaction(function ($connection) use (&$done) {
            if (! $done) {
                $done = true;
                $connection->reconnect();
            }
        });

        $this->assertFailedCleanly($this->download(['format' => 'xlsx']), $before);
    }

    public function test_instantane_coherent_malgre_une_modification_concurrente(): void
    {
        $r = $this->ref;
        $evaluation = $r->p['p3']->evaluation;
        // Entre la lecture des Indicateurs (et de Par entreprise) et celle du Détail, une autre session modifie
        // et VALIDE la suite du passage de B (À l'étude → Non adéquat).
        $this->hook(fn (ExportWriter $w) => self::instrumented($w, ['sheet:Détail' => function () use ($evaluation) {
            DB::connection('second')->table('evaluations')->where('id', $evaluation->id)->update(['outcome' => 'non_retenu']);
        }]));
        $query = ['format' => 'xlsx', 'event_ids' => [$r->e1->id, $r->e2->id]];

        $sheets = $this->read($this->download($query));
        $indicators = array_column(array_slice($sheets['Indicateurs'], 1), 1, 0);
        self::assertEquals(1, $indicators['Suite envisagée : À l’étude']);
        self::assertContains('À l’étude', array_column(ExportFile::table($sheets['Détail'])['rows'], 10));
        self::assertNotContains('Non adéquat', array_column(ExportFile::table($sheets['Détail'])['rows'], 10));

        // L'export suivant voit la nouvelle valeur.
        $this->app->forgetInstance(ExportRunner::class);
        $next = $this->read($this->download($query));
        self::assertContains('Non adéquat', array_column(ExportFile::table($next['Détail'])['rows'], 10));
        self::assertSame(2, $this->committedLogs());
    }

    public function test_evenement_courant_lu_dans_l_instantane(): void
    {
        $r = $this->ref;
        // Sans événement choisi : juste avant l'ouverture de l'instantané, une autre session fait de E2
        // l'événement courant et modifie un passage de E1, puis VALIDE (revue du code T-61, constat 3).
        $done = false;
        DB::connection()->beforeStartingTransaction(function () use (&$done, $r) {
            if ($done) {
                return;
            }
            $done = true;
            $second = DB::connection('second');
            $second->transaction(function () use ($second, $r) {
                $second->table('events')->where('id', $r->e1->id)->update(['is_current' => false]);
                $second->table('events')->where('id', $r->e2->id)->update(['is_current' => true]);
                $second->table('evaluations')->where('id', $r->p['p3']->evaluation->id)->update(['outcome' => 'non_retenu']);
            });
        });

        $sheets = $this->read($this->download(['format' => 'xlsx']));

        // Mentions et données du MÊME instant : E2 courant, son seul passage (p5) ; jamais « E1 (courant) ».
        $mentions = implode(' | ', array_map(fn (array $row) => implode(' ', array_filter($row, fn ($v) => $v !== null)), $sheets['Filtres appliqués']));
        self::assertStringContainsString($r->e2->fullName().' (courant)', $mentions);
        self::assertStringNotContainsString($r->e1->fullName(), $mentions);
        $indicators = array_column(array_slice($sheets['Indicateurs'], 1), 1, 0);
        self::assertEquals(1, $indicators['Passages']);
        self::assertSame(1, count(ExportFile::table($sheets['Détail'])['rows']));
    }

    /** @return array<string, list<list<mixed>>> */
    private function read(TestResponse $response): array
    {
        return ExportFile::readXlsxBytes($response->assertOk()->streamedContent());
    }
}
