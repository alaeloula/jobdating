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
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/** Conventions : enregistrements SIMULTANÉS sur deux connexions MySQL réelles (T-66, T-69). Données fictives. */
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
            } catch (ModelNotFoundException) {
                file_put_contents($outcome, 'introuvable');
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
    public function test_case_cochee_pendant_la_designation_d_un_autre_evenement(): void
    {
        $admin = User::factory()->withRole(Role::Administrateur)->create();
        $next = Event::query()->forceCreate(['name' => 'Fictif', 'school_year' => '2027/2028', 'date' => '2027-12-20', 'location' => 'Fictif']);
        $result = $this->race(
            fn () => app(EventService::class)->designate($next, $admin),
            fn () => $this->service()->sign($this->ref->e1->id, $this->ref->x->id, $this->cme),
        );

        self::assertSame('event_not_current', $result);
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    public function test_case_cochee_pendant_le_retrait_de_l_entreprise(): void
    {
        $admin = User::factory()->withRole(Role::Administrateur)->create();
        $result = $this->race(
            fn () => app(EventParticipationService::class)->removeCompany($this->ref->e1, $this->ref->z, $admin),
            fn () => $this->service()->sign($this->ref->e1->id, $this->ref->z->id, $this->cme),
        );

        self::assertSame('company_id', $result);
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    private function service(): PartnershipAgreementService
    {
        return app(PartnershipAgreementService::class);
    }

    public function test_deux_personnes_cochent_en_meme_temps_une_seule_convention(): void
    {
        $sign = fn (User $by) => $this->service()->sign($this->ref->e1->id, $this->ref->x->id, $by);
        $result = $this->race(fn () => $sign($this->cme), fn () => $sign($this->direction));

        self::assertSame('ok', $result); // la seconde reçoit la convention de la première, sans refus
        self::assertSame($this->cme->id, PartnershipAgreement::query()->sole()->created_by);
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::AgreementCreated)->count());
    }

    /** Revue T-69, constat 3 : signée puis retirée ENTRE les deux lectures de la liste, sur une autre connexion. */
    public function test_liste_lue_en_une_seule_fois(): void
    {
        config(['database.connections.autre' => config('database.connections.'.DB::getDefaultConnection())]);
        $other = DB::connection('autre');
        $done = false;
        DB::listen(function (QueryExecuted $query) use ($other, &$done): void {
            if ($done || $query->connectionName === 'autre' || ! str_contains($query->sql, 'from `partnership_agreements`')) {
                return;
            }
            $done = true;
            $row = ['event_id' => $this->ref->e1->id, 'company_id' => $this->ref->z->id];
            $other->table('partnership_agreements')->insert($row + ['signed_on' => '2026-12-16', 'created_by_label' => 'Fictif', 'created_at' => now(), 'updated_at' => now()]);
            $other->table('event_companies')->where($row)->delete();
        });

        $during = $this->service()->overview();
        self::assertTrue($done);
        self::assertContains($this->ref->z->id, array_column($during['companies'], 'id'));
        self::assertSame([], $during['data']);

        $after = $this->service()->overview();
        self::assertNotContains($this->ref->z->id, array_column($after['companies'], 'id'));
        self::assertSame([$this->ref->z->id], array_column(array_column($after['data'], 'company'), 'id'));
        $other->disconnect();
    }

    public function test_decocher_attend_puis_ne_touche_pas_la_convention_recochee(): void
    {
        $id = $this->service()->sign($this->ref->e1->id, $this->ref->x->id, $this->cme)->id;
        $result = $this->race(function () use ($id): void {
            $this->service()->unsign($id, $this->direction);
            $this->service()->sign($this->ref->e1->id, $this->ref->x->id, $this->direction);
        }, fn () => $this->service()->unsign($id, $this->cme));

        self::assertSame('introuvable', $result);
        self::assertSame($this->direction->id, PartnershipAgreement::query()->sole()->created_by);
    }
}
