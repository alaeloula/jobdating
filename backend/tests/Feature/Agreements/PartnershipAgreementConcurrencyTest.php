<?php

namespace Tests\Feature\Agreements;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\PartnershipAgreement;
use App\Models\User;
use App\Services\Agreements\PartnershipAgreementService;
use App\Services\Events\EventParticipationService;
use App\Services\Events\EventRuleException;
use App\Services\Events\EventService;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/** Conventions : enregistrements SIMULTANÉS sur deux connexions MySQL réelles (T-66). Données fictives. */
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class PartnershipAgreementConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private StatsReference $ref;

    private User $cme;

    private User $direction;

    private string $outcome;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-16 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->ref = StatsReference::build();
        $this->cme = User::factory()->withRole(Role::Cme)->create();
        $this->direction = User::factory()->withRole(Role::Direction)->create();
        $this->outcome = (string) tempnam(sys_get_temp_dir(), 't66-outcome');
    }

    protected function tearDown(): void
    {
        @unlink($this->outcome);
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** L'enfant attend le parent, puis termine avec « ok » ou le code de refus. */
    private function race(Closure $parent, Closure $child): string
    {
        $outcome = $this->outcome;
        $process = $this->fork(function () use ($child, $outcome): void {
            try {
                $child();
                file_put_contents($outcome, 'ok');
            } catch (EventRuleException $e) {
                file_put_contents($outcome, $e->errorCode);
            } catch (ValidationException $e) {
                file_put_contents($outcome, implode(',', array_keys($e->errors())));
            }
        });
        DB::beginTransaction();
        $parent();
        $this->release($process);
        DB::commit();
        $this->finish($process);

        return (string) file_get_contents($outcome);
    }

    /** Le verrou de l'ÉVÉNEMENT est isolé : aucune autre convention n'existe, donc ni index unique ni verrou de ligne. */
    public function test_ajout_pendant_la_designation_d_un_autre_evenement(): void
    {
        $admin = User::factory()->withRole(Role::Administrateur)->create();
        $next = Event::query()->forceCreate(['name' => 'Fictif', 'school_year' => '2027/2028', 'date' => '2027-12-20', 'location' => 'Fictif']);
        $result = $this->race(
            fn () => app(EventService::class)->designate($next, $admin),
            fn () => $this->service()->create($this->ref->e1->id, $this->ref->x->id, '2026-12-15', null, $this->cme),
        );

        self::assertSame('event_not_current', $result);
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    public function test_ajout_pendant_le_retrait_de_l_entreprise(): void
    {
        $admin = User::factory()->withRole(Role::Administrateur)->create();
        $result = $this->race(
            fn () => app(EventParticipationService::class)->removeCompany($this->ref->e1, $this->ref->z, $admin),
            fn () => $this->service()->create($this->ref->e1->id, $this->ref->z->id, '2026-12-15', null, $this->cme),
        );

        self::assertSame('company_id', $result);
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    private function service(): PartnershipAgreementService
    {
        return app(PartnershipAgreementService::class);
    }

    public function test_deux_ajouts_simultanes_une_seule_convention(): void
    {
        $create = fn (string $remark, User $by) => $this->service()->create($this->ref->e1->id, $this->ref->x->id, '2026-12-15', $remark, $by);
        $result = $this->race(fn () => $create('Première', $this->cme), fn () => $create('Seconde', $this->direction));

        self::assertSame('agreement_exists', $result);
        self::assertSame('Première', PartnershipAgreement::query()->sole()->remark);
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::AgreementCreated)->count());
    }

    public function test_deux_corrections_simultanees_la_seconde_est_refusee(): void
    {
        $id = $this->service()->create($this->ref->e1->id, $this->ref->x->id, '2026-12-15', null, $this->cme)->id;
        $update = fn (string $remark, User $by) => $this->service()->update($id, 1, '2026-12-15', $remark, $by);
        $result = $this->race(fn () => $update('Première', $this->cme), fn () => $update('Seconde', $this->direction));

        self::assertSame('agreement_changed', $result);
        self::assertSame(['remark' => 'Première', 'revision' => 2], PartnershipAgreement::query()->sole()->only(['remark', 'revision']));
    }
}
