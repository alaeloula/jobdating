<?php

namespace Tests\Feature\Events;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\EventProgramItem;
use App\Models\Learner;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\AuditLogger;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

/**
 * Programme de l'événement (ADM-08, RG-PRG-01 à 03, APP-00, ENT-01, plan T-15 v1.1). Données fictives.
 */
class ProgramTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-01 12:00:00', Event::TIMEZONE));
        $this->seed(RolesAndPermissionsSeeder::class);
        Notification::fake();
        $this->admin = User::factory()->withRole(Role::Administrateur)->create();
        $this->withHeader('Origin', 'http://localhost');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @param array<string, mixed> $extra */
    private function event(string $date = '2027-01-28', array $extra = []): Event
    {
        return Event::query()->forceCreate([
            'name' => 'JobDating', 'school_year' => Event::schoolYearFor($date), 'date' => $date, 'location' => 'Campus Fictif',
        ] + $extra);
    }

    private function item(Event $event, string $start, string $end, string $label = 'Créneau'): EventProgramItem
    {
        $item = new EventProgramItem;
        $item->fill(['starts_at' => $start.':00', 'ends_at' => $end.':00', 'label' => $label]);
        $item->forceFill(['event_id' => $event->id])->save();

        return $item;
    }

    private function learner(): Learner
    {
        $n = ++$this->sequence;
        $class = SchoolClass::query()->first() ?? SchoolClass::query()->create([
            'name' => 'CLASSE-FICTIVE', 'filiere_id' => Filiere::query()->create(['code' => 'FIC', 'label' => 'Fictive'])->id,
        ]);
        $user = User::factory()->withRole(Role::Apprenant)->create(['email' => "apprenant{$n}@example.test"]);

        return Learner::query()->forceCreate([
            'user_id' => $user->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => (Campus::query()->first() ?? Campus::query()->create(['name' => 'Campus Fictif']))->id,
            'promotion_id' => (Promotion::query()->first() ?? Promotion::query()->create(['label' => 'Promotion Fictive']))->id,
            'class_id' => $class->id,
        ]);
    }

    private function company(): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}"]);

        return Company::query()->forceCreate(['user_id' => $user->id, 'name' => "Entreprise {$n}", 'credentials_version' => 1]);
    }

    private function asUser(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    private function asAdmin(): static
    {
        return $this->asUser($this->admin);
    }

    /** @return array<string, string|null> */
    private function slot(string $start, string $end, string $label = 'Créneau', array $extra = []): array
    {
        return ['starts_at' => $start, 'ends_at' => $end, 'label' => $label] + $extra;
    }

    // ---------------------------------------------------------------- Ajout, modification, suppression

    public function test_ajout_complet_puis_lecture_triee_par_heure(): void
    {
        $event = $this->event();
        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('14:15', '16:00', 'Entretiens'))->assertCreated();
        $created = $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:00', '09:30', 'Accueil', [
            'description' => 'Café et badges', 'room' => 'Hall', 'speakers' => 'Équipe CME',
        ]))->assertCreated()->json('data');

        $this->assertSame([
            'id' => $created['id'], 'starts_at' => '09:00', 'ends_at' => '09:30', 'label' => 'Accueil',
            'description' => 'Café et badges', 'room' => 'Hall', 'speakers' => 'Équipe CME',
        ], $created);

        $items = $this->asAdmin()->getJson("/api/v1/events/{$event->id}/program")->assertOk()->json('data.items');
        $this->assertSame(['Accueil', 'Entretiens'], array_column($items, 'label'));
        $this->assertSame($event->id, $this->asAdmin()->getJson("/api/v1/events/{$event->id}/program")->json('data.event.id'));
    }

    public function test_champs_facultatifs_vides_et_event_id_du_corps_ignore(): void
    {
        $event = $this->event();
        $other = $this->event('2027-12-15');

        $data = $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:00', '10:00', 'Accueil', [
            'description' => '', 'room' => '', 'speakers' => null, 'event_id' => $other->id,
        ]))->assertCreated()->json('data');

        $this->assertNull($data['description']);
        $this->assertNull($data['room']);
        $this->assertNull($data['speakers']);
        $this->assertSame($event->id, EventProgramItem::query()->findOrFail($data['id'])->event_id);
    }

    public function test_modification_partielle_et_suppression(): void
    {
        $event = $this->event();
        $item = $this->item($event, '09:00', '10:00', 'Accueil');

        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$item->id}", ['room' => 'Salle 2'])
            ->assertOk()->assertJsonPath('data.room', 'Salle 2')->assertJsonPath('data.starts_at', '09:00')->assertJsonPath('data.label', 'Accueil');
        // Ne se chevauche pas lui-même.
        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$item->id}", ['ends_at' => '10:30'])->assertOk()->assertJsonPath('data.ends_at', '10:30');

        $this->asAdmin()->deleteJson("/api/v1/events/{$event->id}/program/{$item->id}")->assertNoContent();
        $this->assertDatabaseMissing('event_program_items', ['id' => $item->id]);
    }

    public function test_creneau_d_un_autre_evenement_introuvable(): void
    {
        $event = $this->event();
        $other = $this->event('2027-12-15');
        $item = $this->item($other, '09:00', '10:00');

        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$item->id}", ['label' => 'Piraté'])->assertNotFound();
        $this->asAdmin()->deleteJson("/api/v1/events/{$event->id}/program/{$item->id}")->assertNotFound();
        $this->asAdmin()->postJson('/api/v1/events/999999/program', $this->slot('09:00', '10:00'))->assertNotFound();
        $this->assertSame('Créneau', $item->refresh()->label);
    }

    public function test_meme_horaire_permis_dans_deux_evenements_differents(): void
    {
        $event = $this->event();
        $this->item($this->event('2027-12-15'), '09:00', '10:00');

        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:00', '10:00'))->assertCreated();
    }

    // ---------------------------------------------------------------- RG-PRG-02, validation

    /** @return iterable<string, array{string, string}> */
    public static function invalidOrder(): iterable
    {
        yield 'fin égale au début' => ['10:00', '10:00'];
        yield 'fin avant le début' => ['10:00', '09:00'];
    }

    #[DataProvider('invalidOrder')]
    public function test_fin_apres_debut(string $start, string $end): void
    {
        $event = $this->event();
        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot($start, $end))
            ->assertStatus(422)->assertJsonPath('errors.ends_at.0', 'L’heure de fin doit être après l’heure de début.');
        $this->assertSame(0, EventProgramItem::query()->count());
    }

    public function test_modification_partielle_controle_la_paire_obtenue(): void
    {
        $event = $this->event();
        $item = $this->item($event, '09:00', '10:00');

        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$item->id}", ['starts_at' => '10:30'])
            ->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->assertSame('09:00', $item->refresh()->startsAt());
    }

    /** @return iterable<string, array{array<string, mixed>, string}> */
    public static function invalidFields(): iterable
    {
        yield 'heure sur un chiffre' => [['starts_at' => '9:00'], 'starts_at'];
        yield 'heure avec secondes' => [['starts_at' => '09:00:00'], 'starts_at'];
        yield '24:00' => [['ends_at' => '24:00'], 'ends_at'];
        yield 'minutes 60' => [['ends_at' => '10:60'], 'ends_at'];
        yield 'texte' => [['starts_at' => 'midi'], 'starts_at'];
        yield 'libellé vide' => [['label' => '   '], 'label'];
        yield 'libellé trop long' => [['label' => str_repeat('a', 151)], 'label'];
        yield 'description trop longue' => [['description' => str_repeat('a', 1001)], 'description'];
        yield 'salle trop longue' => [['room' => str_repeat('a', 151)], 'room'];
        yield 'intervenants trop longs' => [['speakers' => str_repeat('a', 256)], 'speakers'];
        yield 'libellé tableau' => [['label' => ['x']], 'label'];
    }

    /** @param array<string, mixed> $override */
    #[DataProvider('invalidFields')]
    public function test_validation_des_champs(array $override, string $field): void
    {
        $event = $this->event();
        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $override + $this->slot('09:00', '10:00'))
            ->assertStatus(422)->assertJsonValidationErrors($field);
        $this->assertSame(0, EventProgramItem::query()->count());
    }

    public function test_bornes_acceptees(): void
    {
        $event = $this->event();
        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('00:00', '23:59', str_repeat('é', 150), [
            'description' => str_repeat('d', 1000), 'room' => str_repeat('s', 150), 'speakers' => str_repeat('i', 255),
        ]))->assertCreated();
    }

    // ---------------------------------------------------------------- RG-PRG-01

    /** @return iterable<string, array{string, string}> */
    public static function overlaps(): iterable
    {
        // Existant : 10:00 – 11:00.
        yield 'chevauche le début' => ['09:30', '10:15'];
        yield 'chevauche la fin' => ['10:45', '11:30'];
        yield 'inclus' => ['10:15', '10:45'];
        yield 'englobant' => ['09:00', '12:00'];
        yield 'identique' => ['10:00', '11:00'];
        yield 'même début' => ['10:00', '10:30'];
        yield 'même fin' => ['10:30', '11:00'];
    }

    #[DataProvider('overlaps')]
    public function test_chevauchement_refuse_avec_libelle(string $start, string $end): void
    {
        $event = $this->event();
        $this->item($event, '10:00', '11:00', 'Table ronde');

        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot($start, $end))
            ->assertStatus(422)->assertJsonPath('errors.starts_at.0', 'Ce créneau chevauche « Table ronde » (10:00 – 11:00).');
        $this->assertSame(1, EventProgramItem::query()->count());
    }

    public function test_creneaux_contigus_permis(): void
    {
        $event = $this->event();
        $this->item($event, '12:30', '12:45', 'Pause');

        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('12:45', '14:15', 'Déjeuner'))->assertCreated();
        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('11:00', '12:30', 'Atelier'))->assertCreated();
        $this->assertSame(3, EventProgramItem::query()->count());
    }

    public function test_modification_vers_un_chevauchement_refusee(): void
    {
        $event = $this->event();
        $this->item($event, '09:00', '10:00', 'Accueil');
        $moved = $this->item($event, '11:00', '12:00', 'Atelier');

        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$moved->id}", ['starts_at' => '09:45'])
            ->assertStatus(422)->assertJsonPath('errors.starts_at.0', 'Ce créneau chevauche « Accueil » (09:00 – 10:00).');
        $this->assertSame('11:00', $moved->refresh()->startsAt());
    }

    public function test_reordonner_en_modifiant_les_horaires(): void
    {
        $event = $this->event();
        $this->item($event, '09:00', '10:00', 'Accueil');
        $lunch = $this->item($event, '12:30', '13:30', 'Déjeuner');

        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$lunch->id}", ['starts_at' => '08:00', 'ends_at' => '09:00'])->assertOk();

        $items = $this->asAdmin()->getJson("/api/v1/events/{$event->id}/program")->json('data.items');
        $this->assertSame(['Déjeuner', 'Accueil'], array_column($items, 'label'));
    }

    // ---------------------------------------------------------------- Archivé, terminé, suppression d'événement

    public function test_archive_lecture_seule_pour_les_trois_ecritures(): void
    {
        $event = $this->event('2027-01-28', ['archived_at' => now()]);
        $item = $this->item($event, '09:00', '10:00');

        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('11:00', '12:00'))
            ->assertStatus(409)->assertJsonPath('code', 'event_archived');
        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$item->id}", ['label' => 'Changé'])
            ->assertStatus(409)->assertJsonPath('code', 'event_archived');
        $this->asAdmin()->deleteJson("/api/v1/events/{$event->id}/program/{$item->id}")
            ->assertStatus(409)->assertJsonPath('code', 'event_archived');

        $this->assertSame('Créneau', $item->refresh()->label);
        // Lecture toujours possible.
        $this->assertTrue($this->asAdmin()->getJson("/api/v1/events/{$event->id}/program")->assertOk()->json('data.event.archived'));
        $this->assertSame(0, AuditLog::query()->where('action', 'like', 'program.%')->count());
    }

    public function test_termine_non_archive_reste_modifiable(): void
    {
        $event = $this->event('2026-11-20');
        $this->assertTrue($event->isFinished());

        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:00', '10:00'))->assertCreated();
    }

    public function test_suppression_d_un_evenement_supprime_son_programme(): void
    {
        $event = $this->event();
        $item = $this->item($event, '09:00', '10:00');

        $this->asAdmin()->deleteJson("/api/v1/events/{$event->id}")->assertNoContent();

        $this->assertDatabaseMissing('event_program_items', ['id' => $item->id]);
        $this->asAdmin()->getJson("/api/v1/events/{$event->id}/program")->assertNotFound();
        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$item->id}", ['label' => 'x'])->assertNotFound();
    }

    // ---------------------------------------------------------------- Journal

    public function test_journal_des_trois_actions_lisible_apres_suppression(): void
    {
        $event = $this->event();
        $id = $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:00', '10:00', 'Accueil', ['room' => 'Hall']))->json('data.id');
        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$id}", ['room' => 'Salle 2', 'label' => 'Accueil'])->assertOk();
        // Aucune modification effective : aucune trace.
        $this->asAdmin()->patchJson("/api/v1/events/{$event->id}/program/{$id}", ['room' => 'Salle 2'])->assertOk();
        $this->asAdmin()->deleteJson("/api/v1/events/{$event->id}/program/{$id}")->assertNoContent();

        $logs = AuditLog::query()->where('action', 'like', 'program.%')->orderBy('id')->get();
        $this->assertSame([AuditAction::ProgramItemCreated, AuditAction::ProgramItemUpdated, AuditAction::ProgramItemDeleted], $logs->pluck('action')->all());
        foreach ($logs as $log) {
            $this->assertSame('evenements', $log->category->value);
            $this->assertSame($event->id, $log->subject_id);
            $this->assertSame('Événement : JobDating 2026/2027', $log->subject_label);
            $this->assertSame($this->admin->id, $log->user_id);
        }

        $full = ['creneau' => $id, 'debut' => '09:00', 'fin' => '10:00', 'libelle' => 'Accueil', 'description' => null, 'salle' => 'Hall', 'intervenants' => null];
        // MySQL range les clés JSON à sa façon : comparaison stricte après tri des clés.
        $sorted = function (?array $values): ?array {
            if ($values !== null) {
                ksort($values);
            }

            return $values;
        };
        $this->assertNull($logs[0]->old_values);
        $this->assertSame($sorted($full), $sorted($logs[0]->new_values));
        // Modification : seuls les champs changés.
        $this->assertSame($sorted(['creneau' => $id, 'salle' => 'Hall']), $sorted($logs[1]->old_values));
        $this->assertSame($sorted(['creneau' => $id, 'salle' => 'Salle 2']), $sorted($logs[1]->new_values));
        $this->assertSame($sorted(['salle' => 'Salle 2'] + $full), $sorted($logs[2]->old_values));
        $this->assertNull($logs[2]->new_values);
    }

    public function test_aucune_trace_sur_refus(): void
    {
        $event = $this->event();
        $this->item($event, '09:00', '10:00');

        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:30', '10:30'))->assertStatus(422);
        $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('11:00', '10:30'))->assertStatus(422);

        $this->assertSame(0, AuditLog::query()->where('action', 'like', 'program.%')->count());
    }

    public function test_echec_du_journal_annule_l_ecriture(): void
    {
        $event = $this->event();
        $this->app->instance(AuditLogger::class, new class extends AuditLogger
        {
            public function record(AuditAction $action, ?Model $subject = null, array $old = [], array $new = [], ?User $actor = null, bool $visitor = false): AuditLog
            {
                throw new RuntimeException('Journal indisponible');
            }
        });
        $this->withoutExceptionHandling();

        try {
            $this->asAdmin()->postJson("/api/v1/events/{$event->id}/program", $this->slot('09:00', '10:00'));
            $this->fail('L’échec du journal aurait dû remonter.');
        } catch (RuntimeException $e) {
            $this->assertSame('Journal indisponible', $e->getMessage());
        }
        $this->assertSame(0, EventProgramItem::query()->count());
    }

    // ---------------------------------------------------------------- Page « Programme » (courant)

    public function test_programme_du_courant_ou_null(): void
    {
        $cme = User::factory()->withRole(Role::Cme)->create();
        $this->asUser($cme)->getJson('/api/v1/events/current/program')->assertOk()->assertJsonPath('data', null);

        $this->item($this->event('2027-12-15'), '08:00', '09:00', 'Autre événement');
        $current = $this->event('2027-01-28', ['is_current' => true]);
        $this->item($current, '09:00', '10:00', 'Accueil');

        $data = $this->asUser($cme)->getJson('/api/v1/events/current/program')->assertOk()->json('data');
        $this->assertSame($current->id, $data['event']['id']);
        $this->assertTrue($data['event']['is_current']);
        $this->assertFalse($data['event']['archived']);
        $this->assertSame(['Accueil'], array_column($data['items'], 'label'));
    }

    // ---------------------------------------------------------------- « Ma journée » et accueil entreprise

    public function test_ma_journee_programme_du_courant_seulement_trie(): void
    {
        $learner = $this->learner();
        $old = $this->event('2027-12-15');
        $this->item($old, '07:00', '08:00', 'Ancien');
        $current = $this->event('2027-01-28', ['is_current' => true]);
        EventLearner::query()->create(['event_id' => $current->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
        $this->item($current, '14:15', '16:00', 'Entretiens');
        $this->item($current, '09:00', '09:30', 'Accueil');

        $program = $this->asUser($learner->user)->getJson('/api/v1/me/learner-event')->assertOk()->json('data.program');

        $this->assertSame(['Accueil', 'Entretiens'], array_column($program, 'label'));
        $this->assertSame(['id', 'starts_at', 'ends_at', 'label', 'description', 'room', 'speakers'], array_keys($program[0]));
    }

    public function test_ma_journee_programme_vide_et_etats_vides_inchanges(): void
    {
        $learner = $this->learner();
        $removed = $this->learner();
        $current = $this->event('2027-01-28', ['is_current' => true]);
        EventLearner::query()->create(['event_id' => $current->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
        EventLearner::query()->create(['event_id' => $current->id, 'learner_id' => $removed->id, 'enrolled_at' => now(), 'removed_at' => now()]);

        $this->asUser($learner->user)->getJson('/api/v1/me/learner-event')->assertOk()->assertJsonPath('data.program', []);

        $this->item($current, '09:00', '10:00');
        $this->asUser($removed->user)->getJson('/api/v1/me/learner-event')->assertOk()->assertJsonPath('data', null);
    }

    public function test_accueil_entreprise_programme_du_courant_et_contrat_partage_inchange(): void
    {
        $company = $this->company();
        $outsider = $this->company();
        $current = $this->event('2027-01-28', ['is_current' => true]);
        EventCompany::query()->create(['event_id' => $current->id, 'company_id' => $company->id, 'floor' => '1', 'table_label' => 'B12']);
        $this->item($current, '09:00', '10:00', 'Accueil');

        $data = $this->asUser($company->user)->getJson('/api/v1/me/company-event')->assertOk()->json('data');
        $this->assertSame('B12', $data['table_label']);
        $this->assertSame(['Accueil'], array_column($data['program'], 'label'));

        $this->asUser($outsider->user)->getJson('/api/v1/me/company-event')->assertOk()->assertJsonPath('data', null);

        // La fiche de connexion (même contexte) ne reçoit pas le programme.
        $this->asAdmin()->postJson("/api/v1/companies/{$company->id}/reset-password")
            ->assertOk()->assertJsonMissingPath('credentials.event.program');
    }

    // ---------------------------------------------------------------- Droits (5 rôles)

    /**
     * @return iterable<string, array{string, string, list<string>, int, array<string, mixed>}>
     */
    public static function routes(): iterable
    {
        $view = ['administrateur', 'cme', 'direction'];
        $manage = ['administrateur', 'cme'];

        yield 'lecture par événement' => ['GET', '/api/v1/events/{event}/program', $view, 200, []];
        yield 'lecture du courant' => ['GET', '/api/v1/events/current/program', $view, 200, []];
        yield 'ajout' => ['POST', '/api/v1/events/{event}/program', $manage, 201, ['starts_at' => '11:00', 'ends_at' => '12:00', 'label' => 'Matrice']];
        yield 'modification' => ['PATCH', '/api/v1/events/{event}/program/{item}', $manage, 200, ['label' => 'Matrice']];
        yield 'suppression' => ['DELETE', '/api/v1/events/{event}/program/{item}', $manage, 204, []];
    }

    /**
     * Entreprise et apprenant INSCRITS au courant : refusés quand même (revue du plan, constat 1).
     *
     * @param  list<string>  $allowed
     * @param  array<string, mixed>  $body
     */
    #[DataProvider('routes')]
    public function test_matrice_des_droits(string $method, string $uri, array $allowed, int $expected, array $body): void
    {
        $event = $this->event('2027-01-28', ['is_current' => true]);
        $item = $this->item($event, '09:00', '10:00');
        $company = $this->company();
        $learner = $this->learner();
        EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id]);
        EventLearner::query()->create(['event_id' => $event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
        $url = str_replace(['{event}', '{item}'], [(string) $event->id, (string) $item->id], $uri);

        $this->app['auth']->forgetGuards();
        $this->json($method, $url, $body)->assertUnauthorized();

        $accounts = [
            'administrateur' => $this->admin,
            'cme' => User::factory()->withRole(Role::Cme)->create(),
            'direction' => User::factory()->withRole(Role::Direction)->create(),
            'entreprise' => $company->user,
            'apprenant' => $learner->user,
        ];
        foreach ($accounts as $role => $user) {
            DB::beginTransaction();
            $status = $this->asUser($user)->json($method, $url, $body)->getStatusCode();
            DB::rollBack();
            $this->assertSame(in_array($role, $allowed, true) ? $expected : 403, $status, $role);
        }
    }
}
