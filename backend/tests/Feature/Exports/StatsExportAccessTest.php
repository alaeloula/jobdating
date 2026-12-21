<?php

namespace Tests\Feature\Exports;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\Exports\ExportRunner;
use App\Support\PrivateTemp;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\Stats\StatsTestCase;

/**
 * Droits et gardes de l'export des statistiques (plan T-61 v1.4, § 2.4 et 2.5). Sous la transaction des tests :
 * un téléchargement AUTORISÉ y est refusé par la garde (décision 11) — ce qui teste justement cette garde.
 * Les téléchargements réussis sont dans `StatsExportDownloadTest` (données validées).
 */
class StatsExportAccessTest extends StatsTestCase
{
    private const QUERIES = [
        'complet' => ['format' => 'xlsx'],
        'passages' => ['format' => 'csv', 'view' => 'passages'],
        'companies' => ['format' => 'csv', 'view' => 'companies'],
        'learners' => ['format' => 'csv', 'view' => 'learners'],
    ];

    /** @param array<string, mixed> $query */
    private function export(array $query, ?User $as = null, string $method = 'GET'): TestResponse
    {
        $this->app['auth']->forgetGuards();
        $url = '/api/v1/stats/export?'.http_build_query($query);

        return $this->actingAs($as ?? $this->admin, 'web')->call($method, $url, [], [], [], ['HTTP_ACCEPT' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost']);
    }

    private function tempDirs(): int
    {
        return is_dir(PrivateTemp::root()) ? count(File::directories(PrivateTemp::root())) : 0;
    }

    public function test_roles_refuses_quels_que_soient_les_parametres(): void
    {
        $direction = User::factory()->withRole(Role::Direction)->create();
        $this->withoutMiddleware(ThrottleRequests::class);
        foreach (self::QUERIES as $view => $query) {
            // Direction : export autorisé (CDC 3.1, T-62) — la garde de transaction des tests répond 500, jamais 403.
            self::assertSame(500, $this->export($query, $direction)->status(), $view);
            $this->export($query + ['company_ids' => [$this->ref->x->id]], $this->ref->x->user)->assertForbidden();
            $this->export($query, $this->ref->a->user)->assertForbidden();
        }
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/stats/export?format=xlsx')->assertUnauthorized();
        self::assertSame(0, ExportLog::query()->count());
    }

    public function test_permissions_vue_par_vue_cumul_pour_l_excel_complet(): void
    {
        $cases = [
            Permission::ExportsCreate->value => ['complet', 'passages', 'companies', 'learners'],
            Permission::DashboardGlobal->value => ['complet', 'passages'],
            Permission::StatsCompanies->value => ['complet', 'companies'],
            Permission::StatsLearners->value => ['complet', 'passages', 'learners'],
            Permission::EvaluationsView->value => ['complet', 'passages'],
        ];
        // Limite de débit testée à part : ici, 20 appels dans le même test.
        $this->withoutMiddleware(ThrottleRequests::class);
        $cme = User::factory()->withRole(Role::Cme)->create();
        $role = SpatieRole::findByName(Role::Cme->value, 'web');
        foreach ($cases as $permission => $refused) {
            $role->revokePermissionTo($permission);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            $cme->unsetRelation('roles')->unsetRelation('permissions');

            foreach (self::QUERIES as $view => $query) {
                $status = $this->export($query, $cme)->status();
                // Autorisé : la garde de transaction (tests) répond 500 ; refusé : 403. Jamais de fichier.
                self::assertSame(in_array($view, $refused, true) ? 403 : 500, $status, "{$permission} / {$view}");
            }
            self::assertSame(0, ExportLog::query()->count());
            $role->givePermissionTo($permission);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
        }
    }

    public function test_validation(): void
    {
        foreach ([[], ['format' => 'pdf'], ['format' => 'csv'], ['format' => 'csv', 'view' => 'detail'], ['format' => 'xlsx', 'tab' => 'x'],
            ['format' => 'xlsx', 'outcomes' => ['bidon']], ['format' => 'xlsx', 'company_ids' => ['99999999999999999999']], ['format' => 'xlsx', 'current_event_id' => 'abc'], ['format' => 'xlsx', 'current_event_id' => '0']] as $query) {
            $this->export($query)->assertUnprocessable();
        }
        // Tri d'un autre onglet refusé, comme par la liste correspondante (revue du code T-61, constat 6).
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->stats('companies', ['sort' => 'cv'])->assertUnprocessable();
        foreach ([['format' => 'csv', 'view' => 'companies', 'sort' => 'cv'], ['format' => 'xlsx', 'tab' => 'learners', 'sort' => 'retained'],
            ['format' => 'csv', 'view' => 'passages', 'sort' => 'name'], ['format' => 'xlsx', 'sort' => 'passages']] as $query) {
            $this->export($query)->assertUnprocessable()->assertJsonValidationErrors('sort');
        }
        self::assertSame(0, ExportLog::query()->count());
    }

    public function test_head_refuse_avant_toute_preparation(): void
    {
        $before = $this->tempDirs();
        $response = $this->export(['format' => 'xlsx'], method: 'HEAD');

        $response->assertStatus(405)->assertHeader('Allow', 'GET');
        // Avant toute validation de paramètres, sur les trois routes (revue du code T-61, constat 7).
        $this->withoutMiddleware(ThrottleRequests::class);
        foreach ([[], ['format' => 'pdf', 'outcomes' => ['bidon']]] as $query) {
            $this->export($query, method: 'HEAD')->assertStatus(405);
            $this->app['auth']->forgetGuards();
            $this->actingAs($this->ref->x->user, 'web')->call('HEAD', '/api/v1/me/passages/export?'.http_build_query($query), [], [], [], ['HTTP_ACCEPT' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost'])->assertStatus(405);
            $this->app['auth']->forgetGuards();
            $this->actingAs($this->admin, 'web')->call('HEAD', '/api/v1/audit-logs/export?'.http_build_query($query + ['category' => 'bidon']), [], [], [], ['HTTP_ACCEPT' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost'])->assertStatus(405);
        }
        self::assertSame($before, $this->tempDirs());
        self::assertSame(0, ExportLog::query()->count());
    }

    public function test_transaction_deja_ouverte_refus_sans_allocation(): void
    {
        $before = $this->tempDirs();
        $response = $this->export(['format' => 'xlsx']);

        $response->assertStatus(500)->assertJsonPath('message', ExportRunner::FAILED);
        self::assertNull($response->headers->get('X-Export-Size'));
        self::assertSame($before, $this->tempDirs());
        self::assertSame(0, ExportLog::query()->count());
        // La transaction de l'appelant (celle du test) reste ouverte, ni validée ni annulée.
        self::assertSame(1, DB::connection()->transactionLevel());
    }

    public function test_limite_de_dix_exports_par_minute(): void
    {
        for ($i = 1; $i <= 10; $i++) {
            self::assertNotSame(429, $this->export(['format' => 'csv', 'view' => 'companies'])->status());
        }
        $this->export(['format' => 'csv', 'view' => 'companies'])->assertStatus(429)->assertJsonPath('code', 'too_many_requests');
    }
}
