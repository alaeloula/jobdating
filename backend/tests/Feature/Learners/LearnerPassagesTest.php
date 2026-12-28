<?php

namespace Tests\Feature\Learners;

use App\Enums\EvaluationTagType;
use App\Enums\Role;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * « Mes passages » de l'apprenant et « Rencontrée » (APP-02, RG-EVA-04, PC-12 ; plan T-40b v1.2, § 2.3).
 * Aucune donnée d'évaluation, ni directe ni déduite ; isolation entre apprenants ; refus des autres rôles.
 * Données fictives.
 */
class LearnerPassagesTest extends TestCase
{
    use RefreshDatabase;

    /** Clés exactes, à tous les niveaux (liste blanche). */
    private const GROUP_KEYS = ['event', 'passages'];

    private const EVENT_KEYS = ['id', 'name', 'date'];

    private const PASSAGE_KEYS = ['id', 'started_at', 'start_time_known', 'rank', 'company'];

    private const COMPANY_KEYS = ['id', 'name', 'has_logo'];

    /** « Ma journée » : clés exactes (contre-revue 1, constat 2). */
    private const DAY_KEYS = ['event', 'companies', 'program'];

    private const DAY_EVENT_KEYS = ['id', 'name', 'date', 'location', 'description', 'status'];

    private const DAY_COMPANY_KEYS = ['id', 'name', 'sector', 'floor', 'table_label', 'suggested', 'reasons', 'met'];

    private int $sequence = 0;

    private Event $current;

    private Event $old;

    private SchoolClass $class;

    private Learner $learner;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-15 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');

