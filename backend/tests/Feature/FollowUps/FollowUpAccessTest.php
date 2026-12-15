<?php

namespace Tests\Feature\FollowUps;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\ExportLog;
use App\Models\PassageFollowUpComment;
use App\Models\User;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;

/**
 * Droits du suivi des passages (T-44 ; plan v1.2, décision 3, § 2.4) : lecture administrateur, CME, Direction ;
 * écriture administrateur et CME ; jamais l'entreprise ni l'apprenant, quels que soient les paramètres.
 */
class FollowUpAccessTest extends FollowUpTestCase
{
    private function hit(string $method, string $uri, ?User $as, array $body = []): TestResponse
    {
        $this->app['auth']->forgetGuards();
        if ($as !== null) {
            $this->actingAs($as, 'web');
        }

        return $this->json($method, '/api/v1'.$uri, $body);
    }

    /** @return list<array{string, string, array<string, mixed>, bool}> méthode, adresse, corps, écriture */
    private function routes(): array
    {
        $p = $this->ref->p['p3']->id;
        $c = PassageFollowUpComment::query()->forceCreate(['passage_id' => $p, 'user_id' => $this->admin->id, 'author_label' => 'Admin', 'body' => 'Fictif'])->id;

        return [
            ['GET', '/follow-ups', [], false],
            ['GET', '/follow-ups/options', [], false],
            ['GET', "/follow-ups/{$p}", [], false],
            ['PATCH', "/follow-ups/{$p}/status", ['status' => 'abandonne', 'expected_revision' => 0, 'expected_status' => 'en_cours'], true],
            ['POST', "/follow-ups/{$p}/comments", ['body' => 'Fictif'], true],
            ['PATCH', "/follow-ups/{$p}/comments/{$c}", ['body' => 'Fictif corrigé'], true],
        ];
    }

    public function test_cinq_roles_sur_toutes_les_routes(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $routes = $this->routes();
        $company = $this->ref->x->user;
        $learner = $this->ref->a->user;
        foreach ($routes as [$method, $uri, $body, $write]) {
            $this->hit($method, $uri, null, $body)->assertUnauthorized();
            $this->hit($method, $uri, $company, $body + ['company_ids' => [$this->ref->x->id]])->assertForbidden();
            $this->hit($method, $uri, $learner, $body)->assertForbidden();
            $this->hit($method, $uri, $this->direction, $body)->assertStatus($write ? 403 : 200);
        }
        foreach ([$this->admin, $this->cme] as $user) {
            foreach ($routes as [$method, $uri, $body]) {
                $status = $this->hit($method, $uri, $user, $body)->status();
                // Le statut a déjà été changé par le premier rôle : 409 attendu ensuite (droit accordé). Le commentaire
                // corrigé appartient à l'administrateur : la CME, qui n'en est pas l'auteur, reçoit 403.
                $foreign = $user === $this->cme && str_contains($uri, '/comments/');
                self::assertContains($status, $foreign ? [403] : [200, 201, 409], "{$method} {$uri}");
            }
        }
        // Export : entreprise et apprenant refusés ; Direction autorisée (garde de transaction des tests → 500).
        $this->hit('GET', '/follow-ups/export?format=csv', $company)->assertForbidden();
        $this->hit('GET', '/follow-ups/export?format=csv', $learner)->assertForbidden();
        $this->hit('GET', '/follow-ups/export?format=csv', $this->direction)->assertStatus(500);
        $this->hit('HEAD', '/follow-ups/export', $this->cme)->assertStatus(405);
        self::assertSame(0, ExportLog::query()->count());
    }

    public function test_retrait_de_chaque_permission(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $role = SpatieRole::findByName(Role::Cme->value, 'web');
        $p = $this->ref->p['p3']->id;
        $cases = [
            Permission::FollowUpView->value => [['GET', '/follow-ups'], ['GET', "/follow-ups/{$p}"], ['GET', '/follow-ups/export?format=xlsx']],
            Permission::FollowUpManage->value => [['PATCH', "/follow-ups/{$p}/status"], ['POST', "/follow-ups/{$p}/comments"]],
            Permission::ExportsCreate->value => [['GET', '/follow-ups/export?format=csv']],
        ];
        foreach ($cases as $permission => $refused) {
            $role->revokePermissionTo($permission);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            $this->cme->unsetRelation('roles')->unsetRelation('permissions');
            foreach ($refused as [$method, $uri]) {
                $this->hit($method, $uri, $this->cme, ['body' => 'x', 'status' => 'abandonne', 'expected_revision' => 0, 'expected_status' => 'en_cours'])->assertForbidden();
            }
            $role->givePermissionTo($permission);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
            $this->cme->unsetRelation('roles')->unsetRelation('permissions');
        }
        // Retrait de follow_up.manage : la lecture reste possible.
        $role->revokePermissionTo(Permission::FollowUpManage->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $this->cme->unsetRelation('roles')->unsetRelation('permissions');
        $this->hit('GET', '/follow-ups', $this->cme)->assertOk();
    }
}
