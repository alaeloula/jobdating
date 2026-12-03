<?php

namespace Tests\Feature\Passages;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\PassageAttempt;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/**
 * Démarrer, terminer et annuler un entretien (ENT-04, RG-PAS-01 à 12 ; plan T-30 v1.3, § 4).
 * Données fictives uniquement. Jour J figé : 15/12/2026, heure du Maroc.
 */
class PassageTest extends TestCase
{
    use RefreshDatabase;

    private const DAY = '2026-12-15';

    private int $sequence = 0;

    private Event $event;

    private Company $company;

    private Learner $learner;

    private SchoolClass $class;

    private Campus $campus;

    private Promotion $promotion;

    protected function setUp(): void
    {
        parent::setUp();
        $this->at('10:00:00');
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');

        $this->class = SchoolClass::query()->create(['name' => 'CLASSE-A', 'filiere_id' => Filiere::query()->create(['code' => 'JAV', 'label' => 'JAVA'])->id]);
        $this->campus = Campus::query()->create(['name' => 'Campus Fictif']);
        $this->promotion = Promotion::query()->create(['label' => 'Promotion Fictive']);
        $this->event = $this->event(self::DAY, current: true);
        $this->company = $this->company('Entreprise Fictive');
        $this->join($this->event, $this->company);
        $this->learner = $this->learner();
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
        return Event::query()->forceCreate([
            'name' => 'JobDating', 'school_year' => Event::schoolYearFor($date), 'date' => $date,
            'location' => 'Campus Fictif', 'is_current' => $current,
        ]);
    }

