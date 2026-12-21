<?php

namespace Tests\Feature\Events;

use App\Enums\Role;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Competence;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\Learners\CompanySuggestions;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Suggestions « Suggérée pour vous » dans « Ma journée » (plan T-45 v1.1 ; DECISIONS du 16/11, 19/11
 * et 01/12). Données fictives uniquement.
 */
class LearnerSuggestionsTest extends TestCase
{
    use RefreshDatabase;

    private int $sequence = 0;

    private Event $event;

    private Filiere $java;

    private Filiere $php;

    private SchoolClass $class;

    private Learner $learner;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-01 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');

        $this->java = Filiere::query()->create(['code' => 'JAV', 'label' => 'Java']);
        $this->php = Filiere::query()->create(['code' => 'PHP', 'label' => 'Php']);
        $this->class = SchoolClass::query()->create(['name' => 'CLASSE-JAVA', 'filiere_id' => $this->java->id]);
        $this->event = Event::query()->forceCreate([
            'name' => 'JobDating', 'school_year' => Event::schoolYearFor('2026-12-15'), 'date' => '2026-12-15',
            'location' => 'Campus Fictif', 'is_current' => true,
        ]);
        $this->learner = $this->learner();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function learner(): Learner
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Apprenant)->create(['email' => "apprenant{$n}@example.test"]);
        $learner = Learner::query()->forceCreate([
            'user_id' => $user->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => (Campus::query()->first() ?? Campus::query()->create(['name' => 'Campus Fictif']))->id,
            'promotion_id' => (Promotion::query()->first() ?? Promotion::query()->create(['label' => 'Promotion Fictive']))->id,
            'class_id' => $this->class->id,
        ]);
        EventLearner::query()->create(['event_id' => $this->event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);

        return $learner;
    }

    /** @param list<Filiere> $filieres @param list<Competence> $competences */
    private function company(string $name, array $filieres = [], array $competences = [], ?Event $event = null, bool $active = true): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}", 'deactivated_at' => $active ? null : now()]);
        $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
        $company->filieres()->attach(array_map(fn (Filiere $f) => $f->id, $filieres));
        $company->competences()->attach(array_map(fn (Competence $c) => $c->id, $competences));
        EventCompany::query()->create(['event_id' => ($event ?? $this->event)->id, 'company_id' => $company->id]);

        return $company;
    }

    private function competence(string $label, bool $active = true): Competence
    {
        return Competence::query()->create(['label' => $label, 'active' => $active]);
    }

    private function day(?Learner $learner = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs(($learner ?? $this->learner)->user, 'web')->getJson('/api/v1/me/learner-event')->assertOk();
    }

    /** @return array<string, array{suggested: bool, reasons: array{filiere: string|null, competences: list<string>}}> */
    private function byName(TestResponse $response): array
    {
        $out = [];
        foreach ($response->json('data.companies') as $c) {
            $out[$c['name']] = ['suggested' => $c['suggested'], 'reasons' => $c['reasons']];
        }

        return $out;
    }

    private const NONE = ['suggested' => false, 'reasons' => ['filiere' => null, 'competences' => []]];

    public function test_par_filiere_par_competence_par_les_deux_ou_aucune(): void
    {
        $docker = $this->competence('Docker');
        $python = $this->competence('Python');
        $cobol = $this->competence('Cobol');
        $this->learner->competences()->attach([$docker->id, $python->id]);

        $this->company('Filière', [$this->java]);
        $this->company('Compétence', [], [$python]);
        $this->company('Les deux', [$this->java], [$python, $docker, $cobol]);
        $this->company('Aucune', [$this->php], [$cobol]);
        $this->company('Sans profil');

        $this->assertSame([
            'Compétence' => ['suggested' => true, 'reasons' => ['filiere' => null, 'competences' => ['Python']]],
            'Filière' => ['suggested' => true, 'reasons' => ['filiere' => 'JAV – Java', 'competences' => []]],
            'Les deux' => ['suggested' => true, 'reasons' => ['filiere' => 'JAV – Java', 'competences' => ['Docker', 'Python']]],
            'Aucune' => self::NONE,
            'Sans profil' => self::NONE,
        ], $this->byName($this->day()));
    }

    public function test_desactivations_croisees_le_ou_reste(): void
    {
        $docker = $this->competence('Docker');
        $python = $this->competence('Python');
        $go = $this->competence('Go');
        $this->learner->competences()->attach([$docker->id, $python->id, $go->id]);
        $this->company('Filière et Docker', [$this->java], [$docker]);
        $this->company('Python seul', [], [$python]);
        $this->company('Mêlées', [], [$docker, $python]);

        // Filière désactivée : « Filière et Docker » reste suggérée par la compétence seule.
        $this->java->forceFill(['active' => false])->save();
        // Compétence désactivée : seule Docker reste en raison pour « Mêlées » ; « Python seul » n'a plus rien.
        $python->forceFill(['active' => false])->save();

        $this->assertSame([
            'Filière et Docker' => ['suggested' => true, 'reasons' => ['filiere' => null, 'competences' => ['Docker']]],
            'Mêlées' => ['suggested' => true, 'reasons' => ['filiere' => null, 'competences' => ['Docker']]],
            'Python seul' => self::NONE,
        ], $this->byName($this->day()));

        // Associations conservées.
        $this->assertSame(2, DB::table('company_competence')->where('competence_id', $python->id)->count());
        $this->assertSame(1, DB::table('company_filiere')->where('filiere_id', $this->java->id)->count());
    }

    public function test_competence_desactivee_filiere_active_reste_suggeree_par_la_filiere(): void
    {
        $docker = $this->competence('Docker');
        $this->learner->competences()->attach($docker->id);
        $this->company('Filière et Docker', [$this->java], [$docker]);
        $docker->forceFill(['active' => false])->save();

        $this->assertSame(['Filière et Docker' => ['suggested' => true, 'reasons' => ['filiere' => 'JAV – Java', 'competences' => []]]], $this->byName($this->day()));
    }

    public function test_filiere_lue_dans_la_classe_actuelle(): void
    {
        $this->company('Recherche PHP', [$this->php]);
        $this->assertSame(self::NONE, $this->byName($this->day())['Recherche PHP']);

        $this->learner->forceFill(['class_id' => SchoolClass::query()->create(['name' => 'CLASSE-PHP', 'filiere_id' => $this->php->id])->id])->save();
        $this->assertTrue($this->byName($this->day())['Recherche PHP']['suggested']);
    }

    public function test_competences_d_un_autre_apprenant_ignorees(): void
    {
        $docker = $this->competence('Docker');
        $this->learner()->competences()->attach($docker->id);
        $this->company('Docker', [], [$docker]);

        $this->assertSame(self::NONE, $this->byName($this->day())['Docker']);
    }

    public function test_ordre_suggerees_puis_alphabetique_sans_accents_et_departage_stable(): void
    {
        $this->company('Fintech');
        $second = $this->company('ecole conseil');
        $first = $this->company('École Conseil');
        $this->company('Zeta', [$this->java]);
        $this->company('Alpha', [$this->java]);

        $companies = $this->day()->json('data.companies');
        $this->assertSame(['Alpha', 'Zeta', 'ecole conseil', 'École Conseil', 'Fintech'], array_column($companies, 'name'));
        // Noms équivalents : départage par identifiant (la plus ancienne d'abord), quel que soit le nom.
        $this->assertLessThan($first->id, $second->id);
    }

    public function test_perimetre_inchange_et_aucune_fuite(): void
    {
        $docker = $this->competence('Docker');
        $this->learner->competences()->attach($docker->id);
        $secret = $this->competence('CompetenceSentinelle');
        $secretFiliere = Filiere::query()->create(['code' => 'SEN', 'label' => 'FiliereSentinelle']);
        $this->company('Visible', [$this->java, $secretFiliere], [$docker, $secret]);
        $this->company('Désactivée', [$this->java], [], active: false);
        $other = Event::query()->forceCreate(['name' => 'Autre', 'school_year' => Event::schoolYearFor('2027-12-15'), 'date' => '2027-12-15', 'location' => 'Ailleurs']);
        $this->company('Autre événement', [$this->java], [], $other);

        $response = $this->day();
        $this->assertSame(['Visible'], array_column($response->json('data.companies'), 'name'));
        $raw = (string) $response->getContent();
        foreach (['Sentinelle', 'SEN', 'username', 'entreprise-', 'cnie'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $raw);
        }

        // Apprenant retiré : état vide, comme avant.
        EventLearner::query()->where('learner_id', $this->learner->id)->update(['removed_at' => now()]);
        $this->day()->assertJsonPath('data', null);
    }

    public function test_nombre_de_requetes_constant(): void
    {
        $docker = $this->competence('Docker');
        $this->learner->competences()->attach($docker->id);
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->day();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        foreach (range(1, 2) as $i) {
            $this->company("Entreprise {$i}", [$this->java], [$docker]);
        }
        $count();
        $small = $count();
        foreach (range(3, 20) as $i) {
            $this->company("Entreprise {$i}", [$this->java], [$docker]);
        }

        $this->assertSame($small, $count());
    }

    /** Revue du code T-45, suggestion 3 : le calcul lui-même reste à quatre requêtes au plus (quatre branches exercées). */
    public function test_calcul_des_suggestions_quatre_requetes_au_plus(): void
    {
        $docker = $this->competence('Docker');
        $python = $this->competence('Python');
        $this->learner->competences()->attach([$docker->id, $python->id]);
        $ids = [];
        foreach (range(1, 20) as $i) {
            $ids[] = $this->company("Entreprise {$i}", [$this->java], [$docker, $python])->id;
        }
        $learner = Learner::query()->findOrFail($this->learner->id);

        DB::flushQueryLog();
        DB::enableQueryLog();
        $suggestions = app(CompanySuggestions::class)->for($learner, $ids);
        DB::disableQueryLog();

        $this->assertCount(20, $suggestions);
        $this->assertLessThanOrEqual(4, count(DB::getQueryLog()));
    }
}
