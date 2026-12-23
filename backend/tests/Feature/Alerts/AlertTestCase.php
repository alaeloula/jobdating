<?php

namespace Tests\Feature\Alerts;

use App\Enums\Role;
use App\Models\AlertSettings;
use App\Models\Event;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Stats\StatsTestCase;

/**
 * Base des tests des alertes (T-42). Données FICTIVES (StatsReference), jour J de E1 : 15/12/2026, 14:02 au Maroc.
 * Inscrits : A (Nord, 3 passages), B (Sud, 1), C (Sud, 0), D (Nord, 0, compte désactivé), F (Nord, 1 passage
 * ANNULÉ, compte supprimé) ; G est retiré. Entreprises : X (3 passages, 1 « À évaluer »), Y (1), Z (0).
 */
abstract class AlertTestCase extends StatsTestCase
{
    protected User $cme;

    protected User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        $this->cme = User::factory()->withRole(Role::Cme)->create();
        $this->direction = User::factory()->withRole(Role::Direction)->create();
        $this->at('14:02');
    }

    protected function at(string $time, string $day = '2026-12-15'): void
    {
        Carbon::setTestNow(Carbon::parse("{$day} {$time}", Event::TIMEZONE));
    }

    /** @param array<string, mixed> $body */
    protected function api(string $method, string $uri = '', array $body = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->cme, 'web')->json($method, '/api/v1/alerts'.$uri, $body);
    }

    /** @param array<string, mixed> $values */
    protected function configure(array $values): void
    {
        AlertSettings::current()->forceFill($values)->save();
    }

    /** @return list<int> identifiants des lignes d'une liste */
    protected function listed(string $list, string $filters = ''): array
    {
        return array_column($this->api('GET', "?list={$list}{$filters}")->assertOk()->json('rows'), 'id');
    }
}
