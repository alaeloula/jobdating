<?php

namespace Tests\Feature\Notifications;

use App\Enums\NotificationTarget;
use App\Enums\NotificationType;
use App\Enums\Role;
use App\Models\Event;
use App\Models\NotificationMessage;
use App\Models\NotificationRecipient;
use App\Models\User;
use App\Services\Events\EventRuleException;
use App\Services\Events\EventService;
use App\Services\Notifications\NotificationInbox;
use App\Services\Notifications\NotificationSender;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/**
 * Notifications (T-41) sur deux connexions MySQL RÉELLES. Le parent garde sa transaction ouverte ; l'enfant doit
 * attendre son verrou (preuve InnoDB), puis continuer après la validation. Données fictives.
 */
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class NotificationConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private const ATTEMPT = '0b8f6c1e-1111-4222-8333-444455556666';

    private User $cme;

    private User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->cme = User::factory()->withRole(Role::Cme)->create();
        $this->direction = User::factory()->withRole(Role::Direction)->create();
    }

    protected function tearDown(): void
    {
        // Comptes entreprise sans e-mail : la migration T-04 refuse sinon de revenir en arrière.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        parent::tearDown();
    }

    /** @return array{NotificationMessage, bool} */
    private function send(string $attempt, string $title = 'Fictif', NotificationTarget $target = NotificationTarget::Role, ?int $eventId = null, ?User $sender = null): array
    {
        return app(NotificationSender::class)->send($sender ?? $this->cme, $attempt, NotificationType::Rappel, $title, 'Fictif', $target, $target === NotificationTarget::Role ? Role::Direction : null, $eventId);
    }

    /**
     * `$first` s'exécute dans une transaction ouverte ; `$second`, dans un autre processus, doit l'attendre.
     *
     * @param  Closure(): mixed  $first
     * @param  Closure(): string  $second
     */
    private function race(Closure $first, Closure $second): string
    {
        $outcome = (string) tempnam(sys_get_temp_dir(), 't41-outcome');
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

    public function test_double_envoi_simultane_un_seul_message(): void
    {
        $result = $this->race(
            fn () => self::assertTrue($this->send(self::ATTEMPT)[1]),
            fn (): string => $this->send(self::ATTEMPT)[1] ? 'créé' : 'existant',
        );

        self::assertSame('existant', $result);
        self::assertSame(1, NotificationMessage::query()->count());
        self::assertSame(1, NotificationRecipient::query()->count());
    }

    /** L'écran croit un refus : il ne doit jamais arriver quand la première demande a bien envoyé le message. */
    public function test_double_envoi_puis_evenement_retire_la_seconde_demande_reconnait_le_message(): void
    {
        $event = StatsReference::build()->e1;
        $send = fn (): bool => $this->send(self::ATTEMPT, target: NotificationTarget::EventLearners, eventId: $event->id)[1];
        $result = $this->race(function () use ($send): void {
            $send();
            app(EventService::class)->unsetCurrent($this->cme);
        }, fn (): string => $send() ? 'créé' : 'existant');

        self::assertSame('existant', $result);
        self::assertSame(1, NotificationMessage::query()->count());
    }

    /** Contre-revue T-41, N3 : sans attente, le second message serait visible avant le premier, avec un numéro plus grand. */
    public function test_deux_envois_simultanes_visibles_dans_l_ordre_de_leurs_numeros(): void
    {
        $inbox = app(NotificationInbox::class);
        $other = User::factory()->withRole(Role::Cme)->create(); // le verrou vaut pour TOUS les expéditeurs
        $this->race(fn () => $this->send((string) Str::uuid(), 'Premier'), function () use ($inbox, $other): string {
            $this->send((string) Str::uuid(), 'Second', sender: $other);

            return (string) $inbox->unread($this->direction);
        });

        $shown = $inbox->received($this->direction, null)['data'];
        self::assertSame(['Second', 'Premier'], array_column($shown, 'title'));
        $inbox->markAllRead($this->direction, $shown[1]['id']);
        self::assertSame(1, $inbox->unread($this->direction));
    }

    /** Contre-revue T-41, N1 : le statut courant est retiré pendant l'envoi. */
    public function test_evenement_retire_pendant_l_envoi_rien_n_est_envoye(): void
    {
        $event = StatsReference::build()->e1;
        $result = $this->race(fn () => app(EventService::class)->unsetCurrent($this->cme), function () use ($event): string {
            try {
                $this->send(self::ATTEMPT, target: NotificationTarget::EventLearners, eventId: $event->id);

                return 'envoyé';
            } catch (EventRuleException $e) {
                return $e->errorCode;
            }
        });

        self::assertSame('event_not_current', $result);
        self::assertSame(0, NotificationMessage::query()->count());
    }

    public function test_evenement_retire_apres_le_debut_de_l_envoi_attend_la_fin(): void
    {
        $event = StatsReference::build()->e1;
        $this->race(
            fn () => $this->send(self::ATTEMPT, target: NotificationTarget::EventLearners, eventId: $event->id),
            function (): string {
                app(EventService::class)->unsetCurrent($this->cme);

                return '';
            },
        );

        self::assertFalse(Event::query()->current()->exists());
        self::assertSame(3, NotificationRecipient::query()->count());
    }
}
