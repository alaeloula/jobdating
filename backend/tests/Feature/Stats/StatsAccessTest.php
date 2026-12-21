<?php

namespace Tests\Feature\Stats;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\Evaluation;
use App\Models\Passage;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;

/**
 * Droits (CDC 5.8, RG-FIL-04), validation, listes des filtres et budget de requêtes (plan T-60 v1.2, § 2.3-2.4).
 */
class StatsAccessTest extends StatsTestCase
{
    /** @return array<string, string> */
    private function paths(): array
    {
        return [
            'overview' => 'overview', 'options' => 'options', 'learner-options' => 'learner-options',
            'companies' => 'companies', 'company' => "companies/{$this->ref->x->id}", 'learners' => 'learners', 'detail' => "learners/{$this->ref->a->id}",
        ];
    }

    public function test_droits_par_role(): void
    {
        $cme = User::factory()->withRole(Role::Cme)->create();
        $direction = User::factory()->withRole(Role::Direction)->create();

        foreach ($this->paths() as $label => $path) {
            $this->stats($path)->assertOk();
            $this->stats($path, as: $cme)->assertOk();
            // Direction : lecture (T-62), mêmes résultats que l'administrateur ; entreprise et apprenant :
            // jamais, quel que soit le paramètre (RG-FIL-04).
            self::assertSame($this->stats($path)->json(), $this->stats($path, as: $direction)->assertOk()->json(), $label);
            $this->stats($path, ['company_ids' => [$this->ref->x->id]], $this->ref->x->user)->assertForbidden();
            $this->stats($path, ['learner_ids' => [$this->ref->a->id]], $this->ref->a->user)->assertForbidden();
        }

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/stats/overview')->assertUnauthorized();
    }

    public function test_permission_retiree(): void
    {
        $cme = User::factory()->withRole(Role::Cme)->create();
        $revoke = function (Permission $permission): void {
            SpatieRole::findByName(Role::Cme->value, 'web')->revokePermissionTo($permission->value);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
        };
        $status = fn () => array_map(fn (string $path) => $this->stats($path, as: $cme)->status(), $this->paths());

        $revoke(Permission::EvaluationsView);
        self::assertSame(['overview' => 200, 'options' => 200, 'learner-options' => 200, 'companies' => 200, 'company' => 403, 'learners' => 200, 'detail' => 403], $status());
        $revoke(Permission::StatsLearners);
        self::assertSame(['overview' => 200, 'options' => 200, 'learner-options' => 200, 'companies' => 200, 'company' => 403, 'learners' => 403, 'detail' => 403], $status());
        $revoke(Permission::StatsCompanies);
        self::assertSame(['overview' => 200, 'options' => 200, 'learner-options' => 200, 'companies' => 403, 'company' => 403, 'learners' => 403, 'detail' => 403], $status());
        $revoke(Permission::DashboardGlobal);
        self::assertSame(['overview' => 403, 'options' => 403, 'learner-options' => 403, 'companies' => 403, 'company' => 403, 'learners' => 403, 'detail' => 403], $status());
    }

    public function test_permission_retiree_a_la_direction(): void
    {
        $direction = User::factory()->withRole(Role::Direction)->create();
        $revoke = function (Permission $permission): void {
            SpatieRole::findByName(Role::Direction->value, 'web')->revokePermissionTo($permission->value);
            app(PermissionRegistrar::class)->forgetCachedPermissions();
        };
        $status = fn () => array_map(fn (string $path) => $this->stats($path, as: $direction)->status(), $this->paths());

        self::assertSame(['overview' => 200, 'options' => 200, 'learner-options' => 200, 'companies' => 200, 'company' => 200, 'learners' => 200, 'detail' => 200], $status());
        $revoke(Permission::EvaluationsView);
        self::assertSame(['overview' => 200, 'options' => 200, 'learner-options' => 200, 'companies' => 200, 'company' => 403, 'learners' => 200, 'detail' => 403], $status());
        $revoke(Permission::StatsLearners);
        $revoke(Permission::StatsCompanies);
        self::assertSame(['overview' => 200, 'options' => 200, 'learner-options' => 200, 'companies' => 403, 'company' => 403, 'learners' => 403, 'detail' => 403], $status());
        $revoke(Permission::DashboardGlobal);
        self::assertSame(['overview' => 403, 'options' => 403, 'learner-options' => 403, 'companies' => 403, 'company' => 403, 'learners' => 403, 'detail' => 403], $status());
    }

    public function test_validation(): void
    {
        $invalid = [
            'overview' => [
                ['event_ids' => '1'], ['event_ids' => [0]], ['event_ids' => ['abc']], ['company_ids' => [1, 1]],
                ['outcomes' => ['bidon']], ['statuses' => [Passage::CANCELLED]], ['quick' => 'tous'],
                ['learner_ids' => range(1, 201)],
                // Au-delà d'un entier : refusé (422), jamais ignoré en silence.
                ['company_ids' => ['99999999999999999999']],
            ],
            'companies' => [['sort' => 'cv'], ['sort' => 'bidon'], ['direction' => 'haut']],
            'learners' => [['sort' => 'retained'], ['page' => 0], ['page' => 'deux']],
            'learner-options' => [['search' => str_repeat('a', 101)], ['ids' => ['x']]],
        ];
        foreach ($invalid as $path => $cases) {
            foreach ($cases as $query) {
                $this->stats($path, $query)->assertUnprocessable();
            }
        }
        $this->stats('learners', ['sort' => 'cv', 'direction' => 'desc', 'quick' => 'retenus', 'page' => 1])->assertOk();
        $this->stats('companies', ['sort' => 'interested_learners', 'direction' => 'asc'])->assertOk();
    }

