<?php

namespace Tests\Feature\Evaluations;

use App\Enums\Role;
use App\Models\Company;
use App\Models\Event;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\Group;
use RuntimeException;
use Tests\TestCase;

/**
 * Migration T-65 (plan v1.5, § 2.1) : reprise de l'opportunité unique, contrôle avant suppression, relance
 * après un arrêt, désactivation d'Alternance et de Freelance, `down()` avec pertes assumées. Données fictives.
 * DatabaseMigrations : une modification de schéma valide implicitement toute transaction MySQL.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
class SingleOpportunityMigrationTest extends TestCase
{
    use DatabaseMigrations;

    private object $migration;

    /** @var array<string, int> */
    private array $type = [];

    /** @var list<int> évaluations e0 à e4 */
    private array $evaluation = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->migration = require database_path('migrations/2026_12_16_100000_single_opportunity_on_evaluations.php');
        $this->migration->down();

        // Types : `position` contredit l'ordre des identifiants (emploi créé avant stage), égalité départagée par id.
        foreach ([
            'emploi' => [2, 'opportunity.emploi', true], 'stage' => [1, 'opportunity.stage_pre_embauche', true],
            'alternance' => [3, 'opportunity.alternance', true], 'freelance' => [3, 'opportunity.freelance', true],
            'autre' => [5, 'opportunity.autre', true], 'manuelle' => [3, null, true],
        ] as $key => [$position, $seedKey, $active]) {
            $this->type[$key] = (int) DB::table('opportunity_types')->insertGetId([
                'label' => ucfirst($key).' fictive', 'position' => $position, 'seed_key' => $seedKey, 'active' => $active,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $company = $this->company();
        $event = Event::query()->forceCreate(['name' => 'JobDating', 'school_year' => '2026/2027', 'date' => '2026-12-15', 'location' => 'Campus Fictif', 'is_current' => true]);
        for ($i = 0; $i < 5; $i++) {
            $passage = new Passage;
            $passage->forceFill(['event_id' => $event->id, 'company_id' => $company->id, 'learner_id' => $this->learner($i)->id,
                'started_at' => now(), 'status' => Passage::EVALUATED, 'created_by' => $company->user_id])->save();
            $this->evaluation[] = (int) DB::table('evaluations')->insertGetId([
                'passage_id' => $passage->id, 'outcome' => 'retenu', 'followup_requested' => false,
                'updated_by' => $company->user_id, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        // e0 : emploi + stage → stage (position 1, alors que l'id d'emploi est plus petit).
        // e1 : alternance + freelance + manuelle (même position 3) → la plus petite id : alternance.
        // e2 : emploi seul. e3 : aucune. e4 : autre.
        $this->link(0, ['emploi', 'stage']);
        $this->link(1, ['freelance', 'manuelle', 'alternance']);
        $this->link(2, ['emploi']);
        $this->link(4, ['autre']);
    }

    private function company(): Company
    {
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => 'entreprise@example.test', 'username' => 'entreprise-fictive']);

        return Company::query()->forceCreate(['user_id' => $user->id, 'name' => 'Entreprise Fictive', 'credentials_version' => 1]);
    }

    private function learner(int $n): Learner
    {
        $class = SchoolClass::query()->firstOrCreate(['name' => 'CLASSE-FICTIVE'], ['filiere_id' => Filiere::query()->firstOrCreate(['code' => 'FIC'], ['label' => 'Fictive'])->id]);
        $campus = Campus::query()->firstOrCreate(['name' => 'Campus Fictif']);
        $promotion = Promotion::query()->firstOrCreate(['label' => 'Promotion Fictive']);
        $user = User::factory()->withRole(Role::Apprenant)->create(['email' => "apprenant{$n}@example.test"]);

        return Learner::query()->forceCreate(['user_id' => $user->id, 'cnie' => 'ZZ00000'.$n, 'campus_id' => $campus->id, 'promotion_id' => $promotion->id, 'class_id' => $class->id]);
    }

    /** @param list<string> $types */
    private function link(int $e, array $types): void
    {
        foreach ($types as $type) {
            DB::table('evaluation_opportunities')->insert(['evaluation_id' => $this->evaluation[$e], 'opportunity_type_id' => $this->type[$type]]);
        }
    }

    /** @return list<int|null> */
    private function chosen(): array
    {
        return DB::table('evaluations')->orderBy('id')->pluck('opportunity_type_id')->map(fn ($id) => $id === null ? null : (int) $id)->all();
    }

    public function test_reprise_ordre_position_puis_id_table_supprimee_valeurs_desactivees(): void
    {
        $this->migration->up();

        $t = $this->type;
        self::assertSame([$t['stage'], $t['alternance'], $t['emploi'], null, $t['autre']], $this->chosen());
        self::assertFalse(Schema::hasTable('evaluation_opportunities'));
        self::assertSame([], DB::table('evaluations')->whereNotNull('opportunity_other')->pluck('id')->all());
        $active = DB::table('opportunity_types')->pluck('active', 'seed_key');
        self::assertSame([false, false], [(bool) $active['opportunity.alternance'], (bool) $active['opportunity.freelance']]);
        self::assertSame(4, DB::table('opportunity_types')->where('active', true)->count(), 'stage, emploi, autre et la valeur manuelle intactes');

        // Clé étrangère en place : une opportunité inexistante est refusée.
        $this->expectException(QueryException::class);
        DB::table('evaluations')->where('id', $this->evaluation[3])->update(['opportunity_type_id' => 999999]);
    }

    public function test_relance_apres_arret_avant_la_cle_etrangere_et_ecart_recalcule(): void
    {
        // Arrêt simulé : colonne ajoutée SANS index ni clé, valeurs fausses ou manquantes.
        Schema::table('evaluations', fn ($table) => $table->unsignedBigInteger('opportunity_type_id')->nullable()->after('outcome'));
        DB::table('evaluations')->where('id', $this->evaluation[0])->update(['opportunity_type_id' => $this->type['emploi']]);

        $this->migration->up();

        $t = $this->type;
        self::assertSame([$t['stage'], $t['alternance'], $t['emploi'], null, $t['autre']], $this->chosen());
        self::assertTrue(Schema::hasIndex('evaluations', 'evaluations_opportunity_type_id_index'));
        self::assertContains('evaluations_opportunity_type_id_foreign', array_column(Schema::getForeignKeys('evaluations'), 'name'));
        self::assertFalse(Schema::hasTable('evaluation_opportunities'));
    }

    public function test_controle_bloque_la_suppression_sur_un_ecart_injecte_apres_la_copie(): void
    {
        $this->migration->addColumns();
        $this->migration->copy();
        // Écarts injectés APRÈS la recopie : opportunité valide mais mal classée (e0) et NULL inattendu (e2).
        DB::table('evaluations')->where('id', $this->evaluation[0])->update(['opportunity_type_id' => $this->type['emploi']]);
        DB::table('evaluations')->where('id', $this->evaluation[2])->update(['opportunity_type_id' => null]);

        try {
            $this->migration->assertCopied();
            self::fail('Écart non détecté.');
        } catch (RuntimeException $e) {
            self::assertStringContainsString('2 évaluation(s)', $e->getMessage());
            self::assertStringContainsString($this->evaluation[0].', '.$this->evaluation[2], $e->getMessage());
        }
        self::assertTrue(Schema::hasTable('evaluation_opportunities'));
        // e3, sans ligne dans l'ancienne table, garde NULL : ce n'est pas un écart.
        self::assertNull(DB::table('evaluations')->where('id', $this->evaluation[3])->value('opportunity_type_id'));

        // La relance recalcule tout et réussit.
        $this->migration->up();
        self::assertSame($this->type['stage'], (int) DB::table('evaluations')->where('id', $this->evaluation[0])->value('opportunity_type_id'));
        self::assertFalse(Schema::hasTable('evaluation_opportunities'));
    }

    public function test_up_branche_le_controle_avant_la_suppression(): void
    {
        // Revue du code T-65, constat 5 : l'écart passe par `up()` lui-même. Il est injecté juste APRÈS la
        // requête de recopie ; si `up()` n'appelait plus `assertCopied()`, l'ancienne table serait supprimée.
        $pivot = DB::table('evaluation_opportunities')->orderBy('evaluation_id')->orderBy('opportunity_type_id')->get()->map(fn ($row) => (array) $row)->all();
        $injected = false;
        DB::listen(function ($query) use (&$injected) {
            if ($injected || ! str_starts_with($query->sql, 'UPDATE evaluations e SET')) {
                return;
            }
            $injected = true;
            DB::table('evaluations')->where('id', $this->evaluation[0])->update(['opportunity_type_id' => $this->type['emploi']]);
        });

        try {
            $this->migration->up();
            self::fail('Écart non détecté par up().');
        } catch (RuntimeException $e) {
            self::assertStringContainsString('1 évaluation(s)', $e->getMessage());
        }
        self::assertTrue($injected);
        // Source de reprise intacte : la table et TOUTES ses associations.
        self::assertTrue(Schema::hasTable('evaluation_opportunities'));
        self::assertSame($pivot, DB::table('evaluation_opportunities')->orderBy('evaluation_id')->orderBy('opportunity_type_id')->get()->map(fn ($row) => (array) $row)->all());
    }

    public function test_cycle_up_down_up_pertes_assumees(): void
    {
        $this->migration->up();
        DB::table('evaluations')->where('id', $this->evaluation[4])->update(['opportunity_other' => 'Mission fictive']);

        $this->migration->down();
        self::assertFalse(Schema::hasColumn('evaluations', 'opportunity_type_id'));
        self::assertFalse(Schema::hasColumn('evaluations', 'opportunity_other'));
        // Une seule opportunité par évaluation revient ; les autres ont été supprimées par `up()`.
        self::assertSame(4, DB::table('evaluation_opportunities')->count());
        self::assertSame($this->type['stage'], (int) DB::table('evaluation_opportunities')->where('evaluation_id', $this->evaluation[0])->value('opportunity_type_id'));
        // Désactivation conservée.
        self::assertFalse((bool) DB::table('opportunity_types')->where('seed_key', 'opportunity.alternance')->value('active'));

        $this->migration->up();
        $t = $this->type;
        self::assertSame([$t['stage'], $t['alternance'], $t['emploi'], null, $t['autre']], $this->chosen());
        // Texte « Autre » perdu par le retour arrière (documenté).
        self::assertNull(DB::table('evaluations')->where('id', $this->evaluation[4])->value('opportunity_other'));
    }
}
