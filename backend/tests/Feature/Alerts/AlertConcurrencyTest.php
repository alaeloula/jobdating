<?php

namespace Tests\Feature\Alerts;

use App\Enums\Role;
use App\Models\AlertCheck;
use App\Models\Event;
use App\Models\FollowUpReminder;
use App\Models\NotificationMessage;
use App\Models\User;
use App\Services\Alerts\AlertChecker;
use App\Services\Events\EventService;
use App\Services\FollowUps\FollowUpReminderNotifier;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/**
 * Alertes et rappels (T-42) sur deux connexions MySQL RÉELLES : le parent garde sa transaction ouverte, l'enfant
 * attend son verrou puis continue après la validation. Données fictives.
 */
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class AlertConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private StatsReference $ref;

    private User $cme;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-15 14:02', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->ref = StatsReference::build();
        $this->cme = User::factory()->withRole(Role::Cme)->create();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        // Envois T-42 : la migration refuse sinon de revenir en arrière.
        DB::table('notification_messages')->delete();
        // Comptes entreprise sans e-mail : la migration T-04 refuse sinon de revenir en arrière.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        parent::tearDown();
    }

    /**
     * @param  Closure(): mixed  $first
     * @param  Closure(): string  $second
     */
    private function race(Closure $first, Closure $second): string
    {
        $outcome = (string) tempnam(sys_get_temp_dir(), 't42-outcome');
        $process = $this->fork(function () use ($second, $outcome): void {
            file_put_contents($outcome, $second());
        });
        DB::beginTransaction();
        $first();
        $this->release($process);
        DB::commit();
        $this->finish($process);
        $result = (string) file_get_contents($outcome);
        @unlink($outcome);

        return $result;
    }

    public function test_deux_commandes_simultanees_un_seul_message(): void
    {
        $run = fn () => app(AlertChecker::class)->runDue();
        $result = $this->race(fn () => self::assertSame('sent', $run()?->outcome), fn (): string => $run()->outcome ?? 'rien');

        self::assertSame('rien', $result);
        self::assertSame([1, 1], [AlertCheck::query()->count(), NotificationMessage::query()->count()]);
    }

    public function test_statut_courant_retire_pendant_la_verification_rien_n_est_envoye(): void
    {
        $result = $this->race(fn () => app(EventService::class)->unsetCurrent($this->cme), fn (): string => app(AlertChecker::class)->runDue()->outcome ?? 'rien');

        self::assertSame('rien', $result);
        self::assertSame(0, NotificationMessage::query()->count());
    }

    /** Date déplacée pendant la commande : le jalon de l'ancienne date n'est jamais envoyé. */
    public function test_changement_de_date_simultane_aucun_rappel_faux(): void
    {
        $event = $this->ref->event('2027-10-01');
        Carbon::setTestNow(Carbon::parse('2027-10-08 08:00', Event::TIMEZONE));
        FollowUpReminder::query()->forceCreate(['event_id' => $event->id, 'milestone' => 7, 'reached_on' => '2027-10-08', 'open_count' => 2, 'created_at' => now()]);
        $result = $this->race(
            fn () => app(EventService::class)->update($event, ['date' => '2027-11-01'], $this->cme),
            fn (): string => (string) json_encode(app(FollowUpReminderNotifier::class)->notify()),
        );

        self::assertSame(['sent' => 0, 'failed' => 0], json_decode($result, true));
        self::assertSame([0, 0], [NotificationMessage::query()->count(), FollowUpReminder::query()->count()]);
    }
}
