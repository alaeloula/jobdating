<?php

namespace Tests\Feature\Companies;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/**
 * Entreprises en consultation pour la Direction (CDC 3.1, plan T-62 v1.3, §§ 2.2 et 2.3) : liste et fiche
 * sans aucune donnée du compte, recherche sur le nom seulement, aucune écriture ; l'entreprise et
 * l'apprenant, qui ont `companies.view` pour leur propre périmètre, restent refusés. Données fictives.
 */
class CompaniesDirectionTest extends TestCase
{
    use RefreshDatabase;

    /** Clés exactes de la fiche en consultation (liste blanche). */
    private const READ_KEYS = ['id', 'name', 'sector', 'description', 'website', 'contact_name', 'contact_email', 'has_logo', 'filieres', 'competences', 'recruiters'];

    /** Données du compte, jamais vues par la Direction. */
    private const ACCOUNT_KEYS = ['username', 'status', 'credentials_version', 'credentials_printed'];

    private User $direction;

    private Company $company;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');
        $this->direction = User::factory()->withRole(Role::Direction)->create();
        $this->company = $this->makeCompany('Acme Fictive', 'acme-connexion');
        $recruiter = new CompanyRecruiter(['name' => 'Recruteur Fictif', 'email' => 'recruteur@example.test', 'phone' => '0600000000', 'job_title' => 'RH']);
        $recruiter->company_id = $this->company->id;
        $recruiter->save();
    }

    private function makeCompany(string $name, string $username): Company
    {
        $user = User::factory()->withRole(Role::Entreprise)->create(['username' => $username]);

        return Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 2, 'contact_name' => 'Contact Fictif', 'contact_email' => 'contact@example.test']);
    }

    public function test_liste_et_fiche_sans_donnees_du_compte(): void
    {
        $this->actingAs($this->direction, 'web');

        $row = $this->getJson('/api/v1/companies')->assertOk()->json('data.0');
        self::assertSame(self::READ_KEYS, array_keys($row));
        self::assertSame('Acme Fictive', $row['name']);
        self::assertSame([['id' => $row['recruiters'][0]['id'], 'name' => 'Recruteur Fictif', 'email' => 'recruteur@example.test', 'phone' => '0600000000', 'job_title' => 'RH']], $row['recruiters']);

        $sheet = $this->getJson("/api/v1/companies/{$this->company->id}")->assertOk()->json('data');
        self::assertSame(self::READ_KEYS, array_keys($sheet));
        foreach (self::ACCOUNT_KEYS as $key) {
            self::assertArrayNotHasKey($key, $sheet);
        }
        $this->getJson('/api/v1/companies/999999')->assertNotFound();
    }

    public function test_recherche_sur_le_nom_seulement_et_etat_refuse(): void
    {
        $this->makeCompany('Autre Fictive', 'autre-connexion');
        $this->actingAs($this->direction, 'web');
        $names = fn (array $query) => array_column($this->getJson('/api/v1/companies?'.http_build_query($query))->assertOk()->json('data'), 'name');

        self::assertSame(['Acme Fictive'], $names(['search' => 'acme']));
        // L'identifiant de connexion ne trouve rien en consultation (aucune révélation par recherche)…
        self::assertSame([], $names(['search' => 'acme-connexion']));
        // … alors que l'administrateur le trouve toujours.
        $this->app['auth']->forgetGuards();
        $this->actingAs(User::factory()->withRole(Role::Administrateur)->create(), 'web');
        self::assertSame(['Acme Fictive'], $names(['search' => 'acme-connexion']));

        $this->app['auth']->forgetGuards();
        $this->actingAs($this->direction, 'web');
        foreach (['actif', 'desactive', 'non_imprimee'] as $status) {
            $this->getJson('/api/v1/companies?status='.$status)->assertUnprocessable()->assertJsonValidationErrors('status');
        }
    }

    public function test_aucune_ecriture(): void
    {
        $this->actingAs($this->direction, 'web');
        $id = $this->company->id;

        $this->postJson('/api/v1/companies', ['name' => 'X', 'username' => 'xxx'])->assertForbidden();
        $this->patchJson("/api/v1/companies/{$id}", ['name' => 'Y'])->assertForbidden();
        $this->putJson("/api/v1/companies/{$id}/profiles", ['filiere_ids' => [], 'competence_ids' => []])->assertForbidden();
        $this->postJson("/api/v1/companies/{$id}/logo")->assertForbidden();
        $this->deleteJson("/api/v1/companies/{$id}/logo")->assertForbidden();
        $this->postJson("/api/v1/companies/{$id}/deactivate")->assertForbidden();
        $this->postJson("/api/v1/companies/{$id}/reactivate")->assertForbidden();
        $this->postJson("/api/v1/companies/{$id}/reset-password")->assertForbidden();
        $this->postJson("/api/v1/companies/{$id}/credentials-printed", ['version' => 2])->assertForbidden();
        $this->getJson('/api/v1/companies/username-suggestion?name=X')->assertForbidden();
        $this->getJson('/api/v1/company-imports')->assertForbidden();
        $this->postJson('/api/v1/company-imports/preview')->assertForbidden();
        self::assertSame('Acme Fictive', $this->company->fresh()?->name);
    }

    public function test_permission_retiree_et_autres_roles(): void
    {
        SpatieRole::findByName(Role::Direction->value, 'web')->revokePermissionTo(Permission::CompaniesView->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $this->actingAs($this->direction->unsetRelation('roles')->unsetRelation('permissions'), 'web');
        $this->getJson('/api/v1/companies')->assertForbidden();
        $this->getJson("/api/v1/companies/{$this->company->id}")->assertForbidden();

        // L'entreprise et l'apprenant ont `companies.view` pour leur propre périmètre : jamais cette liste.
        foreach ([$this->company->user, User::factory()->withRole(Role::Apprenant)->create()] as $other) {
            $this->app['auth']->forgetGuards();
            $this->actingAs($other, 'web');
            $this->getJson('/api/v1/companies')->assertForbidden();
            $this->getJson("/api/v1/companies/{$this->company->id}")->assertForbidden();
        }
    }

    public function test_gestion_inchangee_pour_l_administrateur_et_la_cme(): void
    {
        $cme = User::factory()->withRole(Role::Cme)->create();
        foreach ([User::factory()->withRole(Role::Administrateur)->create(), $cme] as $user) {
            $this->app['auth']->forgetGuards();
            $this->actingAs($user, 'web');
            $row = $this->getJson('/api/v1/companies')->assertOk()->json('data.0');
            self::assertSame('acme-connexion', $row['username']);
            foreach (self::ACCOUNT_KEYS as $key) {
                self::assertArrayHasKey($key, $row);
            }
            self::assertArrayHasKey('username', $this->getJson("/api/v1/companies/{$this->company->id}")->assertOk()->json('data'));
            $this->getJson('/api/v1/companies?status=actif')->assertOk();
        }
    }
}
