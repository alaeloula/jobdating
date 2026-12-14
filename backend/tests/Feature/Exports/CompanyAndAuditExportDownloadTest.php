<?php

namespace Tests\Feature\Exports;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\Exports\ExportOutdated;
use App\Support\PrivateTemp;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use PHPUnit\Framework\Attributes\Group;
use Tests\Fixtures\StatsReference;
use Tests\Support\RemovesLeftoverTempDirs;
use Tests\TestCase;

/**
 * Téléchargements RÉELS de « Mes passages » et du journal d'audit sur des données VALIDÉES (plan T-61 v1.4,
 * § 2.5) : fichier envoyé avec sa taille, une ligne de journal par export (type, vue, format, `row_count`,
 * auteur), dossier temporaire supprimé après l'envoi. Données fictives (StatsReference).
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
class CompanyAndAuditExportDownloadTest extends TestCase
{
    use DatabaseMigrations;
    use RemovesLeftoverTempDirs;

    protected function setUp(): void
    {
        parent::setUp();
        $this->rememberTempDirs();
        Carbon::setTestNow(Carbon::parse('2026-12-16 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
    }

    protected function tearDown(): void
    {
        // L'annulation des migrations refuse les comptes sans e-mail (entreprises) : e-mails fictifs avant.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        Carbon::setTestNow();
        $this->removeLeftoverTempDirs();
        parent::tearDown();
    }

    private function tempDirs(): int
    {
        return is_dir(PrivateTemp::root()) ? count(File::directories(PrivateTemp::root())) : 0;
    }

    public function test_evenement_courant_change_depuis_l_affichage_refus_409(): void
    {
        // L'écran affichait E1 (courant implicite) ; E2 devient courant avant le clic (2e contre-revue, constat 2).
        $ref = StatsReference::build();
        $admin = User::factory()->withRole(Role::Administrateur)->create();
        $ref->e1->forceFill(['is_current' => false])->save();
        $ref->e2->forceFill(['is_current' => true])->save();
        $dirs = $this->tempDirs();
        $headers = ['Accept' => 'application/json', 'Origin' => 'http://localhost'];
        $e1 = $ref->e1->id;

        foreach ([[$admin, '/api/v1/stats/export?format=csv&view=companies&current_event_id='.$e1], [$ref->x->user, '/api/v1/me/passages/export?format=csv&current_event_id='.$e1],
            [$admin, '/api/v1/stats/export?format=xlsx&current_event_id=none']] as [$user, $url]) {
            $this->app['auth']->forgetGuards();
            $this->actingAs($user, 'web')->get($url, $headers)->assertStatus(409)
                ->assertJsonPath('code', 'current_event_changed')->assertJsonPath('message', ExportOutdated::MESSAGE);
        }
        self::assertSame(0, ExportLog::query()->count());
        self::assertSame(0, AuditLog::query()->where('action', AuditAction::ExportPrepared)->count());
        self::assertSame($dirs, $this->tempDirs());

        // Écran à jour (E2), ou événement CHOISI (jamais remis en cause) : le fichier est préparé.
        $this->app['auth']->forgetGuards();
        $this->actingAs($admin, 'web')->get('/api/v1/stats/export?format=csv&view=companies&current_event_id='.$ref->e2->id, $headers)->assertOk()->streamedContent();
        $this->app['auth']->forgetGuards();
        $this->actingAs($admin, 'web')->get('/api/v1/stats/export?format=csv&view=companies&event_ids[]='.$e1.'&current_event_id=none', $headers)->assertOk()->streamedContent();
        $this->app['auth']->forgetGuards();
        $this->actingAs($ref->x->user, 'web')->get('/api/v1/me/passages/export?format=csv&current_event_id='.$ref->e2->id, $headers)->assertOk()->streamedContent();
        self::assertSame(3, ExportLog::query()->count());
        self::assertSame($dirs, $this->tempDirs());
    }

    public function test_mes_passages_et_journal_d_audit_telecharges_et_journalises(): void
    {
        $ref = StatsReference::build();
        $admin = User::factory()->withRole(Role::Administrateur)->create(['first_name' => 'Admin', 'last_name' => 'Fictif']);
        $dirs = $this->tempDirs();
        $headers = ['Accept' => 'application/json', 'Origin' => 'http://localhost'];

        $response = $this->actingAs($ref->x->user, 'web')->get('/api/v1/me/passages/export?format=csv&view=learners', $headers);
        $response->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
        self::assertMatchesRegularExpression('/^attachment; filename="jobdating-mes-passages-par-apprenant-20261216-1200\.csv"$/', (string) $response->headers->get('Content-Disposition'));
        $body = $response->streamedContent();
        self::assertSame((string) strlen($body), $response->headers->get('X-Export-Size'));
        self::assertStringStartsWith("\u{FEFF}\"Export : Mes passages – par apprenant\"", $body);

        $log = ExportLog::query()->sole();
        self::assertSame(['mes_passages', 'learners', 'csv', 2, $ref->x->user->id],
            [$log->type, $log->view, $log->format, $log->row_count, $log->user_id]); // A et B rencontrés par X
        self::assertSame('Événement', $log->filters[0]['label']);

        // Journal d'audit (TRA-01) : même action, catégorie « Imports et exports », auteur, IP, ligne d'export ;
        // aucune donnée du fichier (revue du code T-61, constat 1).
        $action = AuditLog::query()->where('action', AuditAction::ExportPrepared)->sole();
        self::assertSame(['imports_exports', 'export_log', $log->id, 'Mes passages (csv, par apprenant)', $ref->x->user->id],
            [$action->category->value, $action->subject_type, $action->subject_id, $action->subject_label, $action->user_id]);
        self::assertNotNull($action->ip);
        self::assertSame(['type' => 'mes_passages', 'view' => 'learners', 'format' => 'csv', 'row_count' => 2], $action->new_values);
        self::assertStringNotContainsString('Fictif-A', (string) json_encode($action->getAttributes()));

        // Filtres de l'URL transmis jusqu'au fichier : suite « À l'étude » → B seul.
        $this->app['auth']->forgetGuards();
        $response = $this->actingAs($ref->x->user, 'web')->get('/api/v1/me/passages/export?format=xlsx&view=passages&outcome=a_l_etude', $headers);
        $response->assertOk()->streamedContent();
        $filtered = ExportLog::query()->where('format', 'xlsx')->sole();
        self::assertSame(['passages', 1], [$filtered->view, $filtered->row_count]);
        self::assertContains(['label' => 'Suite envisagée', 'values' => ['À l’étude']], $filtered->filters);

        // Journal d'audit : une ligne fictive d'une autre catégorie que les créations de comptes.
        AuditLog::query()->create(['action' => AuditAction::LoginSucceeded, 'category' => AuditAction::LoginSucceeded->category(), 'created_at' => now()->subMinute()]);
        $category = AuditAction::LoginSucceeded->category();
        $this->app['auth']->forgetGuards();
        $response = $this->actingAs($admin, 'web')->get('/api/v1/audit-logs/export?format=csv&category='.$category->value, $headers);
        $response->assertOk()->streamedContent();
        $byCategory = ExportLog::query()->where('type', 'journal_audit')->sole();
        self::assertSame([['label' => 'Catégorie', 'values' => [$category->label()]]], $byCategory->filters);
        self::assertSame(DB::table('audit_logs')->where('category', $category->value)->count(), $byCategory->row_count);
        self::assertLessThan(DB::table('audit_logs')->count(), $byCategory->row_count);
        $byCategory->forceDelete();

        $this->app['auth']->forgetGuards();
        $response = $this->actingAs($admin, 'web')->get('/api/v1/audit-logs/export?format=xlsx', $headers);
        $response->assertOk()->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $body = $response->streamedContent();
        self::assertSame((string) strlen($body), $response->headers->get('X-Export-Size'));
        self::assertStringStartsWith('PK', $body);

        $audit = ExportLog::query()->where('type', 'journal_audit')->sole();
        self::assertSame([null, 'xlsx', $admin->id, 'Admin Fictif', []], [$audit->view, $audit->format, $audit->user_id, $audit->actor_label, $audit->filters]);
        // Toutes les lignes du journal, sauf l'action de CET export (écrite après la préparation du fichier).
        self::assertSame(DB::table('audit_logs')->count() - 1, $audit->row_count);

        // Consultation et export du journal filtré sur « Imports et exports » : les 4 exports y figurent.
        $this->app['auth']->forgetGuards();
        $listed = $this->actingAs($admin, 'web')->getJson('/api/v1/audit-logs?category=imports_exports', $headers)->assertOk()->json('data');
        self::assertSame(array_fill(0, 4, 'Export préparé'), array_column($listed, 'action_label'));
        $this->app['auth']->forgetGuards();
        $this->actingAs($admin, 'web')->get('/api/v1/audit-logs/export?format=csv&category=imports_exports', $headers)->assertOk()->streamedContent();
        self::assertSame(4, ExportLog::query()->latest('id')->firstOrFail()->row_count);

        self::assertSame($dirs, $this->tempDirs());
    }
}
