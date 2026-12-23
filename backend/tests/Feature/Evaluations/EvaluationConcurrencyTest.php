<?php

namespace Tests\Feature\Evaluations;

use App\Enums\AuditAction;
use App\Enums\EvaluationTagType;
use App\Enums\ReferentialType;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\EvaluationSave;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\Companies\CompanyService;
use App\Services\Evaluations\EvaluationService;
use App\Services\Evaluations\RecruiterExistsException;
use App\Services\Evaluations\RecruiterService;
use App\Services\Evaluations\SaveConflictException;
use App\Services\Events\EventRuleException;
use App\Services\Passages\PassageService;
use App\Services\Referentials\ReferentialService;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\TestCase;

/**
 * Grille d'évaluation : opérations simultanées sur MySQL à DEUX connexions réelles (plan T-31 v1.2, § 4).
 * L'enfant attend un verrou détenu par le parent (preuve InnoDB), puis relit l'état validé. Données fictives.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class EvaluationConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private const DAY = '2026-12-15';

    private Event $event;

    private Company $company;

    private User $owner;

    private User $admin;

    private Passage $passage;

    private EvaluationTag $tag;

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
        $learner = Learner::query()->forceCreate([
            'user_id' => $account->id, 'cnie' => 'ZZ000001', 'campus_id' => Campus::query()->create(['name' => 'Campus Fictif'])->id,
            'promotion_id' => Promotion::query()->create(['label' => 'Promotion Fictive'])->id, 'class_id' => $class->id,
        ]);
        EventLearner::query()->create(['event_id' => $this->event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
        $this->passage = new Passage;
        $this->passage->forceFill(['event_id' => $this->event->id, 'company_id' => $this->company->id, 'learner_id' => $learner->id, 'started_at' => now(), 'status' => Passage::TO_EVALUATE, 'created_by' => $this->owner->id])->save();
        $this->tag = EvaluationTag::query()->create(['label' => 'Étiquette fictive', 'type' => EvaluationTagType::Strength, 'position' => 1]);
        EvaluationTag::query()->create(['label' => 'Autre étiquette', 'type' => EvaluationTagType::Strength, 'position' => 2]);
        $this->outcome = (string) tempnam(sys_get_temp_dir(), 't31-outcome');
    }

    protected function tearDown(): void
    {
        @unlink($this->outcome);
        Carbon::setTestNow();
        parent::tearDown();
    }

    /**
     * Issue de l'enfant : « 200 », « 200 rejoué », « 404 », « 409 : code », « 422 : champ », « ok ».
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
                file_put_contents($outcome, is_array($result) && array_key_exists('replayed', $result) ? ($result['replayed'] ? '200 rejoué' : '200') : 'ok');
            } catch (HttpException $e) {
                file_put_contents($outcome, (string) $e->getStatusCode());
            } catch (RecruiterExistsException) {
                file_put_contents($outcome, '422 : recruiter_exists');
            } catch (SaveConflictException) {
                file_put_contents($outcome, '422 : save_id_conflict');
            } catch (ValidationException $e) {
                file_put_contents($outcome, '422 : '.implode(',', array_keys($e->errors())));
            } catch (EventRuleException $e) {
                file_put_contents($outcome, '409 : '.$e->errorCode);
            }
        });
    }

    /**
     * @param  array<string, mixed>  $changes
     * @return array{passage: Passage, evaluation: Evaluation|null, replayed: bool}
     */
    private function saveAs(array $changes, ?string $saveId = null): array
    {
        return app(EvaluationService::class)->save(User::query()->findOrFail($this->owner->id), $this->passage->id, $saveId ?? (string) Str::uuid(), $changes);
    }

    private function recruiter(string $name = 'Recruteur Fictif'): CompanyRecruiter
    {
        $r = new CompanyRecruiter;
        $r->forceFill(['company_id' => $this->company->id, 'name' => $name, 'email' => Str::slug($name).'@example.test', 'phone' => '0600000000'])->save();

        return $r;
    }

    public function test_deux_premieres_sauvegardes_simultanees_une_evaluation(): void
    {
        $child = $this->inChild(fn () => $this->saveAs(['comment' => 'Enfant']));

        DB::beginTransaction();
        $this->saveAs(['level_fit' => 3]);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200', file_get_contents($this->outcome));
        $evaluation = Evaluation::query()->sole();
        $this->assertSame([3, 'Enfant'], [$evaluation->level_fit, $evaluation->comment]);
    }

    public function test_meme_sauvegarde_envoyee_deux_fois_en_meme_temps(): void
    {
        $id = (string) Str::uuid();
        $child = $this->inChild(fn () => $this->saveAs(['comment' => 'Même'], $id));

        DB::beginTransaction();
        $this->saveAs(['comment' => 'Même'], $id);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200 rejoué', file_get_contents($this->outcome));
        $this->assertSame(1, EvaluationSave::query()->count());
    }

    public function test_sauvegarde_pendant_une_annulation_refusee(): void
    {
        $child = $this->inChild(fn () => $this->saveAs(['comment' => 'Tardif']));

        DB::beginTransaction();
        app(PassageService::class)->cancel($this->owner, $this->passage->id);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : passage_cancelled', file_get_contents($this->outcome));
        $this->assertSame(0, Evaluation::query()->count());
    }

    public function test_sauvegarde_pendant_terminer_acceptee_apres_la_fin(): void
    {
        $child = $this->inChild(fn () => $this->saveAs(['comment' => 'Tardif']));

        DB::beginTransaction();
        $finished = app(PassageService::class)->finish($this->owner, $this->passage->id);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        // T-32 : un passage « Évalué » reste modifiable le jour J ; la fin n'est pas déplacée.
        $this->assertSame('200', file_get_contents($this->outcome));
        $this->assertSame('Tardif', Evaluation::query()->sole()->comment);
        $passage = $this->passage->fresh();
        $this->assertSame(Passage::EVALUATED, $passage?->status);
        $this->assertSame($finished->ended_at?->toIso8601String(), $passage?->ended_at?->toIso8601String());
    }

    public function test_annulation_pendant_une_modification_attend_puis_annule(): void
    {
        $this->passage->forceFill(['status' => Passage::EVALUATED, 'ended_at' => now()])->save();
        $this->saveAs(['comment' => 'Avant']);
        $child = $this->inChild(fn () => app(PassageService::class)->cancel(User::query()->findOrFail($this->owner->id), $this->passage->id));

        DB::beginTransaction();
        $this->saveAs(['comment' => 'Modifié']);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        // Sauvegarde d'abord : les deux réussissent ; le passage annulé garde son évaluation et son journal.
        $this->assertSame('ok', file_get_contents($this->outcome));
        $this->assertSame(Passage::CANCELLED, $this->passage->fresh()?->status);
        $this->assertSame('Modifié', Evaluation::query()->sole()->comment);
        $this->assertSame(2, AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->count());
    }

    public function test_terminer_pendant_une_sauvegarde_attend_puis_termine(): void
    {
        $child = $this->inChild(fn () => app(PassageService::class)->finish(User::query()->findOrFail($this->owner->id), $this->passage->id));

        DB::beginTransaction();
        $this->saveAs(['comment' => 'Avant la fin']);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('ok', file_get_contents($this->outcome));
        $this->assertSame('Avant la fin', Evaluation::query()->sole()->comment);
        $this->assertSame(Passage::EVALUATED, $this->passage->fresh()?->status);
    }

    public function test_ajout_d_une_etiquette_pendant_le_changement_de_son_type(): void
    {
        $child = $this->inChild(fn () => $this->saveAs(['strength_ids' => [$this->tag->id]]));

        DB::beginTransaction();
        app(ReferentialService::class)->update(ReferentialType::Etiquettes, $this->tag->id, ['type' => EvaluationTagType::Improvement->value]);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('422 : strength_ids', file_get_contents($this->outcome));
        $this->assertSame(0, DB::table('evaluation_tags')->count());
    }

    public function test_changement_de_type_pendant_l_ajout_de_l_etiquette_refuse(): void
    {
        $tagId = $this->tag->id;
        $child = $this->inChild(fn () => app(ReferentialService::class)->update(ReferentialType::Etiquettes, $tagId, ['type' => EvaluationTagType::Improvement->value]));

        DB::beginTransaction();
        $this->saveAs(['strength_ids' => [$tagId]]);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('422 : type', file_get_contents($this->outcome));
        $this->assertSame(EvaluationTagType::Strength, $this->tag->fresh()?->type);
    }

    public function test_ajout_d_une_etiquette_pendant_un_reordonnancement(): void
    {
        $ids = EvaluationTag::query()->orderByDesc('id')->pluck('id')->map(fn ($id) => (int) $id)->all();
        $child = $this->inChild(fn () => $this->saveAs(['strength_ids' => [$this->tag->id]]));

        DB::beginTransaction();
        app(ReferentialService::class)->reorder(ReferentialType::Etiquettes, $ids, EvaluationTagType::Strength);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200', file_get_contents($this->outcome));
        $this->assertSame(1, DB::table('evaluation_tags')->count());
    }

    /** Heure de l'enfant : 23:59:59 tant que le parent n'a pas franchi minuit, 00:00:01 ensuite. */
    private function midnightClock(): string
    {
        $midnight = (string) tempnam(sys_get_temp_dir(), 't31-midnight');
        unlink($midnight);
        Carbon::setTestNow(fn () => file_exists($midnight)
            ? Carbon::parse('2026-12-16 00:00:01', Event::TIMEZONE)
            : Carbon::parse(self::DAY.' 23:59:59', Event::TIMEZONE));

        return $midnight;
    }

    public function test_minuit_pendant_l_attente_d_un_verrou_de_referentiel(): void
    {
        $midnight = $this->midnightClock();
        $child = $this->inChild(fn () => $this->saveAs(['strength_ids' => [$this->tag->id]]));

        DB::beginTransaction();
        EvaluationTag::query()->whereKey($this->tag->id)->lockForUpdate()->firstOrFail();
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(0, EvaluationSave::query()->count());
    }

    public function test_minuit_pendant_l_attente_de_la_fiche_entreprise(): void
    {
        $recruiter = $this->recruiter();
        $midnight = $this->midnightClock();
        $this->saveAs(['followup_requested' => true]);
        $child = $this->inChild(fn () => $this->saveAs(['recruiter_id' => $recruiter->id]));

        DB::beginTransaction();
        Company::query()->whereKey($this->company->id)->lockForUpdate()->firstOrFail();
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertNull($this->company->fresh()?->last_recruiter_id);
    }

    public function test_choix_d_un_recruteur_pendant_le_renommage_de_l_entreprise(): void
    {
        $recruiter = $this->recruiter();
        $this->saveAs(['followup_requested' => true]);
        $child = $this->inChild(fn () => $this->saveAs(['recruiter_id' => $recruiter->id]));

        DB::beginTransaction();
        app(CompanyService::class)->update($this->company, ['name' => 'Entreprise Renommée'], $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200', file_get_contents($this->outcome));
        $company = $this->company->fresh();
        $this->assertSame(['Entreprise Renommée', $recruiter->id], [$company?->name, $company?->last_recruiter_id]);
    }

    /** @return array<string, array{array<string, string>}> */
    public static function sameRecruiter(): array
    {
        return [
            'même e-mail' => [['name' => 'Recruteur Fictif', 'email' => 'recruteur@example.test', 'phone' => '0600000000']],
            'sans e-mail, informations identiques (T-67)' => [['name' => 'Recruteur Fictif', 'phone' => '0600000000']],
        ];
    }

    /** @param array<string, string> $data */
    #[DataProvider('sameRecruiter')]
    public function test_deux_ajouts_du_meme_recruteur_un_seul_enregistre(array $data): void
    {
        $child = $this->inChild(fn () => app(RecruiterService::class)->create(User::query()->findOrFail($this->owner->id), $data));

        DB::beginTransaction();
        app(RecruiterService::class)->create($this->owner, $data);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('422 : recruiter_exists', file_get_contents($this->outcome));
        $this->assertSame(1, CompanyRecruiter::query()->count());
    }

    // ---------------------------------------------------------------- Revue du code T-31

    /** Constat 1 : première sauvegarde bloquée sur le COMPTE (clé étrangère) jusqu'après minuit. */
    public function test_minuit_pendant_l_attente_du_compte_rien_ecrit(): void
    {
        $midnight = $this->midnightClock();
        $child = $this->inChild(fn () => $this->saveAs(['comment' => 'Après minuit']));

        DB::beginTransaction();
        User::query()->whereKey($this->owner->id)->lockForUpdate()->firstOrFail();
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(0, Evaluation::query()->count());
        $this->assertSame(0, EvaluationSave::query()->count());
    }

    /** Constat 1 : ajout d'un recruteur bloqué sur la fiche entreprise jusqu'après minuit. */
    public function test_minuit_pendant_l_attente_de_la_fiche_entreprise_pour_un_recruteur(): void
    {
        $midnight = $this->midnightClock();
        $data = ['name' => 'Recruteur Tardif', 'email' => 'tardif@example.test', 'phone' => '0600000000'];
        $child = $this->inChild(fn () => app(RecruiterService::class)->create(User::query()->findOrFail($this->owner->id), $data));

        DB::beginTransaction();
        Company::query()->whereKey($this->company->id)->lockForUpdate()->firstOrFail();
        $this->release($child);
        touch($midnight);
        DB::commit();
        $this->finish($child);
        @unlink($midnight);

        $this->assertSame('409 : passage_closed', file_get_contents($this->outcome));
        $this->assertSame(0, CompanyRecruiter::query()->count());
    }

    public function test_deux_passages_choisissent_des_recruteurs_differents(): void
    {
        $r1 = $this->recruiter('Recruteur Un');
        $r2 = $this->recruiter('Recruteur Deux');
        $other = new Passage;
        $other->forceFill(['event_id' => $this->event->id, 'company_id' => $this->company->id, 'learner_id' => $this->passage->learner_id, 'started_at' => now(), 'status' => Passage::TO_EVALUATE, 'created_by' => $this->owner->id])->save();
        $this->saveAs(['followup_requested' => true]);
        app(EvaluationService::class)->save($this->owner, $other->id, (string) Str::uuid(), ['followup_requested' => true]);
        $otherId = $other->id;
        $child = $this->inChild(fn () => app(EvaluationService::class)->save(User::query()->findOrFail($this->owner->id), $otherId, (string) Str::uuid(), ['recruiter_id' => $r2->id]));

        DB::beginTransaction();
        $this->saveAs(['recruiter_id' => $r1->id]);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('200', file_get_contents($this->outcome));
        $this->assertSame($r2->id, $this->company->fresh()?->last_recruiter_id);
    }
}
