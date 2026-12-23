<?php

namespace Tests\Feature\FollowUps;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Stats\StatsTestCase;

/**
 * Base des tests du suivi des passages (T-44 ; plan v1.2, § 2.7). Jeu de référence FICTIF des statistiques
 * (StatsReference) : E1 (15/12/2026, courant) — p1 A–X 09:00 Adéquat avec entretien complémentaire SANS recruteur
 * (décision 15), p2 A–X 10:00 À évaluer (Adéquat), p3 B–X 14:00 À l'étude, p4 A–Y 09:30 Adéquat, c1 F–X 15:00 ANNULÉ ;
 * E2 (10/12/2025) — p5 A–X 11:00 Adéquat. Jour figé : 16/12/2026, heure du Maroc.
 */
abstract class FollowUpTestCase extends StatsTestCase
{
    protected User $cme;

    protected User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        $this->cme = User::factory()->withRole(Role::Cme)->create(['first_name' => 'Cme', 'last_name' => 'Fictive']);
        $this->direction = User::factory()->withRole(Role::Direction)->create();
    }

    /** @param array<string, mixed> $query */
    protected function followUps(array $query = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->admin, 'web')->getJson('/api/v1/follow-ups'.($query === [] ? '' : '?'.http_build_query($query)));
    }

    protected function detail(int $passageId, ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->admin, 'web')->getJson("/api/v1/follow-ups/{$passageId}");
    }

    /** @param array<string, mixed> $body */
    protected function setStatus(int $passageId, array $body, ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->cme, 'web')->patchJson("/api/v1/follow-ups/{$passageId}/status", $body);
    }

    /** Statut actuel (révision et statut affichés) lu par l'API, pour une écriture à jour. */
    protected function current(int $passageId): array
    {
        $data = $this->detail($passageId)->assertOk()->json('data');

        return ['expected_revision' => $data['revision'], 'expected_status' => $data['status']['value']];
    }

    /** @return list<int> */
    protected function rowIds(array $query = []): array
    {
        return array_column($this->followUps($query)->assertOk()->json('data'), 'id');
    }
}
