<?php

namespace Tests\Feature\Agreements;

use App\Enums\AuditAction;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Company;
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
 * Conventions de partenariat : une case à cocher par entreprise (T-66, T-69 ; DECISIONS 21/12 et 30/12). Données
 * FICTIVES (StatsReference) : E1 (15/12/2026, courant) avec X, Y, Z ; E2 (10/12/2025) avec X. Jour figé :
 * 16/12/2026, heure du Maroc.
 */
class PartnershipAgreementTest extends StatsTestCase
{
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

    /** @return array{event_id: int, company_id: int} */
    private function body(?Company $company = null): array
    {
        return ['event_id' => $this->ref->e1->id, 'company_id' => ($company ?? $this->ref->x)->id];
    }

    private function sign(?Company $company = null, ?User $as = null): int
    {
        return (int) $this->agreements('POST', '', $this->body($company), $as)->assertCreated()->json('data.id');
    }

    private function audits(AuditAction $action): int
    {
        return AuditLog::query()->where('action', $action)->count();
    }

    public function test_administrateur_cme_et_direction_cochent_et_decochent(): void
    {
        foreach ([$this->admin, $this->cme, $this->direction] as $user) {
            $id = $this->sign(null, $user);
            $this->agreements('GET', '', [], $user)->assertOk()->assertJsonPath('data.0.company.id', $this->ref->x->id);
            $this->agreements('DELETE', "/{$id}", [], $user)->assertNoContent();
        }
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    public function test_entreprise_apprenant_et_visiteur_refuses(): void
    {
        $id = $this->sign();
        foreach ([['GET', '', []], ['POST', '', $this->body($this->ref->y)], ['DELETE', "/{$id}", []]] as [$method, $uri, $body]) {
            foreach ([$this->ref->x->user, $this->ref->a->user] as $user) {
                $this->agreements($method, $uri, $body, $user)->assertForbidden();
            }
            $this->app['auth']->forgetGuards();
            $this->json($method, '/api/v1/conventions'.$uri, $body)->assertUnauthorized();
        }
        self::assertSame($id, PartnershipAgreement::query()->sole()->id);
    }

    /** Rôle ET permission : chaque garde-fou refuse seul (revue Codex du 21/12, constat 7). */
    public function test_role_seul_ou_permission_seule_ne_suffit_pas(): void
    {
        $id = $this->sign();
        $calls = [['GET', '', []], ['POST', '', $this->body($this->ref->y)], ['DELETE', "/{$id}", []]];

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
        self::assertSame($id, PartnershipAgreement::query()->sole()->id);
    }

    public function test_liste_de_l_evenement_courant_et_auteur(): void
    {
        $id = $this->sign($this->ref->y, $this->direction);
        PartnershipAgreement::query()->forceCreate(['event_id' => $this->ref->e2->id, 'company_id' => $this->ref->x->id, 'signed_on' => '2025-12-10', 'created_by_label' => 'Ancienne']);

        $json = $this->agreements('GET')->assertOk()->assertJsonPath('event.id', $this->ref->e1->id)
            ->assertJsonPath('event.editable', true)->assertJsonPath('today', '2026-12-16')->json();
        self::assertEqualsCanonicalizing([$this->ref->x->id, $this->ref->y->id, $this->ref->z->id], array_column($json['companies'], 'id'));
        // Rien du compte de l'entreprise, ni des anciennes saisies, dans la réponse.
        self::assertSame(['id', 'name', 'has_logo'], array_keys($json['companies'][0]));
        self::assertCount(1, $json['data']);
        self::assertSame(['id', 'company', 'created_by', 'created_at'], array_keys($json['data'][0]));
        self::assertSame([$id, 'Direction Fictive'], [$json['data'][0]['id'], $json['data'][0]['created_by']]);
        self::assertSame(['id', 'name', 'has_logo'], array_keys($json['data'][0]['company']));
    }

    public function test_deja_cochee_rend_la_convention_existante(): void
    {
        $id = $this->sign();
        $this->agreements('POST', '', $this->body(), $this->direction)->assertOk()
            ->assertJsonPath('data.id', $id)->assertJsonPath('data.created_by', 'Cme Fictive');
        self::assertSame($id, PartnershipAgreement::query()->sole()->id);
        self::assertSame(1, $this->audits(AuditAction::AgreementCreated));
    }

    public function test_entreprise_non_participante_refusee(): void
    {
        EventCompany::query()->where('event_id', $this->ref->e1->id)->where('company_id', $this->ref->z->id)->delete();
        $this->agreements('POST', '', $this->body($this->ref->z))->assertUnprocessable()->assertJsonValidationErrors('company_id');
        $this->agreements('POST', '', ['event_id' => $this->ref->e1->id, 'company_id' => 999999])->assertUnprocessable()->assertJsonValidationErrors('company_id');
        $this->agreements('POST')->assertUnprocessable()->assertJsonValidationErrors(['event_id', 'company_id']);
        self::assertSame(0, PartnershipAgreement::query()->count());
    }

    public function test_date_du_jour_a_l_heure_du_maroc_mise_par_le_serveur(): void
    {
        // Le Maroc est à UTC+1 jusqu'au 20/09/2026 : le 10/07 à 23 h 30 UTC, il y est déjà le 11.
        Carbon::setTestNow(Carbon::parse('2026-07-10 23:30:00', 'UTC'));
        // Une page ouverte avant T-69 envoie encore une date et une remarque : ignorées.
        $this->agreements('POST', '', $this->body() + ['signed_on' => '2020-01-01', 'remark' => 'Ancienne page'])->assertCreated();
        $agreement = PartnershipAgreement::query()->sole();
        self::assertSame(['2026-07-11', null], [$agreement->signed_on->toDateString(), $agreement->remark]);
    }

    public function test_decocher_ne_touche_pas_une_convention_recochee_entre_temps(): void
    {
        $id = $this->sign();
        $this->agreements('DELETE', "/{$id}")->assertNoContent();
        $again = $this->sign(null, $this->direction);
        $this->agreements('DELETE', "/{$id}")->assertNotFound();
        self::assertSame($again, PartnershipAgreement::query()->sole()->id);
        self::assertSame(1, $this->audits(AuditAction::AgreementDeleted));
    }

    public function test_ancienne_convention_gardee_et_decochable(): void
    {
        $old = PartnershipAgreement::query()->forceCreate(['event_id' => $this->ref->e1->id, 'company_id' => $this->ref->x->id,
            'signed_on' => '2026-12-14', 'remark' => 'Remarque fictive', 'revision' => 3, 'created_by_label' => 'Ancienne']);
        $this->agreements('POST', '', $this->body())->assertOk()->assertJsonPath('data.id', $old->id);
        self::assertSame(['2026-12-14', 'Remarque fictive'], [$old->refresh()->signed_on->toDateString(), $old->remark]);
        $this->agreements('DELETE', "/{$old->id}")->assertNoContent();
    }

    public function test_evenement_non_courant_ou_archive_en_lecture_seule(): void
    {
        $id = $this->sign();
        $this->agreements('POST', '', ['event_id' => $this->ref->e2->id, 'company_id' => $this->ref->x->id])->assertConflict()->assertJsonPath('code', 'event_not_current');

        DB::table('events')->where('id', $this->ref->e1->id)->update(['is_current' => false]);
        $this->agreements('GET')->assertOk()->assertJsonPath('event.id', $this->ref->e1->id)->assertJsonPath('event.editable', false)->assertJsonCount(1, 'data');
        $this->agreements('POST', '', $this->body($this->ref->y))->assertConflict();
        $this->agreements('DELETE', "/{$id}")->assertConflict()->assertJsonPath('code', 'event_not_current');

        DB::table('events')->where('id', $this->ref->e1->id)->update(['archived_at' => now()]);
        $this->agreements('DELETE', "/{$id}")->assertConflict()->assertJsonPath('code', 'event_archived');
        self::assertSame($id, PartnershipAgreement::query()->sole()->id);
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
        $id = $this->sign($this->ref->z);
        $this->ref->z->user->forceFill(['deactivated_at' => now()])->save();
        app(EventParticipationService::class)->removeCompany($this->ref->e1, $this->ref->z, $this->admin);

        $json = $this->agreements('GET')->assertOk()->json();
        self::assertSame([$id], array_column($json['data'], 'id'));
        self::assertNotContains($this->ref->z->id, array_column($json['companies'], 'id'));
        $this->agreements('DELETE', "/{$id}")->assertNoContent();
        $this->agreements('POST', '', $this->body($this->ref->z))->assertUnprocessable();
    }

    public function test_audit_de_la_case_cochee_puis_decochee(): void
    {
        $id = $this->sign();
        $this->agreements('DELETE', "/{$id}", [], $this->direction)->assertNoContent();

        $logs = AuditLog::query()->whereIn('action', [AuditAction::AgreementCreated, AuditAction::AgreementDeleted])->orderBy('id')->get();
        self::assertSame([AuditAction::AgreementCreated, AuditAction::AgreementDeleted], $logs->pluck('action')->all());
        self::assertSame(['2026-12-16', '2026-12-16'], [$logs[0]->new_values['date_signature'], $logs[1]->old_values['date_signature']]);
        self::assertSame('Convention de '.$this->ref->x->name, $logs[1]->subject_label);
        self::assertSame([$this->cme->id, $this->direction->id], $logs->pluck('user_id')->all());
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
        $this->sign();
        $count();
        $one = $count();
        $this->sign($this->ref->y);
        $this->sign($this->ref->z);
        self::assertSame($one, $count());
    }
}