        $java = Filiere::query()->create(['code' => 'JAV', 'label' => 'Java']);
        $this->class = SchoolClass::query()->create(['name' => 'CLASSE-JAVA', 'filiere_id' => $java->id]);
        // Revue du code, constat 5 : l'ancien événement est créé APRÈS le récent (identifiant plus grand), pour
        // qu'un tri par identifiant seul échoue.
        $this->current = Event::query()->forceCreate([
            'name' => 'JobDating', 'school_year' => Event::schoolYearFor('2026-12-15'), 'date' => '2026-12-15',
            'location' => 'Campus Fictif', 'is_current' => true,
        ]);
        $this->old = Event::query()->forceCreate([
            'name' => 'JobDating', 'school_year' => Event::schoolYearFor('2025-12-10'), 'date' => '2025-12-10', 'location' => 'Campus Fictif',
        ]);
        $this->staff = User::factory()->withRole(Role::Administrateur)->create();
        $this->learner = $this->learner([$this->old, $this->current]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @param list<Event> $events */
    private function learner(array $events): Learner
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Apprenant)->create(['email' => "apprenant{$n}@example.test"]);
        $learner = Learner::query()->forceCreate([
            'user_id' => $user->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => (Campus::query()->first() ?? Campus::query()->create(['name' => 'Campus Fictif']))->id,
            'promotion_id' => (Promotion::query()->first() ?? Promotion::query()->create(['label' => 'Promotion Fictive']))->id,
            'class_id' => $this->class->id,
        ]);
        foreach ($events as $event) {
            EventLearner::query()->create(['event_id' => $event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
        }

        return $learner;
    }

    /** @param list<Event> $events */
    private function company(string $name, array $events, bool $active = true): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}", 'deactivated_at' => $active ? null : now()]);
        $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
        foreach ($events as $event) {
            EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id]);
        }

        return $company;
    }

    private function passage(Learner $learner, Company $company, Event $event, string $startedAt, string $status = Passage::TO_EVALUATE): Passage
    {
        return Passage::query()->forceCreate([
            'event_id' => $event->id, 'company_id' => $company->id, 'learner_id' => $learner->id,
            'started_at' => Carbon::parse($startedAt, 'UTC'), 'status' => $status, 'created_by' => $company->user_id,
            'cancelled_at' => $status === Passage::CANCELLED ? now() : null,
        ]);
    }

    private function as(User $user, string $path): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web')->getJson('/api/v1/'.$path);
    }

    private function mine(?Learner $learner = null): TestResponse
    {
        return $this->as(($learner ?? $this->learner)->user, 'me/learner-passages')->assertOk();
    }

    /** Réponse complète de « Ma journée ». @return array<mixed> */
    private function day(): array
    {
        return $this->as($this->learner->user, 'me/learner-event')->assertOk()->json();
    }

    /**
     * Contre-revue 1, constat 2 : clés exactes à TOUS les niveaux des deux réponses, enveloppe comprise.
     *
     * @param  array<mixed>  $passages
     * @param  array<mixed>  $day
     */
    private function assertWhitelists(array $passages, array $day): void
    {
        self::assertSame(['data'], array_keys($passages));
        foreach ($passages['data'] as $group) {
            self::assertSame(self::GROUP_KEYS, array_keys($group));
            self::assertSame(self::EVENT_KEYS, array_keys($group['event']));
            foreach ($group['passages'] as $p) {
                self::assertSame(self::PASSAGE_KEYS, array_keys($p));
                self::assertSame(self::COMPANY_KEYS, array_keys($p['company']));
            }
        }
        self::assertSame(['data'], array_keys($day));
        self::assertEqualsCanonicalizing(self::DAY_KEYS, array_keys($day['data']));
        self::assertSame(self::DAY_EVENT_KEYS, array_keys($day['data']['event']));
        self::assertSame([], $day['data']['program']);
        foreach ($day['data']['companies'] as $company) {
            self::assertSame(self::DAY_COMPANY_KEYS, array_keys($company));
            self::assertSame(['filiere', 'competences'], array_keys($company['reasons']));
        }
    }

    /** @return array<string, bool> nom de l'entreprise → `met` */
    private function met(?Learner $learner = null): array
    {
        $companies = $this->as(($learner ?? $this->learner)->user, 'me/learner-event')->assertOk()->json('data.companies');

        return array_column($companies, 'met', 'name');
    }

    // ---------------------------------------------------------------- Liste blanche et ordre

    public function test_cles_exactes_tri_rang_formats_et_annules_exclus(): void
    {
        $alpha = $this->company('Alpha Fictive', [$this->old, $this->current]);
        $beta = $this->company('Beta Fictive', [$this->current]);
        $this->passage($this->learner, $alpha, $this->old, '2025-12-10 09:00:00');
        $this->passage($this->learner, $alpha, $this->old, '2025-12-10 08:00:00', Passage::CANCELLED);
        $second = $this->passage($this->learner, $alpha, $this->current, '2026-12-15 10:00:00');
        // Même seconde : rang par identifiant croissant, affichage par identifiant décroissant.
        $third = $this->passage($this->learner, $alpha, $this->current, '2026-12-15 10:00:00');
        $b = $this->passage($this->learner, $beta, $this->current, '2026-12-15 11:00:00');
        $this->passage($this->learner, $beta, $this->current, '2026-12-15 11:30:00', Passage::CANCELLED);
        // Contre-revue 1, constat 5 : créé APRÈS `$b` (identifiant plus grand) mais commencé AVANT : l'heure de
        // début décide de l'ordre d'affichage et du rang, pas l'identifiant.
        $early = $this->passage($this->learner, $beta, $this->current, '2026-12-15 08:30:00');

        $data = $this->mine()->json('data');
        self::assertCount(2, $data);
        foreach ($data as $group) {
            self::assertSame(self::GROUP_KEYS, array_keys($group));
            self::assertSame(self::EVENT_KEYS, array_keys($group['event']));
            foreach ($group['passages'] as $p) {
                self::assertSame(self::PASSAGE_KEYS, array_keys($p));
                self::assertSame(self::COMPANY_KEYS, array_keys($p['company']));
            }
        }
        self::assertSame(['id' => $this->current->id, 'name' => $this->current->fullName(), 'date' => '2026-12-15'], $data[0]['event']);
        self::assertSame('2025-12-10', $data[1]['event']['date']);
        self::assertSame([$b->id, $third->id, $second->id, $early->id], array_column($data[0]['passages'], 'id'));
        self::assertSame([2, 3, 2, 1], array_column($data[0]['passages'], 'rank'));
        self::assertSame(1, $data[1]['passages'][0]['rank']);
        // Revue du code, constat 5 : l'ordre suit la date (l'ancien événement a le plus grand identifiant).
        self::assertGreaterThan($this->current->id, $this->old->id);
        self::assertSame([$this->current->id, $this->old->id], array_column($this->mine()->json('data.*.event'), 'id'));
        self::assertSame('2026-12-15T11:00:00+00:00', $data[0]['passages'][0]['started_at']);
        self::assertSame(['id' => $beta->id, 'name' => 'Beta Fictive', 'has_logo' => false], $data[0]['passages'][0]['company']);
    }

    // ---------------------------------------------------------------- L'évaluation ne change rien

    public function test_sauvegarde_finalisation_et_evaluation_ne_changent_aucune_reponse(): void
    {
        $alpha = $this->company('Alpha Fictive', [$this->current]);
        $beta = $this->company('Beta Fictive', [$this->current]);
        // Beta : démarré APRÈS Alpha mais finalisé AVANT (le tri ne doit suivre que l'heure de début).
        $passage = $this->passage($this->learner, $alpha, $this->current, '2026-12-15 10:00:00');
        $other = $this->passage($this->learner, $beta, $this->current, '2026-12-15 10:30:00');
        $other->forceFill(['status' => Passage::EVALUATED, 'ended_at' => Carbon::parse('2026-12-15 10:35:00', 'UTC')])->save();

        // Revue du code, constat 3 : réponses COMPLÈTES des deux routes, comparées aux trois moments.
        $reference = [$this->mine()->json(), $this->day()];
        self::assertTrue($this->met()['Alpha Fictive']);
        $this->assertWhitelists(...$reference);

        // 1. Première sauvegarde : le passage reste « à évaluer ».
        $other = OpportunityType::query()->create(['label' => 'Autre fictive', 'seed_key' => 'opportunity.autre', 'position' => 9, 'active' => true]);
        $recruiter = new CompanyRecruiter(['name' => 'Recruteur Fictif', 'email' => 'recruteur@example.test', 'phone' => '0600000000', 'job_title' => 'RH']);
        $recruiter->company_id = $alpha->id;
        $recruiter->save();
        $evaluation = Evaluation::query()->forceCreate([
            'passage_id' => $passage->id, 'outcome' => 'retenu', 'level_technical' => 4, 'level_communication' => 3,
            'level_motivation' => 4, 'level_fit' => 2, 'comment' => 'Commentaire fictif', 'opportunity_type_id' => $other->id,
            'opportunity_other' => 'Mission fictive', 'followup_requested' => true, 'recruiter_id' => $recruiter->id, 'updated_by' => $alpha->user_id,
        ]);
        // Contre-revue 1, constat 2 : une étiquette liée à l'évaluation.
        $tag = EvaluationTag::query()->forceCreate(['type' => EvaluationTagType::Strength, 'label' => 'Atout fictif', 'position' => 99, 'active' => true]);
        $evaluation->tags()->attach($tag->id);
        $saved = [$this->mine()->json(), $this->day()];
        $this->assertWhitelists(...$saved);
        self::assertSame($reference, $saved);

        // 2. Finalisation, heure de fin distincte.
        $passage->forceFill(['status' => Passage::EVALUATED, 'ended_at' => Carbon::parse('2026-12-15 11:00:00', 'UTC')])->save();
        $final = [$this->mine()->json(), $this->day()];
        $this->assertWhitelists(...$final);
        self::assertSame($reference, $final);
        $raw = (string) $this->mine()->getContent();
        $rawDay = (string) $this->as($this->learner->user, 'me/learner-event')->getContent();
        foreach (['retenu', 'Commentaire', 'Mission', 'Recruteur', 'Atout', 'evalue', 'a_evaluer', 'ended_at', 'outcome', '11:00:00'] as $forbidden) {
            self::assertStringNotContainsString($forbidden, $raw);
            self::assertStringNotContainsString($forbidden, $rawDay);
        }
        // « status » existe dans « Ma journée » (état de l'ÉVÉNEMENT), jamais dans l'historique.
        self::assertStringNotContainsString('status', $raw);

        // 3. Annulation de la dernière rencontre valable : la ligne disparaît, la pastille s'éteint.
        $passage->forceFill(['status' => Passage::CANCELLED, 'cancelled_at' => now()])->save();
        self::assertSame([$beta->id], array_column($this->mine()->json('data.0.passages.*.company'), 'id'));
        self::assertFalse($this->met()['Alpha Fictive']);
    }

    // ---------------------------------------------------------------- « Rencontrée »

    public function test_met_une_seule_cause_d_exclusion_par_entreprise(): void
    {
        $other = $this->learner([$this->old, $this->current]);
        $temoin = $this->company('Temoin Fictive', [$this->current]);
        $autreApprenant = $this->company('Autre Apprenant Fictive', [$this->current]);
        $ancien = $this->company('Ancien Evenement Fictive', [$this->old, $this->current]);
        $annule = $this->company('Annule Fictive', [$this->current]);
        $this->passage($this->learner, $temoin, $this->current, '2026-12-15 10:00:00');
        $this->passage($other, $autreApprenant, $this->current, '2026-12-15 10:00:00');
        $this->passage($this->learner, $ancien, $this->old, '2025-12-10 10:00:00');
        $this->passage($this->learner, $annule, $this->current, '2026-12-15 10:00:00', Passage::CANCELLED);

        self::assertSame(['Ancien Evenement Fictive' => false, 'Annule Fictive' => false, 'Autre Apprenant Fictive' => false, 'Temoin Fictive' => true], collect($this->met())->sortKeys()->all());
        self::assertTrue($this->met($other)['Autre Apprenant Fictive']);
    }

    // ---------------------------------------------------------------- Périmètres

    public function test_historique_garde_apres_retrait_archive_compte_desactive_et_sans_courant(): void
    {
        $alpha = $this->company('Alpha Fictive', [$this->old], active: false);
        $this->passage($this->learner, $alpha, $this->old, '2025-12-10 09:00:00');
        // Retrait de l'événement courant (aucun passage dans ce dernier : retrait autorisé).
        EventLearner::query()->where('learner_id', $this->learner->id)->where('event_id', $this->current->id)->update(['removed_at' => now()]);
        $this->as($this->learner->user, 'me/learner-event')->assertOk()->assertJsonPath('data', null);
        self::assertSame('Alpha Fictive', $this->mine()->json('data.0.passages.0.company.name'));

        $this->old->forceFill(['archived_at' => now()])->save();
        self::assertSame('Alpha Fictive', $this->mine()->json('data.0.passages.0.company.name'));

        // Plus aucun événement courant (colonne générée d'après `is_current`).
        $this->current->forceFill(['is_current' => false])->save();
        $this->as($this->learner->user, 'me/learner-event')->assertOk()->assertJsonPath('data', null);
        self::assertCount(1, $this->mine()->json('data'));
    }

    // ---------------------------------------------------------------- Isolation et droits

    public function test_isolation_entre_apprenants_et_roles_refuses(): void
    {
        $alpha = $this->company('Alpha Fictive', [$this->current]);
        $other = $this->learner([$this->current]);
        $mine = $this->passage($this->learner, $alpha, $this->current, '2026-12-15 10:00:00');
        $this->passage($other, $alpha, $this->current, '2026-12-15 10:05:00');

        self::assertSame([$mine->id], array_column($this->mine()->json('data.0.passages'), 'id'));
        // Un identifiant d'un autre apprenant en paramètre ne change rien.
        $this->app['auth']->forgetGuards();
        $response = $this->actingAs($this->learner->user, 'web')->getJson('/api/v1/me/learner-passages?learner_id='.$other->id.'&learner='.$other->id)->assertOk();
        self::assertSame([$mine->id], array_column($response->json('data.0.passages'), 'id'));

        foreach ([$this->staff, User::factory()->withRole(Role::Cme)->create(), User::factory()->withRole(Role::Direction)->create(), $alpha->user] as $user) {
            $this->as($user, 'me/learner-passages')->assertForbidden();
        }
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/me/learner-passages')->assertUnauthorized();

        // Compte apprenant sans fiche : liste vide.
        $orphan = User::factory()->withRole(Role::Apprenant)->create(['email' => 'orphelin@example.test']);
        self::assertSame([], $this->as($orphan, 'me/learner-passages')->assertOk()->json('data'));
    }

    // ---------------------------------------------------------------- Budgets de requêtes

    public function test_nombre_de_requetes_constant(): void
    {
        $count = function (string $path): int {
            $this->app['auth']->forgetGuards();
            $this->actingAs($this->learner->user, 'web');
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/v1/'.$path)->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        $add = function (int $from, int $to): void {
            foreach (range($from, $to) as $i) {
                $company = $this->company("Entreprise {$i}", [$this->old, $this->current]);
                // Une sur deux rencontrée : `met` vrai et faux à chaque volume.
                if ($i % 2 === 0) {
                    $this->passage($this->learner, $company, $this->current, sprintf('2026-12-15 09:%02d:00', $i));
                    $this->passage($this->learner, $company, $this->old, sprintf('2025-12-10 09:%02d:00', $i));
                }
            }
        };
        $add(1, 10);
        $count('me/learner-passages');
        $passages = $count('me/learner-passages');
        $day = $count('me/learner-event');
        $add(11, 40);
        self::assertSame($passages, $count('me/learner-passages'));
        self::assertSame($day, $count('me/learner-event'));
        self::assertContains(true, $this->met());
        self::assertContains(false, $this->met());
    }
}
