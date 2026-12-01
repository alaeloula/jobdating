<?php

namespace Tests\Feature\Events;

use App\Enums\Role;
use App\Models\Event;
use App\Models\EventProgramItem;
use App\Models\User;
use App\Services\Events\EventRuleException;
use App\Services\Events\EventService;
use App\Services\Events\ProgramService;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\TestCase;

/**
 * Programme : écritures simultanées sur MySQL à DEUX connexions réelles (plan T-15 v1.1, § 4 ; revue du
 * plan, constat 2). L'enfant attend le verrou de l'événement détenu par le parent, puis relit l'état validé.
 * Données fictives uniquement.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class ProgramConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private User $admin;

    private Event $event;

    private string $outcome;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
        $date = now(Event::TIMEZONE)->addMonth()->toDateString();
        $this->event = Event::query()->forceCreate(['name' => 'JobDating', 'school_year' => Event::schoolYearFor($date), 'date' => $date, 'location' => 'Campus Fictif']);
        $this->outcome = (string) tempnam(sys_get_temp_dir(), 't15-outcome');
    }

    protected function tearDown(): void
    {
        @unlink($this->outcome);
        parent::tearDown();
    }

    /**
     * Lance `$operation` dans l'enfant ; son issue (« ok », « 422 : message », « 409 : code ») est écrite
     * dans un fichier lu par le parent.
     *
     * @param  Closure(ProgramService, Event, User): void  $operation
     * @return array{pid: int, start: string, result: string, connection: string}
     */
    private function inChild(Closure $operation): array
    {
        $eventId = $this->event->id;
        $adminId = $this->admin->id;
        $outcome = $this->outcome;

        return $this->fork(function () use ($operation, $eventId, $adminId, $outcome): void {
            try {
                $operation(app(ProgramService::class), Event::query()->findOrFail($eventId), User::query()->findOrFail($adminId));
                file_put_contents($outcome, 'ok');
            } catch (ValidationException $e) {
                file_put_contents($outcome, '422 : '.collect($e->errors())->flatten()->first());
            } catch (EventRuleException $e) {
                file_put_contents($outcome, '409 : '.$e->errorCode);
            }
        });
    }

    private function item(string $start, string $end, string $label): EventProgramItem
    {
        $item = new EventProgramItem;
        $item->fill(['starts_at' => $start.':00', 'ends_at' => $end.':00', 'label' => $label]);
        $item->forceFill(['event_id' => $this->event->id])->save();

        return $item;
    }

    public function test_deux_ajouts_qui_se_chevauchent_un_seul_enregistre(): void
    {
        $child = $this->inChild(fn (ProgramService $s, Event $e, User $u) => $s->create($e, ['starts_at' => '09:30', 'ends_at' => '10:30', 'label' => 'Enfant'], $u));

        DB::beginTransaction();
        app(ProgramService::class)->create($this->event, ['starts_at' => '09:00', 'ends_at' => '10:00', 'label' => 'Parent'], $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('422 : Ce créneau chevauche « Parent » (09:00 – 10:00).', file_get_contents($this->outcome));
        $this->assertSame(['Parent'], EventProgramItem::query()->pluck('label')->all());
    }

    public function test_deux_modifications_partielles_resultat_valide(): void
    {
        $item = $this->item('09:00', '10:00', 'Accueil');
        $itemId = $item->id;
        // Chaque changement est valide contre 09:00–10:00, la paire obtenue (09:30–09:15) ne l'est pas.
        $child = $this->inChild(fn (ProgramService $s, Event $e, User $u) => $s->update($e, $itemId, ['ends_at' => '09:15'], $u));

        DB::beginTransaction();
        app(ProgramService::class)->update($this->event, $itemId, ['starts_at' => '09:30'], $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('422 : L’heure de fin doit être après l’heure de début.', file_get_contents($this->outcome));
        $item->refresh();
        $this->assertSame(['09:30', '10:00'], [$item->startsAt(), $item->endsAt()]);
    }

    public function test_ajout_pendant_un_archivage_refuse(): void
    {
        $child = $this->inChild(fn (ProgramService $s, Event $e, User $u) => $s->create($e, ['starts_at' => '09:00', 'ends_at' => '10:00', 'label' => 'Tardif'], $u));

        DB::beginTransaction();
        app(EventService::class)->archive($this->event, $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : event_archived', file_get_contents($this->outcome));
        $this->assertSame(0, EventProgramItem::query()->count());
    }

    public function test_suppression_pendant_un_archivage_refusee(): void
    {
        $itemId = $this->item('09:00', '10:00', 'Accueil')->id;
        $child = $this->inChild(fn (ProgramService $s, Event $e, User $u) => $s->delete($e, $itemId, $u));

        DB::beginTransaction();
        app(EventService::class)->archive($this->event, $this->admin);
        $this->release($child);
        DB::commit();
        $this->finish($child);

        $this->assertSame('409 : event_archived', file_get_contents($this->outcome));
        $this->assertSame(1, EventProgramItem::query()->count());
    }
}
