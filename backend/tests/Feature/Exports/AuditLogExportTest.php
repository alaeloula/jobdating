<?php

namespace Tests\Feature\Exports;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\Exports\AuditLogExport;
use App\Services\Exports\ExportRunner;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Support\ExportFile;
use Tests\TestCase;

/**
 * Export du journal d'audit (plan T-61 v1.4, § 2.5) : fichier = TOUTES les lignes filtrées de l'écran
 * (plus de 50, donc au-delà d'une page), en Excel et en CSV ; mentions ; neutralisation ; droits.
 * Données fictives.
 */
class AuditLogExportTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-08 12:00:00', 'Africa/Casablanca'));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');
        $this->admin = User::factory()->withRole(Role::Administrateur)->create(['first_name' => 'Admin', 'last_name' => 'Fictif']);

        // 70 lignes fictives : deux catégories, auteurs, éléments, valeurs ; une ligne « piégée ».
        for ($i = 0; $i < 70; $i++) {
            $action = $i % 2 === 0 ? AuditAction::AccountUpdated : AuditAction::LoginSucceeded;
            AuditLog::query()->create([
                'user_id' => $this->admin->id,
                'actor_label' => $i === 3 ? '=Auteur fictif' : 'Admin Fictif (admin'.$i.')',
                'action' => $action, 'category' => $action->category(),
                'subject_type' => $i % 3 === 0 ? 'user' : null,
                'subject_id' => $i % 3 === 0 ? 1000 + $i : null,
                'subject_label' => $i % 3 === 0 ? '@Élément fictif '.$i : null,
                'old_values' => $i % 5 === 0 ? ['nom' => 'Avant '.$i] : null,
                'new_values' => $i % 5 === 0 ? ['nom' => 'Après '.$i, 'liste' => ['a/b']] : null,
                'ip' => '192.0.2.'.($i % 250),
                'created_at' => now()->subMinutes(10 * $i),
            ]);
        }
        Carbon::setTestNow(now()->addMinute());
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array{sheets: array<string, list<list<mixed>>>, rows: int, summary: list<array{label: string, values: list<string>}>}
     */
    private function export(array $filters, string $format): array
    {
        $prepared = app(ExportRunner::class)->prepare(new AuditLogExport($filters, $format), $this->admin);
        try {
            return ['sheets' => ExportFile::read($prepared->path), 'rows' => $prepared->rowCount, 'summary' => $prepared->filters];
        } finally {
            $prepared->dir->release();
        }
    }

    /**
     * Toutes les lignes de l'écran pour ces filtres (pages de 100), mises en forme comme le fichier.
     *
     * @param  array<string, mixed>  $filters
     * @return list<list<mixed>>
     */
    private function screen(array $filters): array
    {
        $json = fn (?array $v) => $v === null || $v === [] ? null : json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $neutral = fn (?string $v) => $v !== null && preg_match('/^[=+\-@\t\r]/', $v) === 1 ? "'".$v : $v;
        $rows = [];
        $page = 1;
        do {
            $response = $this->actingAs($this->admin, 'web')->getJson('/api/v1/audit-logs?'.http_build_query($filters + ['per_page' => 30, 'page' => $page]))->assertOk();
            foreach ($response->json('data') as $r) {
                $rows[] = [
                    Carbon::parse($r['created_at'])->setTimezone('Africa/Casablanca')->format('d/m/Y H:i'),
                    $neutral($r['actor']['label'] ?? null), $r['category_label'], $r['action_label'],
                    $r['subject']['type'] ?? null, $r['subject']['id'] ?? null, $neutral($r['subject']['label'] ?? null),
                    $json($r['old_values']), $json($r['new_values']), $r['ip'],
                ];
            }
            $page++;
        } while ($page <= $response->json('meta.last_page'));

        return $rows;
    }

    /** @param list<list<mixed>> $rows @return list<list<mixed>> */
    private static function normalize(array $rows, bool $csv): array
    {
        return array_map(function (array $row) use ($csv): array {
            $row = array_pad($row, count(AuditLogExport::HEADER), null);

            return array_map(fn ($v) => $csv && is_int($v) ? (string) $v : $v, $row);
        }, $rows);
    }

    public function test_fichier_egal_toutes_les_lignes_filtrees_de_l_ecran(): void
    {
        $category = AuditAction::AccountUpdated->category()->value;
        foreach ([[], ['category' => $category], ['category' => $category, 'from' => '2026-12-08', 'to' => '2026-12-08']] as $filters) {
            $expected = $this->screen($filters);
            foreach (['xlsx', 'csv'] as $format) {
                $file = $this->export($filters, $format);
                $sheet = $format === 'xlsx' ? $file['sheets']['Journal d’audit'] : $file['sheets']['csv'];
                $table = ExportFile::table($sheet, $format === 'csv');
                $label = json_encode($filters).' '.$format;

                self::assertSame(AuditLogExport::HEADER, $table['header'], $label);
                self::assertSame(self::normalize($expected, $format === 'csv'), self::normalize($table['rows'], $format === 'csv'), $label);
                self::assertSame(count($expected), $file['rows'], $label);
            }
        }
        // Sans filtre : toutes les lignes (70 fictives + celles des comptes créés), au-delà de la page par défaut (50).
        self::assertGreaterThan(70, AuditLog::query()->count());
        self::assertCount(AuditLog::query()->count(), $this->screen([]));
    }

    public function test_mentions_et_resume_des_filtres(): void
    {
        $category = AuditAction::AccountUpdated->category();
        $filters = ['category' => $category->value, 'user_id' => $this->admin->id, 'from' => '2026-12-01', 'to' => '2026-12-08'];

        $file = $this->export($filters, 'xlsx');
        $flat = array_map(fn (array $r) => implode('|', array_filter($r, fn ($v) => $v !== null)), $file['sheets']['Filtres appliqués']);
        self::assertContains('Export|Journal d’audit', $flat);
        self::assertContains('Catégorie|'.$category->label(), $flat);
        self::assertContains('Du|01/12/2026', $flat);
        self::assertContains('Au|08/12/2026', $flat);
        self::assertContains('Par|Admin Fictif', $flat);
        self::assertSame(['Catégorie', 'Auteur', 'Du', 'Au'], array_column($file['summary'], 'label'));

        $csv = $this->export([], 'csv')['sheets']['csv'];
        self::assertSame('Export : Journal d’audit', $csv[0][0]);
        self::assertSame('Filtres : aucun', $csv[1][0]);
        self::assertStringStartsWith('Généré le 08/12/2026 à 12:01 (heure du Maroc) par Admin Fictif', (string) $csv[2][0]);
    }

    private function exportCall(User $as, array $query, string $method = 'GET'): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as, 'web')->call($method, '/api/v1/audit-logs/export?'.http_build_query($query), [], [], [],
            ['HTTP_ACCEPT' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost']);
    }

    public function test_droits_validation_et_head(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        foreach ([Role::Cme, Role::Direction, Role::Entreprise, Role::Apprenant] as $role) {
            $this->exportCall(User::factory()->withRole($role)->create(), ['format' => 'xlsx'])->assertForbidden();
        }
        $this->exportCall($this->admin, ['format' => 'pdf'])->assertUnprocessable()->assertJsonValidationErrors('format');
        $this->exportCall($this->admin, ['format' => 'csv', 'category' => 'inconnue'])->assertUnprocessable()->assertJsonValidationErrors('category');
        $this->exportCall($this->admin, ['format' => 'csv'], 'HEAD')->assertStatus(405);
        // Autorisé : la garde de transaction (tests) répond 500, sans fichier.
        $this->exportCall($this->admin, ['format' => 'csv'])->assertStatus(500);

        $role = SpatieRole::findByName(Role::Administrateur->value, 'web');
        $role->revokePermissionTo(Permission::ExportsCreate->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $this->admin->unsetRelation('roles')->unsetRelation('permissions');
        foreach (['xlsx', 'csv'] as $format) {
            $this->exportCall($this->admin, ['format' => $format])->assertForbidden();
        }
        self::assertSame(0, ExportLog::query()->count());
    }
}
