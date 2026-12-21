<?php

namespace Tests\Feature\Stats;

use App\Enums\Role;
use App\Models\Event;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/**
 * Base des tests des statistiques (plan T-60 v1.2, § 2.4). Données fictives (StatsReference).
 * Jour figé : 16/12/2026, heure du Maroc (lendemain de l'événement courant).
 */
abstract class StatsTestCase extends TestCase
{
    use RefreshDatabase;

    protected StatsReference $ref;

    protected User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-16 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');
        $this->ref = StatsReference::build();
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @param array<string, mixed> $query */
    protected function stats(string $path, array $query = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->admin, 'web')->getJson('/api/v1/stats/'.$path.($query === [] ? '' : '?'.http_build_query($query)));
    }

    /** Les deux événements de l'exemple 5.1. @return array{event_ids: list<int>} */
    protected function both(): array
    {
        return ['event_ids' => [$this->ref->e1->id, $this->ref->e2->id]];
    }

    /**
     * Ligne d'une liste repérée par son identifiant.
     *
     * @param  list<array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    protected static function row(array $rows, int $id): array
    {
        foreach ($rows as $row) {
            if ($row['id'] === $id) {
                return $row;
            }
        }
        self::fail("Ligne {$id} absente.");
    }

    /** @param list<array<string, mixed>> $rows @return list<int> */
    protected static function ids(array $rows): array
    {
        return array_map(fn (array $r) => $r['id'], $rows);
    }
}