    private function company(string $name = 'Entreprise Autre'): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}"]);

        return Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
    }

    private function join(Event $event, Company $company): void
    {
        EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id]);
    }

    /** @param array<string, mixed> $user */
    private function learner(array $user = [], ?Event $event = null, bool $enrolled = true): Learner
    {
        $n = ++$this->sequence;
        $account = User::factory()->withRole(Role::Apprenant)->create($user + [
            'first_name' => "Prénom{$n}", 'last_name' => "Nom{$n}", 'email' => "apprenant{$n}@example.test",
        ]);
        $model = Learner::query()->forceCreate([
            'user_id' => $account->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => $this->campus->id, 'promotion_id' => $this->promotion->id, 'class_id' => $this->class->id,
        ]);
        if ($enrolled) {
            EventLearner::query()->create(['event_id' => ($event ?? $this->event)->id, 'learner_id' => $model->id, 'enrolled_at' => now()]);
        }

        return $model;
    }

    private function owner(?Company $company = null): User
    {
        return ($company ?? $this->company)->user;
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    /** @param array<string, mixed> $extra */
    private function start(?Learner $learner = null, ?string $attempt = null, ?Company $company = null, array $extra = []): TestResponse
    {
        return $this->as($this->owner($company))->postJson('/api/v1/me/passages', $extra + [
            'learner_id' => ($learner ?? $this->learner)->id,
            'attempt_id' => $attempt ?? (string) Str::uuid(),
        ]);
    }

    private function passage(?Learner $learner = null, ?Company $company = null, string $status = Passage::TO_EVALUATE, ?Event $event = null): Passage
    {
        $passage = new Passage;
        $passage->forceFill([
            'event_id' => ($event ?? $this->event)->id, 'company_id' => ($company ?? $this->company)->id,
            'learner_id' => ($learner ?? $this->learner)->id, 'started_at' => now(), 'status' => $status,
            'created_by' => $this->owner($company)->id,
        ])->save();

        return $passage;
    }

    private function passageCount(): int
    {
        return Passage::query()->count();
    }

    private function trace(AuditAction $action): int
    {
        return AuditLog::query()->where('action', $action->value)->count();
    }

    // ---------------------------------------------------------------- Démarrer

    public function test_demarrer_cree_un_passage_a_evaluer(): void
    {
        $attempt = (string) Str::uuid();
        $this->start(attempt: $attempt)->assertCreated()
            ->assertJsonPath('data.status', 'a_evaluer')
            ->assertJsonPath('data.number', 1)
            ->assertJsonPath('data.can_write', true)
            ->assertJsonPath('data.ended_at', null)
            ->assertJsonPath('data.learner.id', $this->learner->id)
            ->assertJsonMissingPath('data.created_by')
            ->assertJsonMissingPath('data.attempt_id')
            ->assertJsonMissingPath('data.learner.cnie');

        $passage = Passage::query()->sole();
        $this->assertSame($this->owner()->id, $passage->created_by);
        $this->assertSame($this->company->id, $passage->company_id);
        $this->assertSame($this->event->id, $passage->event_id);
        $this->assertTrue($passage->started_at->equalTo(now()));
        $this->assertSame($passage->id, PassageAttempt::query()->where('attempt_id', $attempt)->sole()->passage_id);

        $log = AuditLog::query()->where('action', AuditAction::PassageStarted->value)->sole();
        $this->assertSame('passages', $log->category->value);
        $this->assertSame('Passage : Entreprise Fictive · '.$this->learner->user->first_name.' '.$this->learner->user->last_name, $log->subject_label);
        $this->assertSame('10:00:00', $log->new_values['debut']);
    }

    public function test_champs_injectes_ignores(): void
    {
        $other = $this->company('Autre');
        $old = $this->event('2025-12-15');
        $this->start(extra: [
            'company_id' => $other->id, 'event_id' => $old->id, 'created_by' => $this->owner($other)->id,
            'started_at' => '2020-01-01 00:00:00', 'status' => 'evalue',
        ])->assertCreated();

        $passage = Passage::query()->sole();
        $this->assertSame([$this->company->id, $this->event->id, $this->owner()->id, 'a_evaluer'], [$passage->company_id, $passage->event_id, $passage->created_by, $passage->status]);
        $this->assertTrue($passage->started_at->equalTo(now()));
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function invalidBodies(): iterable
    {
        yield 'sans identifiant de tentative' => [['attempt_id' => null]];
        yield 'identifiant non UUID' => [['attempt_id' => 'abc']];
        yield 'nouvel entretien non booléen' => [['new_meeting' => 'peut-être']];
        yield 'sans apprenant' => [['learner_id' => null]];
    }

    /** @param array<string, mixed> $body */
    #[DataProvider('invalidBodies')]
    public function test_demarrer_donnees_invalides_422(array $body): void
    {
        $this->as($this->owner())->postJson('/api/v1/me/passages', $body + [
            'learner_id' => $this->learner->id, 'attempt_id' => (string) Str::uuid(),
        ])->assertUnprocessable();
        $this->assertSame(0, $this->passageCount());
    }

    public function test_apprenant_hors_perimetre_404_identique(): void
    {
        $removed = $this->learner();
        EventLearner::query()->where('learner_id', $removed->id)->update(['removed_at' => now()]);
        $deactivated = $this->learner(['deactivated_at' => now()]);
        $notEnrolled = $this->learner(enrolled: false);
        $otherEvent = $this->learner(event: $this->event('2027-12-15'));

        $bodies = [];
        foreach ([$removed, $deactivated, $notEnrolled, $otherEvent] as $learner) {
            $bodies[] = $this->start($learner)->assertNotFound()->json();
        }
        $bodies[] = $this->as($this->owner())->postJson('/api/v1/me/passages', ['learner_id' => 999999, 'attempt_id' => (string) Str::uuid()])->assertNotFound()->json();

        $this->assertCount(1, array_unique(array_map('json_encode', $bodies)));
        $this->assertSame(0, $this->passageCount());
        $this->assertSame(0, $this->trace(AuditAction::PassageStarted));
    }

    public function test_entreprise_non_inscrite_ou_sans_evenement_courant_404(): void
    {
        $outside = $this->company('Hors événement');
        $this->start(company: $outside)->assertNotFound();

        $this->event->forceFill(['is_current' => false])->save();
        $this->start()->assertNotFound();
        $this->assertSame(0, $this->passageCount());
    }

    /** @return iterable<string, array{string, string}> */
    public static function closedMoments(): iterable
    {
        yield 'la veille, 23:59:59' => ['2026-12-14', '23:59:59'];
        yield 'le lendemain, 00:00:00' => ['2026-12-16', '00:00:00'];
        yield 'une semaine après' => ['2026-12-22', '10:00:00'];
    }

    #[DataProvider('closedMoments')]
    public function test_hors_jour_j_409(string $day, string $time): void
    {
        $this->at($time, $day);
        $this->start()->assertStatus(409)->assertJsonPath('code', 'passage_closed');
        $this->assertSame(0, $this->passageCount());
        $this->assertSame(0, PassageAttempt::query()->count());
        $this->assertSame(0, $this->trace(AuditAction::PassageStarted));
    }

    public function test_frontieres_du_jour_j_ouvertes(): void
    {
        $this->at('00:00:00');
        $this->start()->assertCreated();
        $this->at('23:59:59');
        $this->start(extra: ['new_meeting' => true])->assertCreated();
        $this->assertSame(2, $this->passageCount());
    }

    public function test_droits_roles_et_invite(): void
    {
        $this->postJson('/api/v1/me/passages', ['learner_id' => $this->learner->id, 'attempt_id' => (string) Str::uuid()])->assertUnauthorized();
        foreach ([Role::Administrateur, Role::Cme, Role::Direction, Role::Apprenant] as $role) {
            $this->as(User::factory()->withRole($role)->create())
                ->postJson('/api/v1/me/passages', ['learner_id' => $this->learner->id, 'attempt_id' => (string) Str::uuid()])
                ->assertForbidden();
        }
        $this->assertSame(0, $this->passageCount());
    }

    public function test_permission_retiree_au_role_entreprise_403(): void
    {
        $passage = $this->passage();
        $role = SpatieRole::findByName(Role::Entreprise->value, 'web');
        $role->revokePermissionTo(Permission::PassagesCreate->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        $this->start()->assertForbidden();
        $this->as($this->owner())->getJson("/api/v1/me/passages/{$passage->id}")->assertForbidden();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/finish")->assertForbidden();
        // Annuler dépend de SA permission, vérifiée séparément.
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/cancel")->assertOk();

        $role->givePermissionTo(Permission::PassagesCreate->value);
        $role->revokePermissionTo(Permission::PassagesCancel->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $other = $this->passage();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$other->id}/cancel")->assertForbidden();
        $this->assertSame(Passage::TO_EVALUATE, $other->fresh()?->status);
    }

    // ---------------------------------------------------------------- Tentatives et doubles soumissions

    public function test_meme_tentative_apres_10_s_meme_passage(): void
    {
        $attempt = (string) Str::uuid();
        $id = $this->start(attempt: $attempt)->assertCreated()->json('data.id');
        $this->at('10:00:30');
        $this->start(attempt: $attempt)->assertOk()->assertJsonPath('data.id', $id);

        $this->assertSame(1, $this->passageCount());
        $this->assertSame(1, PassageAttempt::query()->count());
        $this->assertSame(1, $this->trace(AuditAction::PassageStarted));
    }

    public function test_tentative_dont_le_passage_est_annule_409(): void
    {
        $attempt = (string) Str::uuid();
        $id = $this->start(attempt: $attempt)->json('data.id');
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/cancel")->assertOk();
        $this->at('10:01:00');

        $this->start(attempt: $attempt)->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');
        $this->assertSame(1, $this->passageCount());
    }

    public function test_tentative_reutilisee_pour_un_autre_apprenant_422(): void
    {
        $attempt = (string) Str::uuid();
        $this->start(attempt: $attempt)->assertCreated();
        $this->start($this->learner(), $attempt)->assertUnprocessable()->assertJsonValidationErrors('attempt_id');
        $this->assertSame(1, $this->passageCount());
    }

    public function test_meme_identifiant_par_deux_comptes_independants(): void
    {
        $other = $this->company('Autre');
        $this->join($this->event, $other);
        $attempt = (string) Str::uuid();
        $this->start(attempt: $attempt)->assertCreated();
        $this->start(attempt: $attempt, company: $other)->assertCreated();
        $this->assertSame(2, $this->passageCount());
    }

    public function test_filet_10_s_deux_tentatives_un_passage(): void
    {
        $id = $this->start()->assertCreated()->json('data.id');
        $this->at('10:00:09');
        $this->start()->assertOk()->assertJsonPath('data.id', $id);

        $this->assertSame(1, $this->passageCount());
        $this->assertSame(2, PassageAttempt::query()->where('passage_id', $id)->count());
        $this->assertSame(1, $this->trace(AuditAction::PassageStarted));
    }

    public function test_apres_10_s_ou_nouvel_entretien_deux_passages(): void
    {
        $this->start()->assertCreated();
        $this->start(extra: ['new_meeting' => true])->assertCreated()->assertJsonPath('data.number', 2);
        $this->at('10:00:11');
        $this->start()->assertCreated()->assertJsonPath('data.number', 3);
        $this->assertSame(3, $this->passageCount());
    }

    public function test_filet_ne_vise_ni_un_autre_apprenant_ni_une_autre_entreprise(): void
    {
        $other = $this->company('Autre');
        $this->join($this->event, $other);
        $this->start()->assertCreated();
        $this->start($this->learner())->assertCreated();
        $this->start(company: $other)->assertCreated();
        $this->assertSame(3, $this->passageCount());
    }

    /** Contre-revue du plan, constat 1 : la tentative absorbée par le filet reste associée au passage. */
    public function test_tentative_absorbee_reprise_apres_10_s(): void
    {
        $a = (string) Str::uuid();
        $b = (string) Str::uuid();
        $id = $this->start(attempt: $a)->assertCreated()->json('data.id');
        $this->at('10:00:02');
        $this->start(attempt: $b)->assertOk()->assertJsonPath('data.id', $id);

        $this->at('10:00:15');
        $this->start(attempt: $b)->assertOk()->assertJsonPath('data.id', $id);
        $this->start(attempt: $a)->assertOk()->assertJsonPath('data.id', $id);
        $this->start($this->learner(), $b)->assertUnprocessable();

        $this->assertSame(1, $this->passageCount());
        $this->assertSame(1, $this->trace(AuditAction::PassageStarted));
    }

    public function test_tentative_absorbee_puis_passage_annule_409(): void
    {
        $id = $this->start()->json('data.id');
        $b = (string) Str::uuid();
        $this->at('10:00:02');
        $this->start(attempt: $b)->assertOk();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/cancel")->assertOk();

        $this->at('10:00:20');
        $this->start(attempt: $b)->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');
        $this->assertSame(1, $this->passageCount());
    }

    public function test_reprise_apres_minuit_409(): void
    {
        $attempt = (string) Str::uuid();
        $this->start(attempt: $attempt)->assertCreated();
        $this->at('00:00:01', '2026-12-16');
        $this->start(attempt: $attempt)->assertStatus(409)->assertJsonPath('code', 'passage_closed');
    }

    // ---------------------------------------------------------------- Lire, terminer, annuler

    public function test_terminer_puis_idempotent(): void
    {
        $passage = $this->passage();
        $this->at('10:20:00');
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/finish")->assertOk()
            ->assertJsonPath('data.status', 'evalue');
        $ended = $passage->fresh()?->ended_at;
        $this->assertTrue($ended?->equalTo(now()));

        $this->at('10:30:00');
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/finish")->assertOk();
        $this->assertTrue($passage->fresh()?->ended_at?->equalTo($ended));
        $this->assertSame(1, $this->trace(AuditAction::PassageFinished));
    }

    public function test_annuler_a_evaluer_et_evalue_idempotent(): void
    {
        $toEvaluate = $this->passage();
        $evaluated = $this->passage(status: Passage::EVALUATED);
        foreach ([$toEvaluate, $evaluated] as $passage) {
            $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/cancel")->assertOk()
                ->assertJsonPath('data.status', 'annule')->assertJsonPath('data.number', null);
            $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/cancel")->assertOk();
            $fresh = $passage->fresh();
            $this->assertSame($this->owner()->id, $fresh?->cancelled_by);
            $this->assertNotNull($fresh?->cancelled_at);
        }
        $this->assertSame(2, $this->trace(AuditAction::PassageCancelled));
        $this->assertSame(['statut' => 'evalue'], AuditLog::query()->where('action', AuditAction::PassageCancelled->value)->latest('id')->first()?->old_values);
    }

    public function test_terminer_apres_annulation_409_sans_resurrection(): void
    {
        $passage = $this->passage(status: Passage::CANCELLED);
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/finish")->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');
        $this->assertSame(Passage::CANCELLED, $passage->fresh()?->status);
        $this->assertNull($passage->fresh()?->ended_at);
    }

    public function test_hors_perimetre_404_identique_sur_toutes_les_routes(): void
    {
        $other = $this->company('Autre');
        $this->join($this->event, $other);
        $foreign = $this->passage(company: $other);
        $old = $this->event('2025-12-15');
        $this->join($old, $this->company);
        $past = $this->passage(event: $old);

        $bodies = [];
        foreach ([$foreign->id, $past->id, 999999] as $id) {
            $bodies[] = $this->as($this->owner())->getJson("/api/v1/me/passages/{$id}")->assertNotFound()->json();
            $bodies[] = $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/finish")->assertNotFound()->json();
            $bodies[] = $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/cancel")->assertNotFound()->json();
        }
        $this->assertCount(1, array_unique(array_map('json_encode', $bodies)));

        $mine = $this->passage();
        $this->event->forceFill(['is_current' => false])->save();
        $this->as($this->owner())->getJson("/api/v1/me/passages/{$mine->id}")->assertNotFound();
        $this->assertSame([Passage::TO_EVALUATE, Passage::TO_EVALUATE], [$foreign->fresh()?->status, $past->fresh()?->status]);
    }

    public function test_apres_le_jour_j_lecture_seule(): void
    {
        $passage = $this->passage();
        $this->at('09:00:00', '2026-12-16');
        $this->as($this->owner())->getJson("/api/v1/me/passages/{$passage->id}")->assertOk()
            ->assertJsonPath('data.can_write', false);
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/finish")->assertStatus(409)->assertJsonPath('code', 'passage_closed');
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$passage->id}/cancel")->assertStatus(409)->assertJsonPath('code', 'passage_closed');
        $this->assertSame(Passage::TO_EVALUATE, $passage->fresh()?->status);
    }

    public function test_lecture_d_un_passage_annule_avec_son_statut(): void
    {
        $passage = $this->passage(status: Passage::CANCELLED);
        $this->as($this->owner())->getJson("/api/v1/me/passages/{$passage->id}")->assertOk()
            ->assertJsonPath('data.status', 'annule')->assertJsonPath('data.number', null);
    }

    public function test_numero_ignore_les_annules(): void
    {
        $this->passage(status: Passage::CANCELLED);
        $this->at('10:05:00');
        $second = $this->passage();
        $this->as($this->owner())->getJson("/api/v1/me/passages/{$second->id}")->assertJsonPath('data.number', 1);
    }

    // ---------------------------------------------------------------- Comptage et règles des événements

    public function test_comptage_annules_compris_et_regles_t14(): void
    {
        $admin = User::factory()->withRole(Role::Administrateur)->create();
        $other = $this->event('2027-12-15');
        $this->as($admin)->deleteJson("/api/v1/events/{$other->id}")->assertNoContent();

        $this->passage(status: Passage::CANCELLED);
        $this->event->forceFill(['is_current' => false])->save();

        $this->as($admin)->deleteJson("/api/v1/events/{$this->event->id}")->assertStatus(409)->assertJsonPath('code', 'event_has_passages');
        $this->as($admin)->patchJson("/api/v1/events/{$this->event->id}", ['date' => '2026-12-20'])->assertUnprocessable()->assertJsonValidationErrors('date');
        $this->as($admin)->deleteJson("/api/v1/events/{$this->event->id}/companies/{$this->company->id}")->assertStatus(409)->assertJsonPath('code', 'participant_has_passages');
        $this->as($admin)->deleteJson("/api/v1/events/{$this->event->id}/learners/{$this->learner->id}")->assertStatus(409)->assertJsonPath('code', 'participant_has_passages');

        $this->as($admin)->getJson("/api/v1/events/{$this->event->id}")->assertJsonPath('data.passages', 1);
        $companies = $this->as($admin)->getJson("/api/v1/events/{$this->event->id}/companies")->json('data');
        $this->assertSame(1, $companies[0]['passages']);
        $this->assertFalse($companies[0]['can_remove']);
        $this->assertSame(1, Passage::query()->count());
    }

    // ---------------------------------------------------------------- Liste et fiche

    public function test_liste_et_fiche_rencontres_de_l_entreprise_seulement(): void
    {
        $other = $this->company('Autre');
        $this->join($this->event, $other);
        $this->passage();
        $this->at('10:10:00');
        $last = $this->passage(status: Passage::EVALUATED);
        $this->at('10:20:00');
        $this->passage(status: Passage::CANCELLED);
        $this->passage(company: $other);
        $this->passage($this->learner(), $other);

        $rows = collect($this->as($this->owner())->getJson('/api/v1/me/event-learners')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame(2, $rows[$this->learner->id]['meetings']);
        $this->assertSame(0, $rows->except([$this->learner->id])->sum('meetings'));

        $sheet = $this->as($this->owner())->getJson("/api/v1/me/event-learners/{$this->learner->id}")->assertOk();
        $sheet->assertJsonPath('data.meetings', 2)
            ->assertJsonPath('data.last_meeting.id', $last->id)
            ->assertJsonPath('data.last_meeting.status', 'evalue')
            ->assertJsonPath('data.can_start', true);

        $other2 = $this->as($this->owner($other))->getJson("/api/v1/me/event-learners/{$this->learner->id}")->assertOk();
        $other2->assertJsonPath('data.meetings', 1);
    }

    public function test_annulation_du_dernier_puis_d_un_intermediaire(): void
    {
        $first = $this->passage();
        $this->at('10:10:00');
        $second = $this->passage();

        $this->as($this->owner())->postJson("/api/v1/me/passages/{$second->id}/cancel")->assertOk();
        $this->as($this->owner())->getJson("/api/v1/me/event-learners/{$this->learner->id}")
            ->assertJsonPath('data.meetings', 1)->assertJsonPath('data.last_meeting.id', $first->id);

        $this->as($this->owner())->postJson("/api/v1/me/passages/{$first->id}/cancel")->assertOk();
        $this->as($this->owner())->getJson("/api/v1/me/event-learners/{$this->learner->id}")
            ->assertJsonPath('data.meetings', 0)->assertJsonPath('data.last_meeting', null);
    }

    public function test_fiche_can_start_faux_hors_jour_j(): void
    {
        $this->at('10:00:00', '2026-12-14');
        $this->as($this->owner())->getJson("/api/v1/me/event-learners/{$this->learner->id}")->assertJsonPath('data.can_start', false);
        $this->at('10:00:00', '2026-12-16');
        $this->as($this->owner())->getJson("/api/v1/me/event-learners/{$this->learner->id}")->assertJsonPath('data.can_start', false);
    }

    public function test_liste_nombre_de_requetes_constant(): void
    {
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->as($this->owner())->getJson('/api/v1/me/event-learners')->assertOk();
            $total = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $total;
        };
        $this->passage();
        $count(); // Premier appel : caches des permissions et de la session remplis.
        $before = $count();
        foreach (range(1, 5) as $ignored) {
            $this->passage($this->learner());
        }
        $this->assertSame($before, $count());
    }

    // ---------------------------------------------------------------- Journal

    public function test_aucune_trace_sur_refus_reprise_ou_sans_effet(): void
    {
        $this->at('10:00:00', '2026-12-14');
        $this->start()->assertStatus(409);
        $this->at('10:00:00');
        $attempt = (string) Str::uuid();
        $id = $this->start(attempt: $attempt)->json('data.id');
        $this->start(attempt: $attempt)->assertOk();
        $this->start()->assertOk();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/finish")->assertOk();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/finish")->assertOk();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/cancel")->assertOk();
        $this->as($this->owner())->postJson("/api/v1/me/passages/{$id}/cancel")->assertOk();

        $this->assertSame([1, 1, 1], [
            $this->trace(AuditAction::PassageStarted),
            $this->trace(AuditAction::PassageFinished),
            $this->trace(AuditAction::PassageCancelled),
        ]);
    }
}
