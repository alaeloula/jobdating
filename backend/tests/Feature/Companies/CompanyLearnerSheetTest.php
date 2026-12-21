<?php

namespace Tests\Feature\Companies;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\CvDocument;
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
use App\Services\Cv\CvStorage;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Support\FakePdf;
use Tests\TestCase;

/**
 * Fiche apprenant et CV côté entreprise (ENT-03, RG-CV-01 à 04, PC-15 ; plan T-24 v1.1, § 4).
 * Données et PDF fictifs uniquement.
 */
class CompanyLearnerSheetTest extends TestCase
{
    use RefreshDatabase;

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
        config(['cv.transaction_base' => DB::transactionLevel()]);

        $this->class = SchoolClass::query()->create(['name' => 'CLASSE-A', 'filiere_id' => Filiere::query()->create(['code' => 'JAV', 'label' => 'JAVA'])->id]);
        $this->campus = Campus::query()->create(['name' => 'Campus Fictif']);
        $this->promotion = Promotion::query()->create(['label' => 'Promotion Fictive']);
        $this->event = $this->event('2026-12-15', current: true);
        $this->company = $this->company('Entreprise Fictive');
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

    /** @param array<string, mixed> $user @param array<string, mixed> $learner */
    private function learner(array $user = [], array $learner = [], ?Event $event = null, bool $enrolled = true): Learner
    {
        $n = ++$this->sequence;
        $account = User::factory()->withRole(Role::Apprenant)->create($user + [
            'first_name' => "Prénom{$n}", 'last_name' => "Nom{$n}", 'email' => "apprenant{$n}@example.test",
        ]);
        $model = Learner::query()->forceCreate($learner + [
            'user_id' => $account->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => $this->campus->id, 'promotion_id' => $this->promotion->id, 'class_id' => $this->class->id,
        ]);
        if ($enrolled) {
            EventLearner::query()->create(['event_id' => ($event ?? $this->event)->id, 'learner_id' => $model->id, 'enrolled_at' => now()]);
        }

        return $model;
    }

