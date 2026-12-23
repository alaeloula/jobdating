<?php

namespace Tests\Feature\Evaluations;

use App\Enums\Role;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\Group;
use Tests\TestCase;

/**
 * Migration T-67 (revue du code, constat 3) : retour en arrière puis nouvel aller, sans dégrader un recruteur
 * incomplet. Données fictives. DatabaseMigrations : un changement de schéma valide toute transaction MySQL.
 */
#[Group('lent')]
class RecruiterDetailsMigrationTest extends TestCase
{
    use DatabaseMigrations;

    public function test_aller_retour_aller_informations_absentes_retablies(): void
    {
        $this->seed(RolesAndPermissionsSeeder::class);
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => 'entreprise@example.test', 'username' => 'entreprise-fictive']);
        $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => 'Entreprise Fictive', 'credentials_version' => 1]);
        $full = ['name' => 'Sara Fictive', 'email' => 'sara@example.test', 'phone' => '0611111111', 'job_title' => 'RH'];
        $jobOnly = ['name' => null, 'email' => null, 'phone' => null, 'job_title' => 'Responsable RH'];
        $ids = [];
        foreach ([$full, $jobOnly, ['phone' => '0622222222'] + $jobOnly] as $details) {
            $ids[] = CompanyRecruiter::query()->forceCreate(['company_id' => $company->id] + $details)->id;
        }
        $company->forceFill(['last_recruiter_id' => $ids[1]])->save();
        $migration = require database_path('migrations/2026_12_22_200000_make_recruiter_details_optional.php');

        $migration->down();
        self::assertSame(['', '', ''], array_values((array) DB::table('company_recruiters')->where('id', $ids[1])->first(['name', 'email', 'phone'])));
        $migration->up();

        $rows = DB::table('company_recruiters')->orderBy('id')->get(['id', 'name', 'email', 'phone', 'job_title'])->map(fn ($row) => (array) $row)->all();
        self::assertSame([['id' => $ids[0]] + $full, ['id' => $ids[1]] + $jobOnly, array_merge(['id' => $ids[2]] + $jobOnly, ['phone' => '0622222222'])], $rows);
        self::assertSame('Responsable RH', CompanyRecruiter::query()->findOrFail($ids[1])->displayName());
        self::assertSame($ids[1], $company->fresh()?->last_recruiter_id);
    }
}
