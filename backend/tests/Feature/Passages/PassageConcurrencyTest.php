<?php

namespace Tests\Feature\Passages;

use App\Enums\AuditAction;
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
use App\Services\Events\EventParticipationService;
use App\Services\Events\EventRuleException;
use App\Services\Events\EventService;
use App\Services\Passages\PassageService;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\TestCase;

/**
 * Passages : opérations simultanées sur MySQL à DEUX connexions réelles (plan T-30 v1.3, § 4). L'enfant
 * attend un verrou détenu par le parent (preuve InnoDB), puis relit l'état validé. Données fictives.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class PassageConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private const DAY = '2026-12-15';

    private Event $event;

    private Company $company;

    private User $owner;

    private Learner $learner;

    private User $admin;

    private string $outcome;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse(self::DAY.' 10:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
        $this->event = Event::query()->forceCreate(['name' => 'JobDating', 'school_year' => Event::schoolYearFor(self::DAY), 'date' => self::DAY, 'location' => 'Campus Fictif', 'is_current' => true]);
        $this->owner = User::factory()->withRole(Role::Entreprise)->create(['email' => 'entreprise@example.test', 'username' => 'entreprise-fictive']);
        $this->company = Company::query()->forceCreate(['user_id' => $this->owner->id, 'name' => 'Entreprise Fictive', 'credentials_version' => 1]);
        EventCompany::query()->create(['event_id' => $this->event->id, 'company_id' => $this->company->id]);

        $class = SchoolClass::query()->create(['name' => 'CLASSE-A', 'filiere_id' => Filiere::query()->create(['code' => 'JAV', 'label' => 'JAVA'])->id]);
        $account = User::factory()->withRole(Role::Apprenant)->create(['first_name' => 'Prénom', 'last_name' => 'Fictif', 'email' => 'apprenant@example.test']);
        $this->learner = Learner::query()->forceCreate([
            'user_id' => $account->id, 'cnie' => 'ZZ000001', 'campus_id' => Campus::query()->create(['name' => 'Campus Fictif'])->id,
            'promotion_id' => Promotion::query()->create(['label' => 'Promotion Fictive'])->id, 'class_id' => $class->id,
        ]);
        EventLearner::query()->create(['event_id' => $this->event->id, 'learner_id' => $this->learner->id, 'enrolled_at' => now()]);
        $this->outcome = (string) tempnam(sys_get_temp_dir(), 't30-outcome');
    }

    protected function tearDown(): void
    {
        @unlink($this->outcome);
        Carbon::setTestNow();
        parent::tearDown();
    }

    /**
     * Lance `$operation` dans l'enfant ; son issue (« 201 : id », « 200 : id », « 404 », « 409 : code »,
     * « 422 », « ok ») est écrite dans un fichier lu par le parent.
     *
     * @param  Closure(): mixed  $operation
     * @return array{pid: int, start: string, result: string, connection: string}
     */
    private function inChild(Closure $operation): array
    {
        $outcome = $this->outcome;

        return $this->fork(function () use ($operation, $outcome): void {
            try {
                $result = $operation();
                file_put_contents($outcome, is_array($result) ? ($result['created'] ? '201 : ' : '200 : ').$result['passage']->id : 'ok');
            } catch (HttpException $e) {
                file_put_contents($outcome, (string) $e->getStatusCode());
            } catch (ValidationException) {
                file_put_contents($outcome, '422');
            } catch (EventRuleException $e) {
                file_put_contents($outcome, '409 : '.$e->errorCode);
            }
        });
    }

    /** @return array{passage: Passage, created: bool} */
    private function startAs(?string $attempt = null, bool $newMeeting = false): array
    {
        return app(PassageService::class)->start(
            User::query()->findOrFail($this->owner->id),
            $this->learner->id,
            $attempt ?? (string) Str::uuid(),
            $newMeeting,
        );
    }

    public function test_deux_demarrages_simultanes_un_passage(): void
    {
        $child = $this->inChild(function () {
            // Image de lecture de l'enfant établie AVANT la validation du parent : seule une lecture
            // verrouillante après l'attente peut voir le passage du parent.
            DB::beginTransaction();
            Passage::query()->count();
            $result = $this->startAs();
            DB::commit();

            return $result;
        });

        DB::beginTransaction();
        $created = $this->startAs()['passage'];
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200 : '.$created->id, file_get_contents($this->outcome));
        $this->assertSame(1, Passage::query()->count());
        $this->assertSame(2, PassageAttempt::query()->where('passage_id', $created->id)->count());
        $this->assertSame(1, AuditLog::query()->where('action', AuditAction::PassageStarted->value)->count());
    }

    public function test_meme_tentative_envoyee_deux_fois_en_meme_temps(): void
    {
        $attempt = (string) Str::uuid();
        $child = $this->inChild(fn () => $this->startAs($attempt, newMeeting: true));

        DB::beginTransaction();
        $created = $this->startAs($attempt, newMeeting: true)['passage'];
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200 : '.$created->id, file_get_contents($this->outcome));
        $this->assertSame(1, Passage::query()->count());
        $this->assertSame(1, PassageAttempt::query()->count());
    }

    public function test_demarrage_pendant_un_retrait_de_l_apprenant_404(): void
    {
        $child = $this->inChild(fn () => $this->startAs());

        DB::beginTransaction();
        app(EventParticipationService::class)->removeLearner($this->event, $this->learner, $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('404', file_get_contents($this->outcome));
        $this->assertSame(0, Passage::query()->count());
    }

    public function test_retrait_de_l_apprenant_pendant_un_demarrage_refuse(): void
    {
        $child = $this->inChild(fn () => app(EventParticipationService::class)->removeLearner(
            Event::query()->findOrFail($this->event->id), Learner::query()->findOrFail($this->learner->id), User::query()->findOrFail($this->admin->id),
        ));

        DB::beginTransaction();
        $this->startAs();
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : participant_has_passages', file_get_contents($this->outcome));
        $this->assertNull(EventLearner::query()->where('learner_id', $this->learner->id)->value('removed_at'));
    }

    public function test_demarrage_pendant_un_retrait_de_l_entreprise_404(): void
    {
        $child = $this->inChild(fn () => $this->startAs());

        DB::beginTransaction();
        app(EventParticipationService::class)->removeCompany($this->event, $this->company, $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('404', file_get_contents($this->outcome));
        $this->assertSame(0, Passage::query()->count());
    }

    public function test_changement_de_date_pendant_un_demarrage_refuse(): void
    {
        $child = $this->inChild(fn () => app(EventService::class)->update(
            Event::query()->findOrFail($this->event->id), ['date' => '2026-12-20'], User::query()->findOrFail($this->admin->id),
        ));

        DB::beginTransaction();
        $this->startAs();
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('422', file_get_contents($this->outcome));
        $this->assertSame(self::DAY, $this->event->fresh()?->date->toDateString());
    }

    public function test_demarrage_pendant_un_changement_de_date_409(): void
    {
        $child = $this->inChild(fn () => $this->startAs());

        DB::beginTransaction();
        app(EventService::class)->update($this->event, ['date' => '2026-12-20'], $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(0, Passage::query()->count());
    }

    public function test_demarrage_pendant_le_retrait_du_statut_courant_404(): void
    {
        $child = $this->inChild(fn () => $this->startAs());

        DB::beginTransaction();
        app(EventService::class)->unsetCurrent($this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('404', file_get_contents($this->outcome));
        $this->assertSame(0, Passage::query()->count());
    }

    /** Vérification du plan v1.2 : attente sur un PASSAGE en cours d'annulation, validée après minuit. */
    public function test_attente_sur_un_passage_annule_apres_minuit_409(): void
    {
        Carbon::setTestNow(Carbon::parse(self::DAY.' 23:59:55', Event::TIMEZONE));
        $recent = $this->startAs()['passage'];
        $midnight = (string) tempnam(sys_get_temp_dir(), 't30-midnight');
        unlink($midnight);
        // Horloge de l'enfant : 23:59:59 tant que le parent n'a pas franchi minuit, 00:00:01 ensuite.
        Carbon::setTestNow(fn () => file_exists($midnight)
            ? Carbon::parse('2026-12-16 00:00:01', Event::TIMEZONE)
            : Carbon::parse(self::DAY.' 23:59:59', Event::TIMEZONE));
        $child = $this->inChild(fn () => $this->startAs());

        DB::beginTransaction();
        app(PassageService::class)->cancel($this->owner, $recent->id);
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(1, Passage::query()->count());
        $this->assertSame(1, PassageAttempt::query()->count());
        $this->assertSame(1, AuditLog::query()->where('action', AuditAction::PassageStarted->value)->count());
    }

    public function test_terminer_pendant_une_annulation_sans_resurrection(): void
    {
        $passage = $this->startAs()['passage'];
        $child = $this->inChild(fn () => app(PassageService::class)->finish(User::query()->findOrFail($this->owner->id), $passage->id));

        DB::beginTransaction();
        app(PassageService::class)->cancel($this->owner, $passage->id);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : passage_cancelled', file_get_contents($this->outcome));
        $this->assertSame(Passage::CANCELLED, $passage->fresh()?->status);
        $this->assertNull($passage->fresh()?->ended_at);
    }

    // ---------------------------------------------------------------- Revue du code T-30 : cas complémentaires

    public function test_retrait_de_l_entreprise_pendant_un_demarrage_refuse(): void
    {
        $child = $this->inChild(fn () => app(EventParticipationService::class)->removeCompany(
            Event::query()->findOrFail($this->event->id), Company::query()->findOrFail($this->company->id), User::query()->findOrFail($this->admin->id),
        ));

        DB::beginTransaction();
        $this->startAs();
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : participant_has_passages', file_get_contents($this->outcome));
        $this->assertTrue(EventCompany::query()->where('company_id', $this->company->id)->exists());
    }

    /** Statut courant retiré puis suppression, pendant un démarrage : le passage validé protège l'événement. */
    public function test_suppression_de_l_evenement_pendant_un_demarrage_refusee(): void
    {
        $child = $this->inChild(function () {
            $admin = User::query()->findOrFail($this->admin->id);
            app(EventService::class)->unsetCurrent($admin);
            app(EventService::class)->delete(Event::query()->findOrFail($this->event->id), $admin);
        });

        DB::beginTransaction();
        $this->startAs();
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : event_has_passages', file_get_contents($this->outcome));
        $this->assertTrue(Event::query()->whereKey($this->event->id)->exists());
        $this->assertSame(1, Passage::query()->count());
    }

    /**
     * Horloge de l'enfant : 23:59:59 tant que le parent n'a pas franchi minuit, 00:00:01 ensuite.
     *
     * @return string fichier dont la présence fait passer minuit
     */
    private function midnightClock(): string
    {
        $midnight = (string) tempnam(sys_get_temp_dir(), 't30-midnight');
        unlink($midnight);
        Carbon::setTestNow(fn () => file_exists($midnight)
            ? Carbon::parse('2026-12-16 00:00:01', Event::TIMEZONE)
            : Carbon::parse(self::DAY.' 23:59:59', Event::TIMEZONE));

        return $midnight;
    }

    public function test_annuler_debloque_apres_minuit_409(): void
    {
        $passage = $this->startAs()['passage'];
        $midnight = $this->midnightClock();
        $child = $this->inChild(fn () => app(PassageService::class)->cancel(User::query()->findOrFail($this->owner->id), $passage->id));

        DB::beginTransaction();
        app(PassageService::class)->finish($this->owner, $passage->id);
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(Passage::EVALUATED, $passage->fresh()?->status);
        $this->assertSame(0, AuditLog::query()->where('action', AuditAction::PassageCancelled->value)->count());
    }

    public function test_terminer_debloque_apres_minuit_409(): void
    {
        $passage = $this->startAs()['passage'];
        $midnight = $this->midnightClock();
        $child = $this->inChild(fn () => app(PassageService::class)->finish(User::query()->findOrFail($this->owner->id), $passage->id));

        // Autre opération qui détient la ligne du passage (verrou exclusif) jusqu'après minuit.
        DB::beginTransaction();
        Passage::query()->whereKey($passage->id)->lockForUpdate()->firstOrFail();
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(Passage::TO_EVALUATE, $passage->fresh()?->status);
        $this->assertNull($passage->fresh()?->ended_at);
    }
}
