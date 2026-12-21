<?php

namespace Tests\Feature\FollowUps;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\FollowUpReminder;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Models\PassageFollowUpChange;
use App\Models\PassageFollowUpComment;
use App\Models\User;
use App\Services\Events\EventService;
use App\Services\FollowUps\FollowUpCommentService;
use App\Services\FollowUps\FollowUpReminderService;
use App\Services\FollowUps\FollowUpStatusService;
use Carbon\CarbonImmutable;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/**
 * Suivi des passages : opérations SIMULTANÉES sur MySQL à deux connexions réelles (T-44 ; plan v1.2, décision 12,
 * § 2.7). L'enfant attend un verrou détenu par le parent (preuve InnoDB, `data_lock_waits`), puis relit l'état
 * validé : l'écriture périmée est refusée (409) ou porte sur un commentaire supprimé (404). Données fictives.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class FollowUpConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private StatsReference $ref;

    private User $cme;

    private User $admin;

    private string $outcome;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-16 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->ref = StatsReference::build();
        $this->cme = User::factory()->withRole(Role::Cme)->create();
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
        $this->outcome = (string) tempnam(sys_get_temp_dir(), 't44-outcome');
    }

    protected function tearDown(): void
    {
        @unlink($this->outcome);
        // L'annulation des migrations refuse les comptes sans e-mail (entreprises) : e-mails fictifs avant.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Issue de l'enfant : « ok », ou le statut HTTP de l'exception. */
    private function inChild(Closure $operation): array
    {
        $outcome = $this->outcome;

        return $this->fork(function () use ($operation, $outcome): void {
            try {
                $operation();
                file_put_contents($outcome, 'ok');
            } catch (HttpException $e) {
                file_put_contents($outcome, (string) $e->getStatusCode());
            }
        });
    }

    private function statusService(): FollowUpStatusService
    {
        return app(FollowUpStatusService::class);
    }

    private function user(User $user): User
    {
        return User::query()->findOrFail($user->id);
    }

    public function test_deux_creations_simultanees_depuis_l_absence_de_suivi(): void
    {
        $p = $this->ref->p['p1']->id;
        $stage = $this->ref->stage->id;
        $child = $this->inChild(fn () => $this->statusService()->change($p, PassageFollowUp::ABANDONED, null, 0, PassageFollowUp::IN_PROGRESS, $this->user($this->cme)));

        DB::beginTransaction();
        $this->statusService()->change($p, PassageFollowUp::SUCCESSFUL, $stage, 0, PassageFollowUp::IN_PROGRESS, $this->user($this->admin));
        $this->release($child);
        DB::commit();
        $this->finish($child);

        self::assertSame('409', file_get_contents($this->outcome));
        self::assertSame(['status' => 'concluant', 'opportunity_type_id' => $stage, 'revision' => 1], PassageFollowUp::query()->find($p)->only(['status', 'opportunity_type_id', 'revision']));
        self::assertSame(1, PassageFollowUpChange::query()->count());
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::FollowUpStatusChanged)->count());
    }

    public function test_changement_du_type_seul_ecrasement_refuse(): void
    {
        $p = $this->ref->p['p3']->id;
        $this->statusService()->change($p, PassageFollowUp::SUCCESSFUL, $this->ref->stage->id, 0, PassageFollowUp::IN_PROGRESS, $this->admin);
        // Les deux ont lu « Concluant / Stage », révision 1.
        $child = $this->inChild(fn () => $this->statusService()->change($p, PassageFollowUp::SUCCESSFUL, $this->ref->stage->id, 1, PassageFollowUp::SUCCESSFUL, $this->user($this->cme)));

        DB::beginTransaction();
        $this->statusService()->change($p, PassageFollowUp::SUCCESSFUL, $this->ref->emploi->id, 1, PassageFollowUp::SUCCESSFUL, $this->user($this->admin));
        $this->release($child);
        DB::commit();
        $this->finish($child);

        self::assertSame('409', file_get_contents($this->outcome));
        self::assertSame(['opportunity_type_id' => $this->ref->emploi->id, 'revision' => 2], PassageFollowUp::query()->find($p)->only(['opportunity_type_id', 'revision']));
    }

    public function test_annulation_pendant_une_ecriture_sans_suivi_refusee(): void
    {
        $p = $this->ref->p['p2']->id;
        // L'écran a lu « En cours », révision 0 ; l'entreprise annule pendant ce temps (verrou du passage).
        $child = $this->inChild(fn () => $this->statusService()->change($p, PassageFollowUp::SUCCESSFUL, $this->ref->stage->id, 0, PassageFollowUp::IN_PROGRESS, $this->user($this->cme)));

        DB::beginTransaction();
        $passage = Passage::query()->lockForUpdate()->findOrFail($p);
        $passage->forceFill(['status' => Passage::CANCELLED, 'cancelled_at' => now(), 'cancelled_by' => $this->ref->x->user_id])->save();
        $this->release($child);
        DB::commit();
        $this->finish($child);

        self::assertSame('409', file_get_contents($this->outcome));
        self::assertNull(PassageFollowUp::query()->find($p));
        self::assertSame(0, PassageFollowUpChange::query()->count());
        self::assertSame(0, AuditLog::query()->where('action', AuditAction::FollowUpStatusChanged)->count());
    }

    public function test_correction_pendant_une_suppression_puis_l_inverse(): void
    {
        $p = $this->ref->p['p3']->id;
        $service = app(FollowUpCommentService::class);

        // 1. Suppression d'abord (parent), correction ensuite (enfant) : 404, sans audit de correction.
        $first = $service->add($p, 'Premier fictif', $this->cme);
        $child = $this->inChild(fn () => app(FollowUpCommentService::class)->update($p, $first->id, 'Corrigé trop tard', $this->user($this->cme)));
        DB::beginTransaction();
        $service->delete($p, $first->id, $this->user($this->admin));
        $this->release($child);
        DB::commit();
        $this->finish($child);
        self::assertSame('404', file_get_contents($this->outcome));
        self::assertSame(0, AuditLog::query()->where('action', AuditAction::FollowUpCommentUpdated)->count());

        // 2. Correction d'abord (parent), suppression ensuite (enfant) : la version courante est supprimée.
        $second = $service->add($p, 'Second fictif', $this->cme);
        $child = $this->inChild(fn () => app(FollowUpCommentService::class)->delete($p, $second->id, $this->user($this->admin)));
        DB::beginTransaction();
        $service->update($p, $second->id, 'Second corrigé', $this->user($this->cme));
        $this->release($child);
        DB::commit();
        $this->finish($child);
        self::assertSame('ok', file_get_contents($this->outcome));
        self::assertSame(0, PassageFollowUpComment::query()->count());
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::FollowUpCommentUpdated)->count());
        self::assertSame(2, AuditLog::query()->where('action', AuditAction::FollowUpCommentDeleted)->count());
    }

    /** Jalons mémorisés d'un événement : [jalon, date théorique]. @return list<array{int, string}> */
    private function remindersOf(int $eventId): array
    {
        return FollowUpReminder::query()->where('event_id', $eventId)->orderBy('milestone')->get()
            ->map(fn (FollowUpReminder $r) => [$r->milestone, $r->reached_on->toDateString()])->all();
    }

    public function test_rappels_pendant_un_report_la_commande_attend_et_relit_la_date(): void
    {
        // Événement fictif sans passage ; le 8 octobre, J+7 de l'ANCIENNE date est atteint.
        $event = $this->ref->event('2027-10-01');
        $now = CarbonImmutable::parse('2027-10-08 08:00:00', Event::TIMEZONE);
        // La veille, les jalons des AUTRES événements sont mémorisés : l'opération concurrente ne travaille plus que
        // sur cet événement (sinon elle attendrait ailleurs et lirait la date APRÈS le report, verrou ou non).
        app(FollowUpReminderService::class)->record($now->subDay());
        self::assertSame([], $this->remindersOf($event->id));
        $child = $this->inChild(fn () => app(FollowUpReminderService::class)->record($now));

        DB::beginTransaction();
        app(EventService::class)->update($event, ['date' => '2027-11-01'], $this->user($this->admin));
        $this->release($child);
        DB::commit();
        $this->finish($child);

        // La commande a attendu le verrou de l'événement, relu la date reportée : aucun jalon de l'ancienne date.
        self::assertSame('ok', file_get_contents($this->outcome));
        self::assertSame('2027-11-01', Event::query()->findOrFail($event->id)->date->toDateString());
        self::assertSame([], $this->remindersOf($event->id));
    }

    public function test_report_pendant_les_rappels_le_jalon_de_l_ancienne_date_est_retire(): void
    {
        $event = $this->ref->event('2027-10-01');
        $now = CarbonImmutable::parse('2027-10-08 08:00:00', Event::TIMEZONE);
        // La veille, les jalons des AUTRES événements sont mémorisés : l'opération concurrente ne travaille plus que
        // sur cet événement (sinon elle attendrait ailleurs et lirait la date APRÈS le report, verrou ou non).
        app(FollowUpReminderService::class)->record($now->subDay());
        self::assertSame([], $this->remindersOf($event->id));
        $child = $this->inChild(fn () => app(EventService::class)->update(Event::query()->findOrFail($event->id), ['date' => '2027-11-01'], $this->user($this->admin)));

        DB::beginTransaction();
        app(FollowUpReminderService::class)->record($now);
        self::assertSame([[7, '2027-10-08']], $this->remindersOf($event->id));
        $this->release($child);
        DB::commit();
        $this->finish($child);

        // Le report a attendu la commande, puis retiré le jalon calculé sur l'ancienne date.
        self::assertSame('ok', file_get_contents($this->outcome));
        self::assertSame([], $this->remindersOf($event->id));
    }
}
