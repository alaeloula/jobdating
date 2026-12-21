<?php

namespace Tests\Feature\Companies;

use App\Enums\Role;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\Cv\CvStorage;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * « Apprenants » de l'espace entreprise (ENT-02, RG-ENT-01 à 05, PC-15 ; plan T-23 v1.1, § 4).
 * Données fictives uniquement.
 */
class CompanyLearnersTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/me/event-learners';

    private const CNIE_SENTINEL = 'ZZ987654';

    private const PHONE_SENTINEL = '0611223344';

    private int $sequence = 0;

    private Event $event;

    private Company $company;

    private SchoolClass $class;

    private Campus $campus;

    private Promotion $promotion;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-11-30 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        Storage::fake(CvStorage::DISK);
        $this->withHeader('Origin', 'http://localhost');

        $this->class = SchoolClass::query()->create(['name' => 'CLASSE-A', 'filiere_id' => Filiere::query()->create(['code' => 'JAV', 'label' => 'JAVA'])->id]);
        $this->campus = Campus::query()->create(['name' => 'Campus Fictif']);
        $this->promotion = Promotion::query()->create(['label' => 'Promotion Fictive']);
        $this->event = $this->event('2026-12-15', current: true);
        $this->company = $this->company();
        $this->join($this->event, $this->company);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function event(string $date, bool $current = false): Event
    {
        return Event::query()->forceCreate([
            'name' => 'JobDating',
            'school_year' => Event::schoolYearFor($date),
            'date' => $date,
            'location' => 'Campus Fictif',
            'is_current' => $current,
        ]);
    }

    private function company(): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}"]);

        return Company::query()->forceCreate([
            'user_id' => $user->id, 'name' => "Entreprise Fictive {$n}", 'credentials_version' => 1,
        ]);
    }

    private function join(Event $event, Company $company): void
    {
        EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id, 'floor' => '1', 'table_label' => 'B12']);
    }

    /** @param array<string, mixed> $user  @param array<string, mixed> $learner */
    private function learner(array $user = [], array $learner = [], ?Event $event = null, bool $enrolled = true, bool $removed = false): Learner
    {
        $n = ++$this->sequence;
        $account = User::factory()->withRole(Role::Apprenant)->create($user + [
            'first_name' => "Prénom{$n}", 'last_name' => "Nom{$n}", 'email' => "apprenant{$n}@example.test",
        ]);
        $model = Learner::query()->forceCreate($learner + [
            'user_id' => $account->id,
            'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => $this->campus->id,
            'promotion_id' => $this->promotion->id,
            'class_id' => $this->class->id,
        ]);
        if ($enrolled) {
            EventLearner::query()->create([
                'event_id' => ($event ?? $this->event)->id, 'learner_id' => $model->id,
                'enrolled_at' => now(), 'removed_at' => $removed ? now() : null,
            ]);
        }

        return $model;
    }

    private function asCompany(?Company $company = null): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs(($company ?? $this->company)->user, 'web');
    }

    /** @param array<string, mixed> $query @return list<int> */
    private function ids(array $query = [], ?Company $company = null): array
    {
        return array_column($this->asCompany($company)->getJson(self::URL.'?'.http_build_query($query))->assertOk()->json('data'), 'id');
    }

    // ------------------------------------------------------------------ Droits

    public function test_autres_roles_et_invite_refuses(): void
    {
        foreach ([Role::Administrateur, Role::Cme, Role::Direction, Role::Apprenant] as $role) {
            $this->app['auth']->forgetGuards();
            $this->actingAs(User::factory()->withRole($role)->create(), 'web')->getJson(self::URL)->assertForbidden();
        }
        $this->app['auth']->forgetGuards();
        $this->getJson(self::URL)->assertUnauthorized();
    }

    public function test_entreprise_sans_fiche_refusee(): void
    {
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => 'sans-fiche']);
        $this->actingAs($user, 'web')->getJson(self::URL)->assertForbidden();
    }

    public function test_compte_entreprise_desactive_apres_une_reponse(): void
    {
        $this->learner();
        $this->asCompany()->getJson(self::URL)->assertOk();
        $this->company->user->forceFill(['deactivated_at' => now()])->save();

        $this->getJson(self::URL)->assertUnauthorized();
    }

    public function test_routes_cme_toujours_fermees_a_l_entreprise(): void
    {
        $learner = $this->learner();
        $this->asCompany()->postJson('/api/v1/learners/search', [])->assertForbidden();
        $this->asCompany()->getJson("/api/v1/learners/{$learner->id}")->assertForbidden();
    }

    // ------------------------------------------------------------------ Périmètre

    public function test_non_participante_ou_aucun_evenement_courant(): void
    {
        $this->learner();
        $other = $this->company();
        $this->asCompany($other)->getJson(self::URL)->assertOk()
            ->assertExactJson(['state' => 'not_participating', 'event' => null, 'placement' => null, 'data' => [], 'meta' => null]);

        $this->event->forceFill(['is_current' => false])->save();
        $this->asCompany()->getJson(self::URL)->assertOk()->assertJsonPath('state', 'not_participating')->assertJsonPath('data', []);
    }

    /** @return array<string, array{0: string}> */
    public static function eventDates(): array
    {
        return ['à venir' => ['2026-12-15'], 'jour J' => ['2026-11-30'], 'terminé mais courant' => ['2026-11-20']];
    }

    #[DataProvider('eventDates')]
    public function test_liste_ouverte_avant_pendant_et_apres_le_jour_j(string $date): void
    {
        $this->event->forceFill(['date' => $date])->save();
        $learner = $this->learner();

        $response = $this->asCompany()->getJson(self::URL)->assertOk();
        $response->assertJsonPath('state', 'open')
            ->assertJsonPath('event.id', $this->event->id)
            ->assertJsonPath('placement', ['floor' => '1', 'table_label' => 'B12']);
        $this->assertSame([$learner->id], array_column($response->json('data'), 'id'));
    }

    public function test_seuls_les_inscrits_actifs_non_retires(): void
    {
        $kept = $this->learner();
        $this->learner(enrolled: false);
        $this->learner(removed: true);
        $this->learner(['deactivated_at' => now()]);
        $deleted = $this->learner();
        $deleted->user->delete();
        $this->learner(event: $this->event('2027-12-15'));

        $this->assertSame([$kept->id], $this->ids());
    }

    public function test_changement_d_evenement_courant(): void
    {
        $inA = $this->learner();
        $b = $this->event('2027-12-15');
        $inB = $this->learner(event: $b);
        $both = $this->company();
        $this->join($this->event, $both);
        $this->join($b, $both);

        $this->assertSame([$inA->id], $this->ids(company: $both));
        $this->event->forceFill(['is_current' => false])->save();
        $b->forceFill(['is_current' => true])->save();

        $this->asCompany()->getJson(self::URL)->assertOk()->assertJsonPath('state', 'not_participating');
        $this->assertSame([$inB->id], $this->ids(company: $both));
    }

    public function test_parametres_parasites_ignores(): void
    {
        $kept = $this->learner();
        $this->learner(['deactivated_at' => now()]);
        $other = $this->event('2027-12-15');
        $this->learner(event: $other);
        $stranger = $this->company();
        $this->join($other, $stranger);

        $this->assertSame([$kept->id], $this->ids(['event_id' => $other->id, 'company_id' => $stranger->id, 'status' => 'desactive', 'competence_id' => 1]));
    }

    // ------------------------------------------------------------------ Recherche

    public function test_recherche_partielle_majuscules_accents_ordre_et_email(): void
    {
        $elodie = $this->learner(['first_name' => 'Élodie', 'last_name' => 'Martin', 'email' => 'e.martin@example.test']);
        $this->learner(['first_name' => 'Karim', 'last_name' => 'Alaoui', 'email' => 'k.alaoui@example.test']);

        foreach (['ELODIE', 'elo', 'MART', 'Élodie Martin', 'martin elodie', 'MARTIN ÉLO', 'e.martin@example', 'E.MARTIN@EXAMPLE.TEST'] as $term) {
            $this->assertSame([$elodie->id], $this->ids(['search' => $term]), "Recherche « {$term} »");
        }
    }

    public function test_recherche_par_cnie_ou_telephone_ne_trouve_rien(): void
    {
        $this->learner(['phone' => self::PHONE_SENTINEL], ['cnie' => self::CNIE_SENTINEL]);

        $this->assertSame([], $this->ids(['search' => self::CNIE_SENTINEL]));
        $this->assertSame([], $this->ids(['search' => self::PHONE_SENTINEL]));
        $this->assertSame([], $this->ids(['search' => '%']));
        $this->assertSame([], $this->ids(['search' => '_']));
    }

    public function test_recherche_combinee_aux_filtres_et_au_perimetre(): void
    {
        $other = SchoolClass::query()->create(['name' => 'CLASSE-B', 'filiere_id' => Filiere::query()->create(['code' => 'PHP', 'label' => 'PHP'])->id]);
        $java = $this->learner(['first_name' => 'Sara', 'last_name' => 'Idrissi']);
        $this->learner(['first_name' => 'Sara', 'last_name' => 'Idrissi'], ['class_id' => $other->id]);
        $this->learner(['first_name' => 'Sara', 'last_name' => 'Idrissi'], enrolled: false);

        $this->assertSame([$java->id], $this->ids(['search' => 'idrissi sara', 'filiere_id' => $this->class->filiere_id]));
    }

    // ------------------------------------------------------------------ Filtres

    public function test_chaque_filtre_et_referentiels_inactifs(): void
    {
        $inactiveCampus = Campus::query()->create(['name' => 'Campus Fermé', 'active' => false]);
        $inactiveClass = SchoolClass::query()->create(['name' => 'CLASSE-FERMEE', 'filiere_id' => Filiere::query()->create(['code' => 'DAT', 'label' => 'DATA'])->id, 'active' => false]);
        $otherPromotion = Promotion::query()->create(['label' => 'Promotion Autre']);

        $base = $this->learner();
        $onClosedCampus = $this->learner(learner: ['campus_id' => $inactiveCampus->id]);
        $inClosedClass = $this->learner(learner: ['class_id' => $inactiveClass->id]);
        $otherPromo = $this->learner(learner: ['promotion_id' => $otherPromotion->id]);
        $withCv = $this->learner();
        DB::table('cv_documents')->insert([
            'learner_id' => $withCv->id, 'source' => 'televerse', 'added_at' => now(), 'version' => (string) Str::uuid(),
            'path' => 'cvs/fictif.bin', 'sha256' => str_repeat('a', 64), 'size' => 10, 'mime' => 'application/pdf',
        ]);

        $this->assertSame([$onClosedCampus->id], $this->ids(['campus_id' => $inactiveCampus->id]));
        $this->assertSame([$inClosedClass->id], $this->ids(['class_id' => $inactiveClass->id]));
        $this->assertSame([$inClosedClass->id], $this->ids(['filiere_id' => $inactiveClass->filiere_id]));
        $this->assertSame([$otherPromo->id], $this->ids(['promotion_id' => $otherPromotion->id]));
        $this->assertEqualsCanonicalizing([$base->id, $onClosedCampus->id, $otherPromo->id, $withCv->id], $this->ids(['filiere_id' => $this->class->filiere_id]));
        $this->assertSame([$withCv->id], $this->ids(['cv' => 'with']));
    }

    /** @return array<string, array{0: array<string, mixed>}> */
    public static function invalidQueries(): array
    {
        return [
            'cv sans' => [['cv' => 'without']],
            'page zéro' => [['page' => 0]],
            'texte trop long' => [['search' => str_repeat('a', 101)]],
            'identifiant non entier' => [['campus_id' => 'abc']],
        ];
    }

    /** @param array<string, mixed> $query */
    #[DataProvider('invalidQueries')]
    public function test_validation(array $query): void
    {
        $this->asCompany()->getJson(self::URL.'?'.http_build_query($query))->assertUnprocessable();
    }

    // ------------------------------------------------------------------ Pagination et réponse

    public function test_pagination_cinquante_et_tri_stable(): void
    {
        foreach (range(1, 55) as $i) {
            $this->learner(['first_name' => 'Prénom', 'last_name' => sprintf('Nom%02d', 56 - $i)]);
        }

        $first = $this->asCompany()->getJson(self::URL)->assertOk();
        $this->assertCount(50, $first->json('data'));
        $this->assertSame(['current_page' => 1, 'last_page' => 2, 'total' => 55], $first->json('meta'));
        $this->assertSame('Nom01', $first->json('data.0.last_name'));
        $this->assertCount(5, $this->asCompany()->getJson(self::URL.'?page=2')->assertOk()->json('data'));
    }

    public function test_reponse_liste_blanche_sans_donnee_interdite(): void
    {
        $this->learner(['phone' => self::PHONE_SENTINEL], ['cnie' => self::CNIE_SENTINEL]);

        $response = $this->asCompany()->getJson(self::URL)->assertOk();
        $this->assertSame(['id', 'first_name', 'last_name', 'email', 'filiere', 'campus', 'school_class', 'promotion', 'has_cv', 'meetings'], array_keys($response->json('data.0')));
        $this->assertSame(['id', 'name', 'date', 'location'], array_keys($response->json('event')));
        $body = (string) $response->getContent();
        foreach ([self::CNIE_SENTINEL, self::PHONE_SENTINEL, 'cnie', 'phone', 'status', 'version', 'path', 'competences'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $body, "« {$forbidden} » ne doit pas figurer dans la réponse.");
        }
    }

    public function test_nombre_de_requetes_constant(): void
    {
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->asCompany()->getJson(self::URL)->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        foreach (range(1, 10) as $i) {
            $this->learner();
        }
        // Premier appel : chargement unique des droits du compte (cache des permissions), hors mesure.
        $count();
        $small = $count();
        foreach (range(1, 50) as $i) {
            $this->learner();
        }

        $this->assertSame($small, $count());
    }
}