    private function withCv(Learner $learner, string $text = 'CV fictif'): CvDocument
    {
        $path = app(CvStorage::class)->store(FakePdf::classic($text));
        app(CvStorage::class)->release($path);

        return CvDocument::query()->forceCreate([
            'learner_id' => $learner->id, 'source' => CvDocument::SOURCE_CME, 'added_at' => now(), 'version' => (string) Str::uuid(),
            'path' => $path, 'sha256' => str_repeat('b', 64), 'size' => 100, 'mime' => 'application/pdf',
        ]);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    private function sheet(Learner $learner, ?Company $company = null): TestResponse
    {
        return $this->as(($company ?? $this->company)->user)->getJson("/api/v1/me/event-learners/{$learner->id}");
    }

    private function linkResponse(Learner $learner, ?Company $company = null): TestResponse
    {
        return $this->as(($company ?? $this->company)->user)->postJson("/api/v1/me/event-learners/{$learner->id}/cv/link");
    }

    private function link(Learner $learner): string
    {
        return (string) $this->linkResponse($learner)->assertOk()->json('url');
    }

    private function fetch(string $url, ?User $viewer = null): TestResponse
    {
        return $this->as($viewer ?? $this->company->user)->get($url, ['Accept' => 'application/json']);
    }

    private function views(): int
    {
        return AuditLog::query()->whereIn('action', [AuditAction::CvViewed->value, AuditAction::CvDownloaded->value])->count();
    }

    // ------------------------------------------------------------------ Fiche

    public function test_droits_des_roles(): void
    {
        $learner = $this->learner();
        foreach ([Role::Administrateur, Role::Cme, Role::Direction, Role::Apprenant] as $role) {
            $this->as(User::factory()->withRole($role)->create())->getJson("/api/v1/me/event-learners/{$learner->id}")->assertForbidden();
        }
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/me/event-learners/{$learner->id}")->assertUnauthorized();
        $this->as(User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => 'sans-fiche']))
            ->getJson("/api/v1/me/event-learners/{$learner->id}")->assertForbidden();
    }

    public function test_fiche_contenu_et_liste_blanche(): void
    {
        $learner = $this->learner(['first_name' => 'Élodie', 'last_name' => 'Martin', 'phone' => self::PHONE_SENTINEL], ['cnie' => self::CNIE_SENTINEL]);
        $python = Competence::query()->create(['label' => 'Python']);
        $docker = Competence::query()->create(['label' => 'Docker']);
        $closed = Competence::query()->create(['label' => 'Cobol', 'active' => false]);
        $learner->competences()->attach([$python->id, $docker->id, $closed->id]);
        $cv = $this->withCv($learner);

        $response = $this->sheet($learner)->assertOk();
        $this->assertSame(['id', 'first_name', 'last_name', 'email', 'filiere', 'campus', 'school_class', 'promotion', 'meetings', 'competences', 'cv', 'last_meeting', 'can_start'], array_keys($response->json('data')));
        $this->assertSame([['id' => $docker->id, 'label' => 'Docker'], ['id' => $python->id, 'label' => 'Python']], $response->json('data.competences'));
        $this->assertSame(['version', 'added_at', 'source'], array_keys($response->json('data.cv')));
        $this->assertSame($cv->version, $response->json('data.cv.version'));
        $body = (string) $response->getContent();
        foreach ([self::CNIE_SENTINEL, self::PHONE_SENTINEL, $cv->path, $cv->sha256, 'Cobol', 'cnie', 'phone', 'status', 'path', 'sha256', 'added_by'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $body, "« {$forbidden} » ne doit pas figurer dans la fiche.");
        }
    }

    public function test_fiche_sans_cv(): void
    {
        $this->sheet($this->learner())->assertOk()->assertJsonPath('data.cv', null)->assertJsonPath('data.competences', []);
    }

    public function test_hors_perimetre_et_inexistant_meme_404(): void
    {
        $responses = [];
        $responses['inexistant'] = $this->as($this->company->user)->getJson('/api/v1/me/event-learners/999999');
        $responses['non inscrit'] = $this->sheet($this->learner(enrolled: false));
        $removed = $this->learner();
        EventLearner::query()->where('learner_id', $removed->id)->update(['removed_at' => now()]);
        $responses['retiré'] = $this->sheet($removed);
        $responses['désactivé'] = $this->sheet($this->learner(['deactivated_at' => now()]));
        $deleted = $this->learner();
        $deleted->user->delete();
        $responses['supprimé'] = $this->sheet($deleted);
        $responses['autre événement'] = $this->sheet($this->learner(event: $this->event('2027-12-15')));
        $inScope = $this->learner();
        $responses['entreprise non participante'] = $this->sheet($inScope, $this->company());

        $reference = $responses['inexistant']->assertNotFound()->getContent();
        foreach ($responses as $case => $response) {
            $response->assertNotFound();
            $this->assertSame($reference, $response->getContent(), "Réponse différente pour « {$case} ».");
        }

        $this->event->forceFill(['is_current' => false])->save();
        $this->sheet($inScope)->assertNotFound();
    }

    /** @return array<string, array{0: string}> */
    public static function eventDates(): array
    {
        return ['à venir' => ['2026-12-15'], 'jour J' => ['2026-11-30'], 'terminé mais courant' => ['2026-11-20']];
    }

    #[DataProvider('eventDates')]
    public function test_fiche_ouverte_avant_pendant_et_apres_le_jour_j(string $date): void
    {
        $this->event->forceFill(['date' => $date])->save();
        $this->sheet($this->learner())->assertOk();
    }

    // ------------------------------------------------------------------ Lien

    public function test_lien_matrice_404_et_no_cv(): void
    {
        $withCv = $this->learner();
        $this->withCv($withCv);
        $url = $this->link($withCv);
        $this->assertStringStartsWith('/api/v1/cv-files/', $url);

        $this->linkResponse($this->learner())->assertNotFound()->assertJsonPath('code', 'no_cv');

        $outWithCv = $this->learner(enrolled: false);
        $this->withCv($outWithCv);
        $outWithout = $this->learner(enrolled: false);
        $missing = $this->as($this->company->user)->postJson('/api/v1/me/event-learners/999999/cv/link')->assertNotFound()->getContent();
        $this->assertSame($missing, $this->linkResponse($outWithCv)->assertNotFound()->getContent());
        $this->assertSame($missing, $this->linkResponse($outWithout)->assertNotFound()->getContent());

        $this->assertSame(0, $this->views(), 'Aucune ligne de journal à l’émission du lien.');
    }

    public function test_routes_du_personnel_fermees_a_l_entreprise(): void
    {
        $learner = $this->learner();
        $this->withCv($learner);
        $this->as($this->company->user)->postJson("/api/v1/learners/{$learner->id}/cv/link")->assertForbidden();
        $this->as($this->company->user)->getJson("/api/v1/learners/{$learner->id}")->assertForbidden();
    }

    // ------------------------------------------------------------------ Fichier et journal

    public function test_apercu_et_telechargement_journalises_avec_l_entreprise(): void
    {
        $learner = $this->learner();
        $cv = $this->withCv($learner, 'CV de test');
        $url = $this->link($learner);

        $this->fetch($url)->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->fetch($url.'&download=1')->assertOk();

        $viewed = AuditLog::query()->where('action', AuditAction::CvViewed->value)->sole();
        $downloaded = AuditLog::query()->where('action', AuditAction::CvDownloaded->value)->sole();
        foreach ([$viewed, $downloaded] as $log) {
            $this->assertSame($this->company->user->id, $log->user_id);
            $this->assertSame($learner->id, $log->subject_id);
            $this->assertSame($cv->version, $log->new_values['version']);
            $this->assertSame($this->company->id, $log->new_values['entreprise_id']);
            $this->assertSame('Entreprise Fictive', $log->new_values['entreprise']);
            $this->assertNotNull($log->created_at);
        }
    }

    /** @return array<string, array{0: string}> */
    public static function scopeLosses(): array
    {
        return [
            'apprenant désactivé' => ['learner_deactivated'],
            'apprenant supprimé' => ['learner_deleted'],
            'apprenant retiré' => ['learner_removed'],
            'entreprise retirée' => ['company_removed'],
            'autre événement courant' => ['current_changed'],
            'permission cv.view retirée' => ['permission'],
        ];
    }

    #[DataProvider('scopeLosses')]
    public function test_perimetre_perdu_apres_le_lien_refus_sans_journal(string $loss): void
    {
        $learner = $this->learner();
        $this->withCv($learner);
        $url = $this->link($learner);

        match ($loss) {
            'learner_deactivated' => $learner->user->forceFill(['deactivated_at' => now()])->save(),
            'learner_deleted' => $learner->user->delete(),
            'learner_removed' => EventLearner::query()->where('learner_id', $learner->id)->update(['removed_at' => now()]),
            'company_removed' => EventCompany::query()->where('company_id', $this->company->id)->delete(),
            'current_changed' => (function (): void {
                $this->event->forceFill(['is_current' => false])->save();
                $this->event('2027-12-15', current: true);
            })(),
            'permission' => (function (): void {
                SpatieRole::findByName(Role::Entreprise->value, 'web')->revokePermissionTo(Permission::CvView->value);
                app(PermissionRegistrar::class)->forgetCachedPermissions();
            })(),
        };

        $this->fetch($url, $this->company->user->fresh())->assertNotFound();
        $this->assertSame(0, $this->views());
    }

    public function test_compte_entreprise_desactive_ou_autre_compte(): void
    {
        $learner = $this->learner();
        $this->withCv($learner);
        $url = $this->link($learner);

        $other = $this->company();
        $this->join($this->event, $other);
        $this->fetch($url, $other->user)->assertForbidden();

        $this->company->user->forceFill(['deactivated_at' => now()])->save();
        $this->fetch($url)->assertUnauthorized();
        $this->assertSame(0, $this->views());
    }

    public function test_version_remplacee_fichier_illisible_et_panne_du_journal(): void
    {
        $learner = $this->learner();
        $cv = $this->withCv($learner);
        $url = $this->link($learner);

        // Fichier illisible : 503, aucune ligne.
        Storage::disk(CvStorage::DISK)->delete($cv->path);
        $this->fetch($url)->assertStatus(503)->assertJsonPath('code', 'cv_unavailable');
        $this->assertSame(0, $this->views());

        // Version remplacée : cv_outdated.
        $cv->forceFill(['version' => (string) Str::uuid()])->save();
        $this->fetch($url)->assertNotFound()->assertJsonPath('code', 'cv_outdated');

        // Panne du journal : aucun envoi.
        $fresh = $this->withCv($this->learner(), 'Autre CV');
        $freshUrl = $this->link(Learner::query()->findOrFail($fresh->learner_id));
        AuditLog::creating(function (AuditLog $log): void {
            if ($log->action === AuditAction::CvViewed) {
                throw new RuntimeException('journal indisponible');
            }
        });
        $response = $this->fetch($freshUrl)->assertStatus(500);
        $this->assertStringNotContainsString('%PDF', (string) $response->getContent());
    }

    public function test_personnel_inchange_sans_entreprise_dans_le_journal(): void
    {
        $learner = $this->learner();
        $this->withCv($learner);
        $cme = User::factory()->withRole(Role::Cme)->create();
        $url = (string) $this->as($cme)->postJson("/api/v1/learners/{$learner->id}/cv/link")->assertOk()->json('url');

        $this->fetch($url, $cme)->assertOk();
        $log = AuditLog::query()->where('action', AuditAction::CvViewed->value)->sole();
        $this->assertArrayNotHasKey('entreprise', $log->new_values ?? []);
    }
}