    public function test_listes_des_filtres(): void
    {
        $r = $this->ref;
        $json = $this->stats('options')->assertOk()->json();

        self::assertSame([$r->e1->id, $r->e2->id, $r->e3->id], self::ids($json['events']));
        self::assertSame([true, false, false], array_column($json['events'], 'current'));
        self::assertSame(['Entreprise X fictive', 'Entreprise Y fictive', 'Entreprise Z fictive'], array_column($json['companies'], 'label'));
        self::assertSame(['JAV – Java fictif', 'PHP – PHP fictif'], array_column($json['filieres'], 'label'));
        self::assertSame(['Campus Nord', 'Campus Sud'], array_column($json['campuses'], 'label'));
        self::assertSame(['Stage fictif', 'Emploi fictif'], array_column($json['opportunities'], 'label'));

        // Recherche : 20 au plus ; libellés des identifiants déjà choisis renvoyés même hors recherche.
        $search = $this->stats('learner-options', ['search' => 'Fictif-A', 'ids' => [$r->b->id]])->assertOk()->json();
        self::assertSame([$r->a->id], self::ids($search['data']));
        self::assertSame([['id' => $r->b->id, 'label' => 'Fictif-B Prénom B']], $search['selected']);
        self::assertSame([$r->a->id], self::ids($this->stats('learner-options', ['search' => 'Prénom A Fictif'])->json('data')));
        self::assertSame([], $this->stats('learner-options', ['search' => '%'])->json('data'));
        for ($i = 1; $i <= 25; $i++) {
            $r->learner("Q{$i}", 'JAV', 'Sud', [$r->e1]);
        }
        self::assertCount(20, $this->stats('learner-options', ['search' => 'Fictif'])->json('data'));
    }

    public function test_recherche_d_apprenants_reduite_par_les_filtres(): void
    {
        $r = $this->ref;
        $found = fn (array $q) => self::ids($this->stats('learner-options', ['search' => 'Fictif'] + $q)->assertOk()->json('data'));

        // Événement courant par défaut : inscrits non retirés (G exclu), comptes désactivé et supprimé compris.
        self::assertSame([$r->a->id, $r->b->id, $r->c->id, $r->d->id, $r->f->id], $found([]));
        self::assertSame([$r->b->id, $r->d->id], $found(['filiere_ids' => [$r->filiere['PHP']->id]]));
        self::assertSame([$r->a->id, $r->d->id, $r->f->id], $found(['campus_ids' => [$r->campus['Nord']->id]]));
        self::assertSame([$r->d->id], $found(['filiere_ids' => [$r->filiere['PHP']->id], 'campus_ids' => [$r->campus['Nord']->id]]));
        self::assertSame([$r->a->id, $r->c->id, $r->f->id], $found(['class_ids' => [$r->class['JAV']->id]]));
        // Événement choisi : seuls ses inscrits (E2 : A et D).
        self::assertSame([$r->a->id, $r->d->id], $found(['event_ids' => [$r->e2->id]]));
        // Un apprenant déjà choisi n'est jamais retiré de l'apprenant filtré : son libellé reste renvoyé.
        $json = $this->stats('learner-options', ['search' => 'Fictif', 'filiere_ids' => [$r->filiere['PHP']->id], 'learner_ids' => [$r->a->id], 'ids' => [$r->a->id]])->json();
        self::assertSame([$r->b->id, $r->d->id], self::ids($json['data']));
        self::assertSame([['id' => $r->a->id, 'label' => 'Fictif-A Prénom A']], $json['selected']);
    }

    public function test_budget_de_requetes_constant(): void
    {
        $r = $this->ref;
        $queries = function (string $path, array $query = []): int {
            $this->app['auth']->forgetGuards();
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAs($this->admin, 'web')->getJson('/api/v1/stats/'.$path.'?'.http_build_query($query))->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        $cases = [
            ['overview', $this->both()], ['overview', ['company_ids' => [$r->x->id], 'opportunity_ids' => [$r->stage->id]]],
            ['companies', $this->both()], ['learners', $this->both()], ['learners', ['quick' => 'sans_passage']],
            ["learners/{$r->a->id}", $this->both()], ["companies/{$r->x->id}", $this->both()], ['options', []], ['learner-options', ['search' => 'Fictif', 'ids' => [$r->a->id]]],
        ];
        $queries('options'); // échauffement : premier chargement du cache des permissions
        $before = array_map(fn (array $c) => $queries(...$c), $cases);

        // 100 passages de plus, avec évaluations, opportunités et étiquettes, dont 30 pour A.
        $learners = [$r->a];
        for ($i = 1; $i <= 9; $i++) {
            $learners[] = $r->learner("V{$i}", $i % 2 ? 'JAV' : 'PHP', $i % 2 ? 'Nord' : 'Sud', [$r->e1, $r->e2]);
        }
        $companies = [$r->x, $r->y, $r->z];
        for ($i = 0; $i < 100; $i++) {
            $learner = $i < 30 ? $r->a : $learners[1 + $i % 9];
            $r->passage($learner, $companies[$i % 3], $i % 4 ? $r->e1 : $r->e2, sprintf('%02d:%02d', 8 + intdiv($i, 12), ($i % 12) * 5),
                $i % 5 ? Passage::EVALUATED : Passage::TO_EVALUATE,
                ['outcome' => array_keys(Evaluation::OUTCOMES)[$i % 3], 'level_technical' => 1 + $i % 4, 'comment' => "Commentaire fictif {$i}"],
                $i % 2 ? $r->emploi : $r->stage, [$r->rigueur, $r->oral]);
        }

        $after = array_map(fn (array $c) => $queries(...$c), $cases);
        self::assertSame($before, $after);
        self::assertLessThanOrEqual(30, max($after));
    }
}
