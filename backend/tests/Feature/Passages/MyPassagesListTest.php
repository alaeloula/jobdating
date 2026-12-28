<?php

namespace Tests\Feature\Passages;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\Company;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\Passages\CompanyMeetings;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/**
 * « Mes passages » et résumé du tableau de bord (ENT-01, ENT-07, RG-STAT-01 et 02 ; plan T-33 v1.2, § 2.3).
 * Données fictives uniquement. Jour J figé : 15/12/2026, heure du Maroc.
 */
class MyPassagesListTest extends TestCase
{
    use RefreshDatabase;

    private const DAY = '2026-12-15';

    private int $sequence = 0;

    private Event $event;

    private Company $company;

    /** @var array<string, SchoolClass> */
    private array $class = [];

    /** @var array<string, Campus> */
    private array $campus = [];

    private OpportunityType $stage;

    private OpportunityType $emploi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->at('12:00:00');
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');

        foreach (['JAVA' => 'JAV', 'PHP' => 'PHP'] as $label => $code) {
            $this->class[$label] = SchoolClass::query()->create(['name' => "CLASSE-{$code}", 'filiere_id' => Filiere::query()->create(['code' => $code, 'label' => $label])->id]);
        }
        foreach (['Nord', 'Sud'] as $name) {
            $this->campus[$name] = Campus::query()->create(['name' => "Campus {$name}"]);
        }
        $this->stage = OpportunityType::query()->create(['label' => 'Stage fictif', 'position' => 1]);
        $this->emploi = OpportunityType::query()->create(['label' => 'Emploi fictif', 'position' => 2]);
        $this->event = $this->event(self::DAY, current: true);
        $this->company = $this->company('Entreprise Fictive');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    // ---------------------------------------------------------------- Outils

    private function at(string $time, string $day = self::DAY): void
    {
        Carbon::setTestNow(Carbon::parse("{$day} {$time}", Event::TIMEZONE));
    }

    private function event(string $date, bool $current = false): Event
    {
        // Un seul événement par année scolaire (décision du 23/11) : les dates de test sont d'années différentes.
        return Event::query()->forceCreate(['name' => 'JobDating', 'school_year' => Event::schoolYearFor($date), 'date' => $date, 'location' => 'Campus Fictif', 'is_current' => $current]);
    }

