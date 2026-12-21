<?php

namespace Tests\Feature\Deployment;

use App\Console\Commands\HealthCheck;
use App\Enums\PasswordTokenType;
use App\Enums\Role;
use App\Models\Event;
use App\Models\Learner;
use App\Models\User;
use App\Support\Deployment\Instance;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Commandes de mise en ligne (T-01, plan v1.2, § 2.3) : instance:init, health:check, admin:create,
 * recette:seed. Données fictives.
 */
class DeploymentCommandsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function asEnvironment(string $env): void
    {
        $this->app['env'] = $env;
    }

    // ------------------------------------------------------------------ instance:init

    public function test_instance_init_exige_l_environnement_et_ne_change_jamais(): void
    {
        $this->artisan('instance:init', ['name' => 'recette'])->assertFailed();
        self::assertNull(Instance::current());

        $this->asEnvironment('staging');
        $this->artisan('instance:init', ['name' => 'prod'])->assertFailed();
        $this->artisan('instance:init', ['name' => 'autre'])->assertFailed();
        $this->artisan('instance:init', ['name' => 'recette'])->assertSuccessful();
        $this->artisan('instance:init', ['name' => 'recette'])->assertSuccessful();
        self::assertSame('recette', Instance::current());

        $this->asEnvironment('production');
        $this->artisan('instance:init', ['name' => 'prod'])->assertFailed();
        self::assertSame('recette', Instance::current());
    }

    // ------------------------------------------------------------------ health:check

    public function test_sante_ok_puis_echecs_detectes(): void
    {
        Storage::fake('local');
        $this->artisan('health:check')->assertSuccessful();

        // Déclencheur d'audit manquant (liste contrôlée élargie, sans toucher au schéma).
        HealthCheck::$auditTriggers = [...HealthCheck::AUDIT_TRIGGERS, 'declencheur_absent'];
        try {
            $this->artisan('health:check')->assertFailed();
        } finally {
            HealthCheck::$auditTriggers = HealthCheck::AUDIT_TRIGGERS;
        }
    }

    public function test_compte_restreint_audit_non_verifiable_accepte_sauf_si_exige(): void
    {
        Storage::fake('local');
        HealthCheck::$triggersVisible = false;
        try {
            $this->artisan('health:check')->expectsOutputToContain('non vérifiables')->assertSuccessful();
            $this->artisan('health:check', ['--audit-obligatoire' => true])->assertFailed();
        } finally {
            HealthCheck::$triggersVisible = null;
        }
        $this->artisan('health:check', ['--audit-obligatoire' => true])->assertSuccessful();
    }

    public function test_sante_echoue_si_une_migration_manque(): void
    {
        Storage::fake('local');
        DB::table('migrations')->where('migration', '2026_12_19_100000_create_app_instance_table')->delete();
        $this->artisan('health:check')->assertFailed();
    }

    public function test_sante_echoue_si_le_stockage_refuse_l_ecriture(): void
    {
        Storage::shouldReceive('disk')->with('local')->andThrow(new \RuntimeException('lecture seule'));
        $this->artisan('health:check')->assertFailed();
    }

    // ------------------------------------------------------------------ deploy:allowed

    public function test_maintenance_refusee_le_jour_de_tout_evenement(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-25 00:30:00', Event::TIMEZONE));
        try {
            $this->artisan('deploy:allowed')->assertSuccessful();

            // Événement NON courant et archivé le même jour : refus quand même.
            Event::query()->forceCreate([
                'name' => 'JobDating', 'school_year' => Event::schoolYearFor('2026-12-25'), 'date' => '2026-12-25',
                'location' => 'Campus Fictif', 'is_current' => false, 'archived_at' => now(),
            ]);
            $this->artisan('deploy:allowed')->assertFailed();

            // Le lendemain, au Maroc : permis.
            Carbon::setTestNow(Carbon::parse('2026-12-26 00:10:00', Event::TIMEZONE));
            $this->artisan('deploy:allowed')->assertSuccessful();
        } finally {
            Carbon::setTestNow();
        }
    }

    // ------------------------------------------------------------------ admin:create

    public function test_admin_create_compte_non_active_sans_mot_de_passe_connu_et_lien_affiche(): void
    {
        $this->artisan('admin:create', ['--first-name' => 'Prénom', '--last-name' => 'Fictif', '--email' => 'Admin@Example.test'])
            ->expectsOutputToContain('/activation#')
            ->assertSuccessful();

        $admin = User::query()->where('email', 'admin@example.test')->firstOrFail();
        self::assertSame(Role::Administrateur, $admin->currentRole());
        self::assertNull($admin->activated_at);
        self::assertTrue(Hash::needsRehash($admin->password) === false && strlen($admin->password) > 20);
        self::assertSame(1, DB::table('password_tokens')->where('user_id', $admin->id)->where('type', PasswordTokenType::Activation->value)->count());

        // Second appel : refusé (un administrateur existe) ; --resend réémet un lien pour lui seul.
        $this->artisan('admin:create', ['--first-name' => 'Autre', '--last-name' => 'Fictif', '--email' => 'autre@example.test'])->assertFailed();
        $this->artisan('admin:create', ['--resend' => true])->expectsOutputToContain('/activation#')->assertSuccessful();
        self::assertSame(1, DB::table('password_tokens')->where('user_id', $admin->id)->count());

        // Une fois activé : plus rien n'est possible par la commande.
        $admin->forceFill(['activated_at' => now()])->save();
        $this->artisan('admin:create', ['--resend' => true])->assertFailed();
        $this->artisan('admin:create', ['--first-name' => 'Autre', '--last-name' => 'Fictif', '--email' => 'autre@example.test'])->assertFailed();
        self::assertSame(1, User::query()->count());
    }

    public function test_admin_create_valide_les_champs(): void
    {
        $this->artisan('admin:create', ['--first-name' => 'Prénom', '--last-name' => 'Fictif', '--email' => 'pas-une-adresse'])->assertFailed();
        $this->artisan('admin:create', ['--first-name' => '', '--last-name' => 'Fictif', '--email' => 'a@example.test'])->assertFailed();
        self::assertSame(0, User::query()->count());
    }

    // ------------------------------------------------------------------ recette:seed

    public function test_recette_seed_refuse_hors_recette(): void
    {
        $date = ['--date' => now(Event::TIMEZONE)->toDateString()];
        $this->artisan('recette:seed', $date)->assertFailed();

        $this->asEnvironment('staging');
        $this->artisan('recette:seed', $date)->assertFailed(); // base non marquée

        $this->asEnvironment('production');
        DB::table('app_instance')->insert(['id' => 1, 'name' => 'recette', 'created_at' => now()]);
        $this->artisan('recette:seed', $date)->assertFailed(); // mauvais environnement
        self::assertSame(0, User::query()->count());
    }

    public function test_recette_seed_jeu_fictif_avec_mots_de_passe_aleatoires_une_seule_fois(): void
    {
        $this->asEnvironment('staging');
        $this->artisan('instance:init', ['name' => 'recette'])->assertSuccessful();

        Carbon::setTestNow(Carbon::parse('2026-12-21 23:30:00', Event::TIMEZONE));

        // Jour obligatoire, réel et non passé (revue du code, constats 4 et 14).
        foreach ([[], ['--date' => '2026-02-31'], ['--date' => '22/12/2026'], ['--date' => '2026-12-20']] as $options) {
            $this->artisan('recette:seed', $options)->assertFailed();
        }
        self::assertSame(0, User::query()->count());

        self::assertSame(0, Artisan::call('recette:seed', ['--date' => '2026-12-22']));
        $output = Artisan::output();

        $event = Event::query()->where('is_current', true)->firstOrFail();
        self::assertSame('2026-12-22', $event->date->toDateString());
        self::assertSame(8, Learner::query()->count());
        self::assertSame(3, DB::table('event_companies')->where('event_id', $event->id)->count());
        foreach (Role::cases() as $role) {
            self::assertTrue(User::query()->whereHas('roles', fn ($q) => $q->where('name', $role->value))->exists(), $role->value);
        }
        // Les mots de passe REMIS à l'opérateur (et non les seules empreintes, dont le sel diffère toujours)
        // sont tous distincts, et chacun ouvre bien le compte affiché sur sa ligne.
        preg_match_all('/\|\s*[^|]+?\s*\|\s*(\S+)\s*\|\s*(\S{16})\s*\|/', $output, $rows, PREG_SET_ORDER);
        self::assertCount(User::query()->count(), $rows);
        self::assertCount(count($rows), array_unique(array_column($rows, 2)));
        foreach ($rows as [, $identifier, $password]) {
            $user = User::query()->where('email', $identifier)->orWhere('username', $identifier)->firstOrFail();
            self::assertTrue(Hash::check($password, $user->password), 'Mot de passe affiché incorrect.');
        }

        // Relance : refusée (des comptes existent déjà).
        $this->artisan('recette:seed', ['--date' => '2026-12-22'])->assertFailed();
    }

    // ------------------------------------------------------------------ restore:verify

    public function test_restauration_verifiee_puis_refusee_si_un_cv_manque_ou_si_la_cle_differe(): void
    {
        Storage::fake('local');
        $this->asEnvironment('staging');
        $this->artisan('instance:init', ['name' => 'recette'])->assertSuccessful();
        Carbon::setTestNow(Carbon::parse('2026-12-22 09:00:00', Event::TIMEZONE));
        $this->artisan('recette:seed', ['--date' => '2026-12-22'])->assertSuccessful();
        $this->artisan('restore:verify')->assertSuccessful();

        $plain = '%PDF-1.4 contenu fictif';
        $path = 'cvs/verification-fictive.enc';
        Storage::disk('local')->put($path, Crypt::encryptString($plain));
        DB::table('cv_documents')->insert([
            'learner_id' => Learner::query()->value('id'), 'version' => (string) Str::uuid(), 'path' => $path,
            'sha256' => hash('sha256', $plain), 'size' => strlen($plain), 'mime' => 'application/pdf', 'source' => 'manual', 'added_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('sessions')->insert(['id' => 'session-fictive', 'payload' => '', 'last_activity' => time()]);
        $this->artisan('restore:verify')->assertSuccessful();
        self::assertSame(1, DB::table('sessions')->count());
        $this->artisan('restore:verify', ['--fermer-sessions' => true])->assertSuccessful();
        self::assertSame(0, DB::table('sessions')->count());

        // Chiffré avec une autre clé : illisible.
        Storage::disk('local')->put($path, (new Encrypter(random_bytes(32), 'AES-256-CBC'))->encryptString($plain));
        $this->artisan('restore:verify')->assertFailed();

        // Fichier absent.
        Storage::disk('local')->delete($path);
        $this->artisan('restore:verify')->assertFailed();
    }
}
