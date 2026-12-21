<?php

namespace Tests\Feature\Exports;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\ExportLog;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * Journal des exports (TRA-02 ; plan T-61 v1.4, § 2.3 et 2.5) : consultation réservée à l'administrateur,
 * filtres auteur / type / dates, pagination bornée ; purge à un an exactement, et rien d'autre. Données fictives.
 */
class ExportLogTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $cme;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-08 12:00:00', 'Africa/Casablanca'));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');
        $this->admin = User::factory()->withRole(Role::Administrateur)->create(['first_name' => 'Admin', 'last_name' => 'Fictif']);
        $this->cme = User::factory()->withRole(Role::Cme)->create(['first_name' => 'Cme', 'last_name' => 'Fictive']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function log(User $user, string $type, Carbon $at, ?string $view = null): ExportLog
    {
        return ExportLog::query()->forceCreate([
            'user_id' => $user->id, 'actor_label' => trim($user->first_name.' '.$user->last_name), 'type' => $type,
            'view' => $view, 'format' => 'csv', 'filters' => [['label' => 'Événement', 'values' => ['Fictif 2026-2027']]],
            'row_count' => 3, 'created_at' => $at,
        ]);
    }

    public function test_consultation_filtres_et_pagination(): void
    {
        $a = $this->log($this->admin, 'journal_audit', now()->subDays(10));
        $b = $this->log($this->cme, 'statistiques', now()->subDays(2), 'companies');
        $c = $this->log($this->cme, 'statistiques', now()->subHour(), 'complet');

        $this->actingAs($this->admin, 'web')->getJson('/api/v1/export-logs')->assertOk()
            ->assertJsonPath('data.0.id', $c->id)->assertJsonPath('data.1.id', $b->id)->assertJsonPath('data.2.id', $a->id)
            ->assertJsonPath('data.1.type_label', 'Statistiques')->assertJsonPath('data.1.view', 'companies')
            ->assertJsonPath('data.1.actor.label', 'Cme Fictive')->assertJsonPath('data.1.row_count', 3)
            ->assertJsonPath('data.1.filters.0.values.0', 'Fictif 2026-2027')
            ->assertJsonPath('meta.total', 3);

        $ids = fn (array $query) => array_column($this->actingAs($this->admin, 'web')->getJson('/api/v1/export-logs?'.http_build_query($query))->assertOk()->json('data'), 'id');
        self::assertSame([$c->id, $b->id], $ids(['user_id' => $this->cme->id]));
        self::assertSame([$a->id], $ids(['type' => 'journal_audit']));
        self::assertSame([$b->id], $ids(['from' => now()->subDays(3)->toDateString(), 'to' => now()->subDays(2)->toDateString()]));
        self::assertSame([$c->id], $ids(['per_page' => 1]));
        self::assertSame([$b->id], $ids(['per_page' => 1, 'page' => 2]));

        $this->actingAs($this->admin, 'web')->getJson('/api/v1/export-logs?type=autre')->assertUnprocessable()->assertJsonValidationErrors('type');
        $this->actingAs($this->admin, 'web')->getJson('/api/v1/export-logs?per_page=101')->assertUnprocessable()->assertJsonValidationErrors('per_page');
        $this->actingAs($this->admin, 'web')->getJson('/api/v1/export-logs?from=2026-12-08&to=2026-12-01')->assertUnprocessable()->assertJsonValidationErrors('to');

        $this->actingAs($this->admin, 'web')->getJson('/api/v1/export-logs/filters')->assertOk()
            ->assertJsonPath('data.authors.0.label', 'Admin Fictif')->assertJsonPath('data.authors.1.label', 'Cme Fictive')
            ->assertJsonCount(4, 'data.types')->assertJsonPath('data.types.1.value', 'mes_passages')
            ->assertJsonPath('data.types.3', ['value' => 'suivi_passages', 'label' => 'Suivi des passages']);
    }

    public function test_reserve_a_l_administrateur(): void
    {
        $this->getJson('/api/v1/export-logs')->assertUnauthorized();
        foreach ([Role::Cme, Role::Direction, Role::Entreprise, Role::Apprenant] as $role) {
            $user = User::factory()->withRole($role)->create();
            $this->actingAs($user, 'web')->getJson('/api/v1/export-logs')->assertForbidden();
            $this->actingAs($user, 'web')->getJson('/api/v1/export-logs/filters')->assertForbidden();
            $this->app['auth']->forgetGuards();
        }
    }

    public function test_purge_a_un_an_exactement_et_rien_d_autre(): void
    {
        $old = $this->log($this->admin, 'statistiques', now()->subYear()->subSecond());
        $limit = $this->log($this->admin, 'statistiques', now()->subYear()->addSecond());
        // Exactement un an : conservée (purge strictement au-delà d'un an ; contre-revue, cas à la seconde exacte).
        $exact = $this->log($this->admin, 'statistiques', now()->subYear());
        $recent = $this->log($this->cme, 'mes_passages', now()->subMonths(11));
        $audit = AuditLog::query()->create([
            'action' => AuditAction::AccountUpdated, 'category' => AuditAction::AccountUpdated->category(),
            'created_at' => now()->subYears(2),
        ]);
        $users = User::query()->count();

        $this->artisan('export-logs:purge')->assertSuccessful();

        $this->assertDatabaseMissing('export_logs', ['id' => $old->id]);
        $this->assertDatabaseHas('export_logs', ['id' => $limit->id]);
        $this->assertDatabaseHas('export_logs', ['id' => $exact->id]);
        $this->assertDatabaseHas('export_logs', ['id' => $recent->id]);
        // Aucune autre donnée touchée (le journal d'audit a sa propre purge).
        $this->assertDatabaseHas('audit_logs', ['id' => $audit->id]);
        self::assertSame($users, User::query()->count());
    }
}