    private function company(string $name, ?Event $event = null, bool $join = true): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}"]);
        $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
        if ($join) {
            EventCompany::query()->create(['event_id' => ($event ?? $this->event)->id, 'company_id' => $company->id, 'floor' => 'Étage 1', 'table_label' => 'B12']);
        }

        return $company;
    }

    private function learner(string $filiere = 'JAVA', string $campus = 'Nord'): Learner
    {
        $n = ++$this->sequence;
        $account = User::factory()->withRole(Role::Apprenant)->create(['first_name' => "Prénom{$n}", 'last_name' => "Nom{$n}", 'email' => "apprenant{$n}@example.test"]);
        $learner = Learner::query()->forceCreate([
            'user_id' => $account->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => $this->campus[$campus]->id,
            'promotion_id' => Promotion::query()->firstOrCreate(['label' => 'Promotion Fictive'])->id, 'class_id' => $this->class[$filiere]->id,
        ]);
        EventLearner::query()->create(['event_id' => $this->event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);

        return $learner;
    }

    private function passage(Learner $learner, string $time, string $status = Passage::EVALUATED, ?string $outcome = null, ?OpportunityType $opportunity = null, ?Company $company = null, ?Event $event = null, ?string $other = null): Passage
    {
        $company ??= $this->company;
        $passage = new Passage;
        $passage->forceFill([
            'event_id' => ($event ?? $this->event)->id, 'company_id' => $company->id, 'learner_id' => $learner->id,
            'started_at' => Carbon::parse(self::DAY." {$time}", Event::TIMEZONE), 'status' => $status, 'created_by' => $company->user_id,
            'ended_at' => $status === Passage::EVALUATED ? Carbon::parse(self::DAY." {$time}", Event::TIMEZONE)->addMinutes(20) : null,
        ])->save();
        if ($outcome !== null || $opportunity !== null) {
            $evaluation = new Evaluation;
            $evaluation->forceFill(['passage_id' => $passage->id, 'outcome' => $outcome, 'opportunity_type_id' => $opportunity?->id,
                'opportunity_other' => $other, 'updated_by' => $company->user_id])->save();
        }

        return $passage;
    }

    /** @param array<string, mixed> $query */
    private function list(array $query = [], ?Company $company = null): TestResponse
    {
        return $this->as($company)->getJson('/api/v1/me/passages?'.http_build_query($query));
    }

    private function summary(?Company $company = null): TestResponse
    {
        return $this->as($company)->getJson('/api/v1/me/passages/summary');
    }

    private function as(?Company $company = null): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs(($company ?? $this->company)->user, 'web');
    }

    // ---------------------------------------------------------------- Périmètre et comptage

    public function test_perimetre_annules_autres_entreprises_et_evenements_exclus(): void
    {
        $a = $this->learner();
        $mine = $this->passage($a, '09:00');
        $this->passage($a, '09:30', Passage::CANCELLED);
        $this->passage($a, '10:00', company: $this->company('Autre'));
        $old = $this->event('2025-12-10');
        EventCompany::query()->create(['event_id' => $old->id, 'company_id' => $this->company->id]);
        $this->passage($a, '11:00', event: $old);

        $this->list()->assertOk()
            ->assertJsonPath('state', 'open')
            ->assertJsonPath('counts', ['passages' => 1, 'learners' => 1, 'to_evaluate' => 0])
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $mine->id);
        $this->summary()->assertJsonPath('counts.passages', 1)->assertJsonCount(1, 'recent');
    }

    public function test_trois_passages_un_apprenant_et_tri_du_plus_recent(): void
    {
        $a = $this->learner();
        $first = $this->passage($a, '09:00');
        $third = $this->passage($a, '11:00', Passage::TO_EVALUATE);
        $second = $this->passage($a, '10:00');

        $response = $this->list()->assertJsonPath('counts', ['passages' => 3, 'learners' => 1, 'to_evaluate' => 1]);
        $this->assertSame([$third->id, $second->id, $first->id], array_column($response->json('data'), 'id'));
        $this->assertSame([3, 2, 1], array_column($response->json('data'), 'number'));
        $this->summary()->assertJsonPath('counts', ['passages' => 3, 'learners' => 1, 'to_evaluate' => 1]);
    }

    public function test_rang_stable_avant_filtres_limite_et_egal_au_detail(): void
    {
        $a = $this->learner();
        $this->passage($a, '09:00', outcome: Evaluation::RETAINED);
        $second = $this->passage($a, '10:00', Passage::TO_EVALUATE);
        // Seul le second correspond : il reste « 2 ».
        $this->list(['outcome' => 'none'])->assertJsonCount(1, 'data')->assertJsonPath('data.0.number', 2);
        $this->list(['status' => Passage::TO_EVALUATE])->assertJsonPath('data.0.number', 2);

        // Heures identiques : départagées par l'identifiant, comme le détail.
        $b = $this->learner();
        $tieA = $this->passage($b, '11:00');
        $tieB = $this->passage($b, '11:00');
        // Premier passage de A hors des 5 derniers.
        foreach (['11:10', '11:20', '11:30', '11:40'] as $time) {
            $this->passage($this->learner(), $time);
        }
        $later = $this->passage($a, '12:00');

        $recent = collect($this->summary()->json('recent'))->keyBy('id');
        $this->assertSame(3, $recent[$later->id]['number']);
        $all = collect($this->list()->json('data'))->keyBy('id');
        foreach ([$second, $tieA, $tieB, $later] as $passage) {
            $this->assertSame(CompanyMeetings::number($passage), $all[$passage->id]['number']);
        }
        $this->assertSame([1, 2], [$all[$tieA->id]['number'], $all[$tieB->id]['number']]);
    }

    public function test_filtres_onglets_et_compteurs(): void
    {
        $java = $this->learner('JAVA', 'Nord');
        $php = $this->learner('PHP', 'Sud');
        $this->passage($java, '09:00', outcome: Evaluation::RETAINED, opportunity: $this->stage);
        $this->passage($java, '10:00', Passage::TO_EVALUATE);
        $this->passage($php, '09:30', outcome: Evaluation::CONSIDERING);
        $this->passage($php, '10:30', Passage::TO_EVALUATE, outcome: Evaluation::REJECTED);

        $this->list()->assertJsonPath('tabs', ['all' => 4, 'a_evaluer' => 2, 'evalue' => 2]);
        // L'onglet ne change ni les compteurs, ni les nombres des onglets.
        $this->list(['status' => Passage::TO_EVALUATE])->assertJsonCount(2, 'data')
            ->assertJsonPath('counts', ['passages' => 4, 'learners' => 2, 'to_evaluate' => 2])
            ->assertJsonPath('tabs', ['all' => 4, 'a_evaluer' => 2, 'evalue' => 2]);
        $this->list(['filiere_id' => $this->class['PHP']->filiere_id])->assertJsonPath('counts', ['passages' => 2, 'learners' => 1, 'to_evaluate' => 1]);
        $this->list(['campus_id' => $this->campus['Nord']->id])->assertJsonPath('counts.passages', 2)->assertJsonPath('data.0.learner.id', $java->id);
        $this->list(['outcome' => Evaluation::RETAINED])->assertJsonPath('counts.passages', 1)
            ->assertJsonPath('data.0.outcome', ['value' => 'retenu', 'label' => 'Adéquat'])
            ->assertJsonPath('data.0.opportunities', ['Stage fictif']);
        $this->list(['outcome' => Evaluation::CONSIDERING])->assertJsonPath('counts.passages', 1);
        $this->list(['outcome' => Evaluation::REJECTED])->assertJsonPath('counts.passages', 1);
        $this->list(['outcome' => 'none'])->assertJsonPath('counts.passages', 1)->assertJsonPath('data.0.outcome', null);
        $this->list(['filiere_id' => $this->class['JAVA']->filiere_id, 'status' => Passage::EVALUATED])->assertJsonCount(1, 'data')
            ->assertJsonPath('tabs', ['all' => 2, 'a_evaluer' => 1, 'evalue' => 1]);
    }

    public function test_vue_par_apprenant_suit_filtres_et_onglet(): void
    {
        $a = $this->learner();
        $old = $this->passage($a, '09:00', Passage::TO_EVALUATE);
        $recent = $this->passage($a, '10:00', outcome: Evaluation::RETAINED);
        $b = $this->learner();
        $this->passage($b, '09:30', outcome: Evaluation::CONSIDERING);
        $this->passage($b, '11:00', outcome: Evaluation::RETAINED);

        $all = $this->list(['view' => 'learners'])->assertJsonPath('view', 'learners')->assertJsonCount(2, 'data')
            ->assertJsonPath('counts', ['passages' => 4, 'learners' => 2, 'to_evaluate' => 1]);
        $this->assertSame([$b->id, $a->id], array_column(array_column($all->json('data'), 'learner'), 'id'));
        $this->assertSame([2, 2], array_column($all->json('data'), 'meetings'));
        $this->assertSame($recent->id, $all->json('data.1.last.id'));

        // Onglet « À évaluer » : le passage à compléter, même si un « Évalué » plus récent existe.
        $this->list(['view' => 'learners', 'status' => Passage::TO_EVALUATE])->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.learner.id', $a->id)->assertJsonPath('data.0.meetings', 1)
            ->assertJsonPath('data.0.last', ['id' => $old->id, 'started_at' => $old->started_at->toIso8601String(), 'start_time_known' => true, 'status' => Passage::TO_EVALUATE, 'number' => 1]);
        // Deux suites différentes pour le même apprenant : seule celle filtrée est comptée.
        $this->list(['view' => 'learners', 'outcome' => Evaluation::CONSIDERING])->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.learner.id', $b->id)->assertJsonPath('data.0.meetings', 1)->assertJsonPath('data.0.last.number', 1);
    }

    public function test_liste_blanche_exacte(): void
    {
        $this->passage($this->learner(), '09:00', outcome: Evaluation::RETAINED, opportunity: $this->stage);

        $response = $this->list();
        $this->assertSame(['state', 'event', 'placement', 'phase', 'can_write', 'counts', 'tabs', 'data', 'view'], array_keys($response->json()));
        $this->assertSame(['id', 'status', 'started_at', 'start_time_known', 'admin_mention', 'ended_at', 'number', 'learner', 'outcome', 'opportunities'], array_keys($response->json('data.0')));
        $this->assertSame(['id', 'first_name', 'last_name', 'filiere', 'campus'], array_keys($response->json('data.0.learner')));
        $this->assertSame(['id', 'name', 'date', 'location'], array_keys($response->json('event')));
        $this->assertSame(['floor' => 'Étage 1', 'table_label' => 'B12'], $response->json('placement'));
        $this->assertSame(['learner', 'meetings', 'last'], array_keys($this->list(['view' => 'learners'])->json('data.0')));
        $this->assertSame(['state', 'event', 'placement', 'phase', 'can_write', 'counts', 'recent'], array_keys($this->summary()->json()));
        $this->assertStringNotContainsString('apprenant', (string) json_encode($response->json('data')), 'Aucun e-mail exposé.');
    }

    /** T-65 : 0 ou 1 libellé, « Autre : texte » compris ; « Autre » seul sans texte. */
    public function test_opportunite_unique_et_autre_avec_texte(): void
    {
        $autre = OpportunityType::query()->forceCreate(['label' => 'Autre fictive', 'position' => 3, 'seed_key' => OpportunityType::OTHER_KEY]);
        $this->passage($this->learner(), '09:00', outcome: Evaluation::RETAINED, opportunity: $autre, other: 'Mission fictive');
        $this->passage($this->learner(), '10:00', outcome: Evaluation::RETAINED, opportunity: $autre);
        $this->passage($this->learner(), '11:00', outcome: Evaluation::RETAINED);
        $rows = collect($this->list()->assertOk()->json('data'))->sortBy('started_at')->values();
        $this->assertSame([['Autre fictive : Mission fictive'], ['Autre fictive'], []], $rows->pluck('opportunities')->all());
    }

    public function test_entreprise_non_inscrite_et_aucun_evenement_courant(): void
    {
        $outsider = $this->company('Non inscrite', join: false);
        $empty = ['state' => 'not_participating', 'event' => null, 'placement' => null, 'phase' => null, 'can_write' => false];
        $this->list(company: $outsider)->assertOk()->assertJson($empty + ['counts' => ['passages' => 0, 'learners' => 0, 'to_evaluate' => 0], 'data' => []]);
        $this->summary($outsider)->assertOk()->assertJson($empty + ['recent' => []]);

        $this->passage($this->learner(), '09:00');
        $this->event->forceFill(['is_current' => false])->save();
        $this->list()->assertJsonPath('state', 'not_participating')->assertJsonPath('data', []);
    }

    public function test_phase_et_droit_d_ecrire_au_meme_instant(): void
    {
        $this->passage($this->learner(), '09:00');
        $this->at('23:59:59', '2026-12-14');
        $this->summary()->assertJsonPath('phase', 'before')->assertJsonPath('can_write', false);
        $this->at('00:00:00');
        $this->summary()->assertJsonPath('phase', 'day')->assertJsonPath('can_write', true);
        $this->at('23:59:59');
        $this->list()->assertJsonPath('phase', 'day')->assertJsonPath('can_write', true);
        $this->at('00:00:00', '2026-12-16');
        // Après le jour J : lecture permise.
        $this->list()->assertOk()->assertJsonPath('phase', 'after')->assertJsonPath('can_write', false)->assertJsonCount(1, 'data');
    }

    public function test_roles_permission_et_filtres_invalides(): void
    {
        foreach ([Role::Administrateur, Role::Cme, Role::Direction, Role::Apprenant] as $role) {
            $this->app['auth']->forgetGuards();
            $this->actingAs(User::factory()->withRole($role)->create(), 'web')->getJson('/api/v1/me/passages')->assertForbidden();
            $this->getJson('/api/v1/me/passages/summary')->assertForbidden();
        }
        foreach ([['status' => 'annule'], ['outcome' => 'autre'], ['view' => 'x'], ['filiere_id' => 'abc'], ['campus_id' => 0]] as $query) {
            $this->list($query)->assertStatus(422);
        }
        SpatieRole::findByName(Role::Entreprise->value, 'web')->revokePermissionTo(Permission::PassagesCreate->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $this->list()->assertForbidden();
        $this->summary()->assertForbidden();
    }

    public function test_detail_d_un_passage_toujours_accessible(): void
    {
        $passage = $this->passage($this->learner(), '09:00');
        $this->as()->getJson("/api/v1/me/passages/{$passage->id}")->assertOk()->assertJsonPath('data.id', $passage->id);
    }

    public function test_budget_de_requetes_constant(): void
    {
        $this->passage($this->learner(), '08:00', outcome: Evaluation::RETAINED, opportunity: $this->stage);
        $count = function (callable $call): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $call();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        $calls = [
            'liste' => fn () => $this->list()->assertOk(),
            'apprenants' => fn () => $this->list(['view' => 'learners', 'filiere_id' => $this->class['JAVA']->filiere_id, 'outcome' => 'retenu'])->assertOk(),
            'résumé' => fn () => $this->summary()->assertOk(),
        ];
        foreach ($calls as $call) {
            $call(); // échauffement (caches des droits)
        }
        $one = array_map($count, $calls);

        for ($i = 0; $i < 29; $i++) {
            $this->passage($this->learner(), sprintf('%02d:%02d', 9 + intdiv($i, 6), ($i % 6) * 10), outcome: Evaluation::RETAINED, opportunity: $this->stage);
        }
        $thirty = array_map($count, $calls);

        $this->assertSame($one, $thirty);
        $this->list()->assertJsonCount(30, 'data')->assertJsonPath('counts.learners', 30);
    }
}
