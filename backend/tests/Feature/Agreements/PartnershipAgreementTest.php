<?php

namespace Tests\Feature\Agreements;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\PartnershipAgreement;
use App\Models\User;
use App\Services\Events\EventParticipationService;
use App\Services\Events\EventService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\Stats\StatsTestCase;

/**
 * Conventions de partenariat (T-66 ; DECISIONS 16/12 et 21/12). Données FICTIVES (StatsReference) : E1
 * (15/12/2026, courant) avec X, Y, Z ; E2 (10/12/2025) avec X. Jour figé : 16/12/2026, heure du Maroc.
 */
class PartnershipAgreementTest extends StatsTestCase
{
    private const SECRET = 'Remarque fictive confidentielle';

    private User $cme;

    private User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        $this->cme = User::factory()->withRole(Role::Cme)->create(['first_name' => 'Cme', 'last_name' => 'Fictive']);
        $this->direction = User::factory()->withRole(Role::Direction)->create(['first_name' => 'Direction', 'last_name' => 'Fictive']);
    }

    /** @param array<string, mixed> $body */
    private function agreements(string $method, string $uri = '', array $body = [], ?User $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($as ?? $this->cme, 'web')->json($method, '/api/v1/conventions'.$uri, $body);
    }

    /** @param array<string, mixed> $over @return array<string, mixed> */
    private function body(array $over = []): array
    {
        return $over + ['event_id' => $this->ref->e1->id, 'company_id' => $this->ref->x->id, 'signed_on' => '2026-12-15', 'remark' => null];
    }

    /** @param array<string, mixed> $over */
    private function add(array $over = [], ?User $as = null): int
    {
        return (int) $this->agreements('POST', '', $this->body($over), $as)->assertCreated()->json('data.id');
    }

    private function audits(AuditAction $action): int
    {
        return AuditLog::query()->where('action', $action)->count();
    }

    public function test_administrateur_cme_et_direction_ajoutent_corrigent_et_suppriment(): void
    {
        foreach ([$this->admin, $this->cme, $this->direction] as $user) {
            $id = $this->add([], $user);
            $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => 'Fictif'], $user)
                ->assertOk()->assertJsonPath('data.revision', 2);
            $this->agreements('GET', '', [], $user)->assertOk()->assertJsonPath('data.0.signed_on', '2026-12-14');
            $this->agreements('DELETE', "/{$id}", ['revision' => 2], $user)->assertNoContent();
        }
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    public function test_entreprise_apprenant_et_visiteur_refuses(): void
    {
        $id = $this->add();
        $calls = [['GET', '', []], ['POST', '', $this->body(['company_id' => $this->ref->y->id])],
            ['PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => null]], ['DELETE', "/{$id}", ['revision' => 1]]];
        foreach ($calls as [$method, $uri, $body]) {
            foreach ([$this->ref->x->user, $this->ref->a->user] as $user) {
                $this->agreements($method, $uri, $body, $user)->assertForbidden();
            }
            $this->app['auth']->forgetGuards();
            $this->json($method, '/api/v1/conventions'.$uri, $body)->assertUnauthorized();
        }
        self::assertSame(['id' => $id, 'revision' => 1], PartnershipAgreement::query()->sole()->only(['id', 'revision']));
    }

    /** Rôle ET permission : chaque garde-fou refuse seul (revue Codex du 21/12, constat 7). */
    public function test_role_seul_ou_permission_seule_ne_suffit_pas(): void
    {
        $id = $this->add();
        $calls = [['GET', '', []], ['POST', '', $this->body(['company_id' => $this->ref->y->id])],
            ['PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => null]], ['DELETE', "/{$id}", ['revision' => 1]]];

        $company = $this->ref->x->user;
        $company->givePermissionTo(Permission::ConventionsManage->value);
        foreach ($calls as [$method, $uri, $body]) {
            $this->agreements($method, $uri, $body, $company->fresh())->assertForbidden();
        }

        SpatieRole::findByName(Role::Cme->value, 'web')->revokePermissionTo(Permission::ConventionsManage->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        foreach ($calls as [$method, $uri, $body]) {
            $this->agreements($method, $uri, $body, $this->cme->fresh())->assertForbidden();
        }
        self::assertSame(['id' => $id, 'revision' => 1], PartnershipAgreement::query()->sole()->only(['id', 'revision']));
    }

    public function test_liste_evenement_courant_nombre_auteur_et_correction(): void
    {
        $this->add(['signed_on' => '2026-12-14', 'remark' => 'Quatre places']);
        $id = $this->add(['company_id' => $this->ref->y->id], $this->direction);
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-15', 'remark' => 'Corrigée'], $this->cme)->assertOk();

        $json = $this->agreements('GET')->assertOk()
            ->assertJsonPath('event.id', $this->ref->e1->id)->assertJsonPath('event.editable', true)
            ->assertJsonPath('default_date', '2026-12-15')->assertJsonPath('today', '2026-12-16')->json();
        self::assertEqualsCanonicalizing([$this->ref->x->id, $this->ref->y->id, $this->ref->z->id], array_column($json['companies'], 'id'));
        self::assertSame([$this->ref->y->id, $this->ref->x->id], array_column(array_column($json['data'], 'company'), 'id'));
        self::assertSame(['Direction Fictive', 'Cme Fictive'], [$json['data'][0]['created_by'], $json['data'][0]['corrected_by']]);
        self::assertNotNull($json['data'][0]['corrected_at']);
        self::assertSame(['Cme Fictive', null, null, 'Quatre places'], [$json['data'][1]['created_by'], $json['data'][1]['corrected_by'], $json['data'][1]['corrected_at'], $json['data'][1]['remark']]);
        // Rien du compte de l'entreprise dans la réponse.
        self::assertSame(['id', 'name', 'has_logo'], array_keys($json['data'][0]['company']));
    }

    public function test_doublon_refuse_sans_modifier_la_convention(): void
    {
        $id = $this->add(['remark' => 'Première']);
        $this->agreements('POST', '', $this->body(['remark' => 'Seconde']), $this->direction)->assertConflict()->assertJsonPath('code', 'agreement_exists');
        self::assertSame(['id' => $id, 'remark' => 'Première'], PartnershipAgreement::query()->sole()->only(['id', 'remark']));
        self::assertSame(1, $this->audits(AuditAction::AgreementCreated));
    }

    public function test_date_entreprise_et_remarque_controlees(): void
    {
        foreach (['2026-12-17' => 'futur', '2026-02-30' => 'valide', '15/12/2026' => 'valide', '0026-12-15' => 'valide', '' => 'Indiquez'] as $date => $message) {
            $error = $this->agreements('POST', '', $this->body(['signed_on' => $date]))->assertUnprocessable()->json('errors.signed_on.0');
            self::assertStringContainsString($message, $error);
        }
        // E3 seulement pour Y ; une entreprise sans participation à E1 est refusée.
        EventCompany::query()->where('event_id', $this->ref->e1->id)->where('company_id', $this->ref->z->id)->delete();
        $this->agreements('POST', '', $this->body(['company_id' => $this->ref->z->id]))->assertUnprocessable()->assertJsonValidationErrors('company_id');
        $this->agreements('POST', '', $this->body(['company_id' => 999999]))->assertUnprocessable()->assertJsonValidationErrors('company_id');
        $this->agreements('POST', '', $this->body(['remark' => str_repeat('é', 501)]))->assertUnprocessable()->assertJsonValidationErrors('remark');
        self::assertSame(0, PartnershipAgreement::query()->count());

        $id = $this->add(['signed_on' => '2026-12-16', 'remark' => str_repeat('é', 500)]);
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-17', 'remark' => null])->assertUnprocessable();
        // Remarque oubliée dans la demande : refus, jamais un effacement.
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-15'])->assertUnprocessable()->assertJsonValidationErrors('remark');
        self::assertSame(500, mb_strlen((string) PartnershipAgreement::query()->sole()->remark));
    }

    public function test_date_du_jour_a_l_heure_du_maroc(): void
    {
        // Le Maroc est à UTC+1 jusqu'au 20/09/2026, puis à UTC : le 10/07 à 23 h 30 UTC, il y est déjà le 11.
        Carbon::setTestNow(Carbon::parse('2026-07-10 23:30:00', 'UTC'));
        $this->agreements('GET')->assertJsonPath('today', '2026-07-11')->assertJsonPath('default_date', '2026-07-11');
        $this->agreements('POST', '', $this->body(['signed_on' => '2026-07-12']))->assertUnprocessable();
        $this->add(['signed_on' => '2026-07-11']);
        // Veille de l'événement : aujourd'hui est proposé, jamais une date future.
        Carbon::setTestNow(Carbon::parse('2026-12-14 12:00:00', Event::TIMEZONE));
        $this->agreements('GET')->assertJsonPath('default_date', '2026-12-14');
    }

    public function test_correction_et_suppression_perimees_refusees(): void
    {
        $id = $this->add();
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => 'A'])->assertOk();
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-13', 'remark' => 'B'], $this->direction)
            ->assertConflict()->assertJsonPath('code', 'agreement_changed');
        $this->agreements('DELETE', "/{$id}", ['revision' => 1], $this->direction)->assertConflict();
        self::assertSame('A', PartnershipAgreement::query()->sole()->remark);

        // Sans changement : ni « corrigée », ni ligne d'audit.
        $this->agreements('PATCH', "/{$id}", ['revision' => 2, 'signed_on' => '2026-12-14', 'remark' => 'A'])->assertOk()->assertJsonPath('data.revision', 2);
        self::assertSame(1, $this->audits(AuditAction::AgreementUpdated));

        $this->agreements('DELETE', "/{$id}", ['revision' => 2])->assertNoContent();
        $this->agreements('DELETE', "/{$id}", ['revision' => 2])->assertNotFound();
        $this->agreements('PATCH', "/{$id}", ['revision' => 2, 'signed_on' => '2026-12-14', 'remark' => null])->assertNotFound();
        // Une nouvelle convention est possible après la suppression.
        $this->add();
    }

    public function test_evenement_non_courant_ou_archive_en_lecture_seule(): void
    {
        $id = $this->add();
        $this->agreements('POST', '', $this->body(['event_id' => $this->ref->e2->id]))->assertConflict()->assertJsonPath('code', 'event_not_current');

        DB::table('events')->where('id', $this->ref->e1->id)->update(['is_current' => false]);
        $this->agreements('GET')->assertOk()->assertJsonPath('event.id', $this->ref->e1->id)->assertJsonPath('event.editable', false)->assertJsonCount(1, 'data');
        $patch = ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => null];
        $this->agreements('POST', '', $this->body(['company_id' => $this->ref->y->id]))->assertConflict();
        $this->agreements('PATCH', "/{$id}", $patch)->assertConflict();
        $this->agreements('DELETE', "/{$id}", ['revision' => 1])->assertConflict()->assertJsonPath('code', 'event_not_current');

        DB::table('events')->where('id', $this->ref->e1->id)->update(['archived_at' => now()]);
        $this->agreements('PATCH', "/{$id}", $patch)->assertConflict()->assertJsonPath('code', 'event_archived');
        self::assertSame(1, PartnershipAgreement::query()->sole()->revision);
    }

    public function test_sans_evenement(): void
    {
        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        DB::table('events')->delete();
        DB::statement('SET FOREIGN_KEY_CHECKS=1');
        $this->agreements('GET')->assertOk()->assertJsonPath('event', null)->assertJsonPath('data', [])->assertJsonPath('companies', []);
    }

    public function test_entreprise_desactivee_ou_retiree_garde_sa_convention(): void
    {
        $id = $this->add(['company_id' => $this->ref->z->id]);
        $this->ref->z->user->forceFill(['deactivated_at' => now()])->save();
        app(EventParticipationService::class)->removeCompany($this->ref->e1, $this->ref->z, $this->admin);

        $json = $this->agreements('GET')->assertOk()->json();
        self::assertSame([$id], array_column($json['data'], 'id'));
        self::assertNotContains($this->ref->z->id, array_column($json['companies'], 'id'));
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => null])->assertOk();
    }

    public function test_audit_sans_le_texte_de_la_remarque(): void
    {
        $id = $this->add(['remark' => self::SECRET]);
        $this->agreements('PATCH', "/{$id}", ['revision' => 1, 'signed_on' => '2026-12-14', 'remark' => self::SECRET.' bis'], $this->direction)->assertOk();
        $this->agreements('DELETE', "/{$id}", ['revision' => 2], $this->direction)->assertNoContent();

        $logs = AuditLog::query()->whereIn('action', [AuditAction::AgreementCreated, AuditAction::AgreementUpdated, AuditAction::AgreementDeleted])->orderBy('id')->get();
        self::assertCount(3, $logs);
        self::assertStringNotContainsString('confidentielle', (string) json_encode($logs->toArray(), JSON_UNESCAPED_UNICODE));
        self::assertSame(['2026-12-15', '2026-12-14', 'modifiée'], [$logs[1]->old_values['date_signature'], $logs[1]->new_values['date_signature'], $logs[1]->new_values['remarque']]);
        self::assertSame('Convention de '.$this->ref->x->name, $logs[2]->subject_label);
        self::assertSame([$this->cme->id, $this->direction->id, $this->direction->id], $logs->pluck('user_id')->all());
    }

    public function test_evenement_avec_convention_non_supprimable(): void
    {
        $event = Event::query()->forceCreate(['name' => 'Fictif', 'school_year' => '2030/2031', 'date' => '2030-12-10', 'location' => 'Fictif']);
        PartnershipAgreement::query()->forceCreate(['event_id' => $event->id, 'company_id' => $this->ref->x->id, 'signed_on' => '2026-12-15', 'created_by_label' => 'Fictif']);
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->admin, 'web')->deleteJson("/api/v1/events/{$event->id}")->assertConflict()->assertJsonPath('code', 'event_has_agreements');
        PartnershipAgreement::query()->delete();
        app(EventService::class)->delete($event, $this->admin);
        self::assertNull(Event::query()->find($event->id));
    }

    public function test_nombre_de_requetes_constant(): void
    {
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->agreements('GET')->assertOk();

            return count(DB::getQueryLog());
        };
        $this->add();
        $count();
        $one = $count();
        $this->add(['company_id' => $this->ref->y->id]);
        $this->add(['company_id' => $this->ref->z->id]);
        self::assertSame($one, $count());
    }
}
