<?php

namespace Tests\Feature\Passages;

use App\Enums\Role;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\EventLearner;
use App\Models\Passage;
use App\Models\User;
use App\Services\Evaluations\EvaluationService;
use App\Services\Events\EventRuleException;
use App\Services\Passages\MeetingExistsException;
use App\Services\Passages\PassageCorrectionService;
use App\Services\Passages\PassageService;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\Concerns\ForksDatabaseConnections;
use Tests\Fixtures\StatsReference;
use Tests\TestCase;

/**
 * Régularisation (T-43) et entreprise en même temps, sur MySQL à DEUX connexions réelles : l'enfant attend un verrou
 * du parent (preuve InnoDB), puis relit l'état validé. Données fictives ; jour J : 15/12/2026.
 */
// Groupe « lent » : base recréée à chaque test ; exclu des vérifications rapides, toujours lancé avant une PR et en CI.
#[Group('lent')]
#[RequiresPhpExtension('pcntl')]
#[RequiresPhpExtension('posix')]
class PassageCorrectionConcurrencyTest extends TestCase
{
    use DatabaseMigrations;
    use ForksDatabaseConnections;

    private StatsReference $ref;

    private User $admin;

    private string $outcome;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-15 16:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->ref = StatsReference::build();
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
        $this->outcome = (string) tempnam(sys_get_temp_dir(), 't43-outcome');
    }

    protected function tearDown(): void
    {
        @unlink($this->outcome);
        // L'annulation des migrations refuse les comptes sans e-mail (entreprises) : e-mails fictifs avant.
        DB::table('users')->whereNull('email')->update(['email' => DB::raw("CONCAT('fictif-', id, '@example.test')")]);
        Carbon::setTestNow();
        parent::tearDown();
    }

    /**
     * Le parent exécute `$first` et garde ses verrous ; l'enfant lance `$second`, attend, puis termine.
     *
     * @param  Closure(): mixed  $first
     * @param  Closure(): mixed  $second
     * @return string issue de l'enfant
     */
    private function race(Closure $first, Closure $second): string
    {
        $outcome = $this->outcome;
        $child = $this->fork(function () use ($second, $outcome): void {
            try {
                $result = $second();
                file_put_contents($outcome, is_array($result) && isset($result['created']) ? ($result['created'] ? 'créé' : 'repris') : (is_string($result) ? $result : 'ok'));
            } catch (MeetingExistsException $e) {
                file_put_contents($outcome, 'meeting_exists');
            } catch (EventRuleException $e) {
                file_put_contents($outcome, $e->errorCode);
            } catch (ValidationException $e) {
                file_put_contents($outcome, '422 : '.implode(',', array_keys($e->errors())));
            }
        });
        DB::beginTransaction();
        $first();
        $this->release($child);
        DB::commit();
        $this->finish($child);

        return (string) file_get_contents($outcome);
    }

    /** @return array{passage: Passage, created: bool} */
    private function create(?string $attempt = null): array
    {
        return app(PassageCorrectionService::class)->create($this->admin, $this->ref->e1->id, $this->ref->z->id, $this->ref->c->id, '11:15', $attempt ?? (string) Str::uuid(), 0);
    }

    private function move(): Passage
    {
        return app(PassageCorrectionService::class)->changeLearner($this->admin, $this->ref->p['p2']->id, $this->ref->a->id, null, $this->ref->c->id, 0);
    }

    public function test_deux_creations_en_meme_temps(): void
    {
        // Même demande reçue deux fois : un seul passage.
        $attempt = (string) Str::uuid();
        self::assertSame('repris', $this->race(fn () => $this->create($attempt), fn () => $this->create($attempt)));
        self::assertSame(1, Passage::query()->where('created_by_admin', true)->count());

        // Deux demandes différentes pour le même couple : la seconde doit être confirmée.
        Passage::query()->where('created_by_admin', true)->update(['status' => Passage::CANCELLED]);
        self::assertSame('meeting_exists', $this->race(fn () => $this->create(), fn () => $this->create()));
        self::assertSame(2, Passage::query()->where('created_by_admin', true)->count());
    }

    public function test_changement_d_apprenant_pendant_une_ecriture_de_l_entreprise(): void
    {
        $id = $this->ref->p['p2']->id;
        $owner = $this->ref->x->user_id;
        $save = fn () => app(EvaluationService::class)->save(User::query()->findOrFail($owner), $id, (string) Str::uuid(), ['comment' => 'Pour A'], $this->ref->a->id);
        self::assertSame('passage_learner_changed', $this->race(fn () => $this->move(), $save));
        self::assertNull(Evaluation::query()->where('passage_id', $id)->value('comment'));

        // Dans l'autre sens : l'écriture validée d'abord est gardée, puis le changement se fait.
        Passage::query()->whereKey($id)->update(['learner_id' => $this->ref->a->id, 'learner_changed_at' => null]);
        self::assertSame('ok', $this->race(
            fn () => app(PassageService::class)->finish(User::query()->findOrFail($owner), $id, $this->ref->a->id),
            fn () => $this->move(),
        ));
        $passage = Passage::query()->findOrFail($id);
        self::assertSame([$this->ref->c->id, Passage::EVALUATED], [$passage->learner_id, $passage->status]);
    }

    /** Démarrage renvoyé pendant une sauvegarde : commentaire et étiquettes du même état (contre-revue 1, constat 6). */
    public function test_demarrage_renvoye_pendant_une_sauvegarde_rend_un_seul_etat(): void
    {
        $owner = User::query()->findOrFail($this->ref->x->user_id);
        $learner = $this->ref->a->id;
        $attempt = (string) Str::uuid();
        $id = app(PassageService::class)->start($owner, $learner, $attempt, true)['passage']->id;
        app(EvaluationService::class)->save($owner, $id, (string) Str::uuid(), ['comment' => 'Avant'], $learner);
        $tag = $this->ref->rigueur;

        self::assertSame('Après | '.$tag->label, $this->race(
            fn () => app(EvaluationService::class)->save($owner, $id, (string) Str::uuid(), ['comment' => 'Après', 'strength_ids' => [$tag->id]], $learner),
            function () use ($owner, $learner, $attempt): string {
                $evaluation = app(PassageService::class)->start($owner, $learner, $attempt, false)['passage']->evaluation;

                return $evaluation?->comment.' | '.$evaluation?->tags->pluck('label')->implode(', ');
            },
        ));
    }

    /** Correction validée par une AUTRE connexion juste après la lecture du passage : la page reste celle d'un seul état. */
    public function test_detail_lu_pendant_une_correction_un_seul_etat(): void
    {
        $id = $this->ref->p['p2']->id;
        Evaluation::query()->where('passage_id', $id)->delete();
        $owner = User::query()->findOrFail($this->ref->x->user_id);
        app(EvaluationService::class)->save($owner, $id, (string) Str::uuid(), ['comment' => 'Pour A'], $this->ref->a->id);
        config(['database.connections.autre' => config('database.connections.'.DB::getDefaultConnection())]);
        $armed = false;
        DB::listen(function (QueryExecuted $query) use (&$armed, $id): void {
            if ($armed && $query->connectionName !== 'autre' && str_starts_with($query->sql, 'select * from `passages`')) {
                $armed = false;
                DB::connection('autre')->table('passages')->where('id', $id)->update(['learner_id' => $this->ref->c->id, 'learner_changed_at' => now()]);
                DB::connection('autre')->table('evaluations')->where('passage_id', $id)->update(['comment' => 'Pour C']);
            }
        });
        foreach ([["/api/v1/me/passages/{$id}", $owner], ["/api/v1/passage-corrections/{$id}", $this->admin]] as [$url, $user]) {
            $this->app['auth']->forgetGuards();
            $armed = true;
            $response = $this->actingAs($user, 'web')->withHeader('Origin', 'http://localhost:5173')->getJson($url)->assertOk();
            self::assertFalse($armed, $url);
            self::assertSame([$this->ref->a->id, 'Pour A'], [$response->json('data.learner.id'), $response->json('data.evaluation.comment')], $url);
            DB::table('passages')->where('id', $id)->update(['learner_id' => $this->ref->a->id, 'learner_changed_at' => null]);
            DB::table('evaluations')->where('passage_id', $id)->update(['comment' => 'Pour A']);
        }
        DB::purge('autre');
    }

    /** Lectures après les verrous : l'administrateur ne décide jamais sur un état ancien. */
    public function test_retrait_et_annulation_valides_pendant_l_attente(): void
    {
        self::assertSame('422 : learner_id', $this->race(function () {
            Event::query()->whereKey($this->ref->e1->id)->lockForUpdate()->firstOrFail();
            EventLearner::query()->where('event_id', $this->ref->e1->id)->where('learner_id', $this->ref->c->id)->update(['removed_at' => now()]);
        }, fn () => $this->move()));

        $id = $this->ref->p['p2']->id;
        self::assertSame('passage_cancelled', $this->race(
            fn () => app(PassageService::class)->cancel(User::query()->findOrFail($this->ref->x->user_id), $id, $this->ref->a->id),
            fn () => app(EvaluationService::class)->saveAsAdmin($this->admin, $id, (string) Str::uuid(), ['comment' => 'Trop tard'], $this->ref->a->id),
        ));
    }
}
