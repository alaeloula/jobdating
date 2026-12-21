<?php

namespace Tests\Feature\FollowUps;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\Exports\FollowUpExport;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\Group;
use Tests\Fixtures\StatsReference;
use Tests\Support\ExportFile;
use Tests\Support\RemovesLeftoverTempDirs;
use Tests\TestCase;

/**
 * Téléchargements RÉELS de l'export du suivi par la route HTTP (T-44 ; revue du code, constat 7) : paramètres
 * du contrôleur (filtre ET tri), corps du fichier identique à la liste de l'écran, journal des exports ; refus
 * 409 de l'événement implicite SANS aucune trace. Compte Direction (lecture et export). Données fictives.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
class FollowUpExportDownloadTest extends TestCase
{
    use DatabaseMigrations;
    use RemovesLeftoverTempDirs;

    private StatsReference $ref;

    private User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        $this->rememberTempDirs();
        Carbon::setTestNow(Carbon::parse('2026-12-16 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->ref = StatsReference::build();
        $this->direction = User::factory()->withRole(Role::Direction)->create();
    }

    protected function tearDown(): void
    {
        // L'annulation des migrations refuse les comptes sans e-mail (entreprises) : e-mails fictifs avant.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        Carbon::setTestNow();
        $this->removeLeftoverTempDirs();
        parent::tearDown();
    }

    /** @param array<string, mixed> $query */
    private function download(array $query): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($this->direction, 'web')->get('/api/v1/follow-ups/export?'.http_build_query($query), ['Accept' => 'application/json', 'Origin' => 'http://localhost']);
    }

    /** @return list<list<mixed>> lignes de données du CSV */
    private function csvRows(string $content): array
    {
        // Le fichier créé par tempnam() est RENOMMÉ (extension lue par ExportFile), jamais doublé ; supprimé
        // dans tous les cas (contre-revue T-44, constat 3).
        $created = (string) tempnam(sys_get_temp_dir(), 't44-csv');
        $path = $created.'.csv';
        try {
            rename($created, $path);
            file_put_contents($path, $content);

            return ExportFile::table(ExportFile::read($path)['csv'], true)['rows'];
        } finally {
            @unlink($created);
            @unlink($path);
        }
    }

    public function test_fichier_identique_a_la_liste_filtre_et_tri_par_la_route(): void
    {
        $query = ['day_choices' => ['retenu', 'a_l_etude'], 'sort' => 'learner', 'direction' => 'desc'];
        $screen = $this->actingAs($this->direction, 'web')->getJson('/api/v1/follow-ups?'.http_build_query($query), ['Origin' => 'http://localhost'])->assertOk();
        $ids = array_map(fn (array $row) => (string) $row['id'], $screen->json('data'));
        self::assertCount(4, $ids);

        $response = $this->download([...$query, 'format' => 'csv', 'current_event_id' => (string) $this->ref->e1->id]);
        $content = $response->assertOk()->streamedContent();
        self::assertSame((string) strlen($content), $response->headers->get('X-Export-Size'));
        // Même sélection, même ordre que l'écran ; numéro du passage en première colonne.
        $leftovers = glob(sys_get_temp_dir().'/t44-csv*') ?: [];
        $rows = $this->csvRows($content);
        // Lecture du CSV : aucun fichier temporaire laissé (contre-revue T-44, constat 3).
        self::assertSame($leftovers, glob(sys_get_temp_dir().'/t44-csv*') ?: []);
        self::assertSame($ids, array_map(fn (array $row) => (string) $row[0], $rows));
        self::assertSame(FollowUpExport::HEADER[0], 'N° du passage');

        $log = ExportLog::query()->sole();
        self::assertSame(['suivi_passages', 'csv', 4, $this->direction->id], [$log->type, $log->format, $log->row_count, $log->user_id]);
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::ExportPrepared)->count());
    }

    public function test_evenement_implicite_change_409_sans_aucune_trace(): void
    {
        $this->download(['format' => 'xlsx', 'current_event_id' => (string) $this->ref->e2->id])->assertStatus(409);
        $this->download(['format' => 'csv', 'current_event_id' => 'none'])->assertStatus(409);
        self::assertSame(0, ExportLog::query()->count());
        self::assertSame(0, AuditLog::query()->where('action', AuditAction::ExportPrepared)->count());
    }
}
