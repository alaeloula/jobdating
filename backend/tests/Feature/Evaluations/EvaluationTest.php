<?php

namespace Tests\Feature\Evaluations;

use App\Contracts\TagUsage;
use App\Enums\AuditAction;
use App\Enums\EvaluationTagType;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\EvaluationSave;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role as SpatieRole;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/**
 * Grille d'évaluation avec sauvegarde automatique (ENT-05, RG-EVA-01 à 15, RG-PAS-11 ; plan T-31 v1.2, § 4).
 * Données fictives uniquement. Jour J figé : 15/12/2026, heure du Maroc.
 */
class EvaluationTest extends TestCase
{
    use RefreshDatabase;

    private const DAY = '2026-12-15';

    private int $sequence = 0;

    private Event $event;

    private Company $company;

    private Learner $learner;

    private Passage $passage;

    private SchoolClass $class;

    /** @var array<string, OpportunityType> */
    private array $opp = [];

    /** @var array<string, EvaluationTag> */
    private array $tag = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->at('10:00:00');
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->withHeader('Origin', 'http://localhost');

        $this->class = SchoolClass::query()->create(['name' => 'CLASSE-A', 'filiere_id' => Filiere::query()->create(['code' => 'JAV', 'label' => 'JAVA'])->id]);
        $this->event = Event::query()->forceCreate(['name' => 'JobDating', 'school_year' => Event::schoolYearFor(self::DAY), 'date' => self::DAY, 'location' => 'Campus Fictif', 'is_current' => true]);
        $this->company = $this->company('Entreprise Fictive');
        $this->learner = $this->learner();
        $this->passage = $this->passage();

        foreach (['stage' => 'Stage fictif', 'emploi' => 'Emploi fictif', 'autre' => 'Autre fictive'] as $key => $label) {
            // « Autre » reconnue par sa clé fixe (T-65), jamais par son libellé.
            $this->opp[$key] = OpportunityType::query()->forceCreate(['label' => $label, 'position' => count($this->opp) + 1,
                'seed_key' => $key === 'autre' ? OpportunityType::OTHER_KEY : null]);
        }
        foreach (['bases' => EvaluationTagType::Strength, 'curieux' => EvaluationTagType::Strength, 'cv' => EvaluationTagType::Improvement] as $key => $type) {
            $this->tag[$key] = EvaluationTag::query()->create(['label' => "Étiquette {$key}", 'type' => $type, 'position' => count($this->tag) + 1]);
        }
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    // ---------------------------------------------------------------- Outils

    private function at(string $time, string $day = self::DAY): void
    {
        Carbon::setTestNow(Carbon::parse("{$day} {$time}", Event::TIMEZONE));
    }

    private function company(string $name, bool $join = true): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "entreprise-{$n}"]);
        $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
        if ($join) {
            EventCompany::query()->create(['event_id' => $this->event->id, 'company_id' => $company->id]);
        }

        return $company;
    }

    private function learner(): Learner
    {
        $n = ++$this->sequence;
        $account = User::factory()->withRole(Role::Apprenant)->create(['first_name' => "Prénom{$n}", 'last_name' => "Nom{$n}", 'email' => "apprenant{$n}@example.test"]);
        $learner = Learner::query()->forceCreate([
            'user_id' => $account->id, 'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => Campus::query()->firstOrCreate(['name' => 'Campus Fictif'])->id,
            'promotion_id' => Promotion::query()->firstOrCreate(['label' => 'Promotion Fictive'])->id, 'class_id' => $this->class->id,
        ]);
        EventLearner::query()->create(['event_id' => $this->event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);

        return $learner;
    }

    private function passage(?Company $company = null, string $status = Passage::TO_EVALUATE, ?Learner $learner = null): Passage
    {
        $company ??= $this->company;
        $passage = new Passage;
        $passage->forceFill([
            'event_id' => $this->event->id, 'company_id' => $company->id, 'learner_id' => ($learner ?? $this->learner)->id,
            'started_at' => now(), 'status' => $status, 'created_by' => $company->user_id,
        ])->save();

        return $passage;
    }

    private function recruiter(?Company $company = null, string $name = 'Recruteur Fictif'): CompanyRecruiter
    {
        $r = new CompanyRecruiter;
        $r->forceFill(['company_id' => ($company ?? $this->company)->id, 'name' => $name, 'email' => Str::slug($name).'@example.test', 'phone' => '0600000000'])->save();

        return $r;
    }

    private function as(?Company $company = null): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs(($company ?? $this->company)->user, 'web');
    }

    /** @param array<string, mixed> $changes */
    private function save(array $changes, ?string $saveId = null, ?Passage $passage = null, ?Company $company = null): TestResponse
    {
        return $this->as($company)->patchJson('/api/v1/me/passages/'.($passage ?? $this->passage)->id.'/evaluation', $changes + ['save_id' => $saveId ?? (string) Str::uuid()]);
    }

    private function evaluation(?Passage $passage = null): ?Evaluation
    {
        return Evaluation::query()->where('passage_id', ($passage ?? $this->passage)->id)->first();
    }

    private function traces(): int
    {
        return AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->count();
    }

    // ---------------------------------------------------------------- Rubriques

    public function test_chaque_rubrique_est_enregistree_et_projetee(): void
    {
        $recruiter = $this->recruiter();
        $this->save([
            'outcome' => 'retenu', 'level_technical' => 3, 'level_communication' => 4, 'level_motivation' => 2, 'level_fit' => 1,
            'comment' => '  À recontacter.  ', 'opportunity_id' => $this->opp['emploi']->id,
            'strength_ids' => [$this->tag['curieux']->id, $this->tag['bases']->id], 'improvement_ids' => [$this->tag['cv']->id],
            'followup_requested' => true, 'recruiter_id' => $recruiter->id,
        ])->assertOk()
            ->assertJsonPath('replayed', false)
            ->assertJsonPath('data.outcome', 'retenu')
            ->assertJsonPath('data.level_technical', 3)
            ->assertJsonPath('data.comment', 'À recontacter.')
            ->assertJsonPath('data.opportunity.label', 'Emploi fictif')
            ->assertJsonPath('data.opportunity.is_other', false)
            ->assertJsonPath('data.opportunity_other', null)
            // Compatibilité d'une grille ouverte avant T-65 (plan § 2.5) : 0 ou 1 élément.
            ->assertJsonPath('data.opportunities', [['id' => $this->opp['emploi']->id, 'label' => 'Emploi fictif', 'active' => true]])
            ->assertJsonPath('data.strengths.0.label', 'Étiquette bases')
            ->assertJsonPath('data.improvements.0.active', true)
            ->assertJsonPath('data.recruiter.name', 'Recruteur Fictif')
            ->assertJsonMissingPath('data.updated_by');

        $this->as()->getJson("/api/v1/me/passages/{$this->passage->id}")->assertOk()
            ->assertJsonPath('data.evaluation.outcome', 'retenu')
            ->assertJsonPath('data.evaluation.followup_requested', true);
        $this->assertSame($recruiter->id, $this->company->fresh()?->last_recruiter_id);
        $this->assertSame(1, $this->traces());
    }

    public function test_evaluation_creee_a_la_premiere_sauvegarde_et_unique(): void
    {
        $this->as()->getJson("/api/v1/me/passages/{$this->passage->id}")->assertJsonPath('data.evaluation', null);
        $this->save(['level_fit' => 2])->assertOk();
        $this->save(['level_fit' => 3])->assertOk();
        $this->assertSame(1, Evaluation::query()->count());
        $this->assertSame(3, $this->evaluation()?->level_fit);
    }

    public function test_sauvegarde_sans_changement_ne_cree_rien_ni_trace(): void
    {
        $this->save(['outcome' => null, 'comment' => '   '])->assertOk()->assertJsonPath('data', null);
        $this->assertNull($this->evaluation());
        $this->assertSame(0, $this->traces());
        $this->assertSame(1, EvaluationSave::query()->count());
    }

    public function test_rubriques_independantes_et_retrait(): void
    {
        $this->save(['strength_ids' => [$this->tag['bases']->id], 'improvement_ids' => [$this->tag['cv']->id], 'outcome' => 'a_l_etude', 'level_technical' => 2]);
        $this->save(['strength_ids' => [$this->tag['curieux']->id]]);
        $this->save(['comment' => 'Texte']);
        $this->save(['outcome' => null, 'level_technical' => null])->assertOk();

        $e = $this->evaluation();
        $this->assertNull($e?->outcome);
        $this->assertNull($e?->level_technical);
        $this->assertSame('Texte', $e?->comment);
        $this->assertEqualsCanonicalizing([$this->tag['curieux']->id, $this->tag['cv']->id], $e?->tags()->pluck('evaluation_tags_ref.id')->all());
    }

    // ---------------------------------------------------------------- Effets automatiques et refus (décisions 7, 8, 11)

    public function test_opportunites_videes_si_non_retenu_ou_suite_retiree(): void
    {
        $this->save(['outcome' => 'retenu', 'opportunity_id' => $this->opp['autre']->id, 'opportunity_other' => 'Mission fictive']);
        $this->save(['outcome' => 'non_retenu'])->assertOk()->assertJsonPath('data.opportunity', null)->assertJsonPath('data.opportunity_other', null);
        $this->save(['outcome' => 'a_l_etude', 'opportunity_id' => $this->opp['emploi']->id]);
        $this->save(['outcome' => null])->assertOk()->assertJsonPath('data.opportunity', null)->assertJsonPath('data.opportunities', []);

        $log = AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->latest('id')->first();
        $this->assertSame('Emploi fictif', $log?->old_values['opportunity_id']);
    }

    public function test_opportunites_explicites_incompatibles_refusees_sans_rien_ecrire(): void
    {
        $this->save(['outcome' => 'non_retenu', 'opportunity_id' => $this->opp['stage']->id, 'comment' => 'Ok'])
            ->assertUnprocessable()->assertJsonValidationErrors('opportunity_id');
        $this->save(['opportunity_id' => $this->opp['stage']->id])->assertUnprocessable();
        $this->assertNull($this->evaluation());
        $this->assertSame(0, EvaluationSave::query()->count());
        $this->save(['outcome' => 'non_retenu', 'opportunity_id' => null])->assertOk();
    }

    public function test_entretien_complementaire_et_recruteur(): void
    {
        $recruiter = $this->recruiter();
        $this->save(['recruiter_id' => $recruiter->id])->assertUnprocessable()->assertJsonValidationErrors('recruiter_id');
        $this->save(['followup_requested' => true])->assertOk()->assertJsonPath('data.recruiter', null);
        $this->save(['recruiter_id' => $recruiter->id])->assertOk()->assertJsonPath('data.recruiter.id', $recruiter->id);
        $this->save(['followup_requested' => false])->assertOk()->assertJsonPath('data.recruiter', null);
        $this->save(['followup_requested' => false, 'recruiter_id' => null])->assertOk();
        // Préférence inchangée par la désactivation (décision 13).
        $this->assertSame($recruiter->id, $this->company->fresh()?->last_recruiter_id);
    }

    public function test_recruteur_d_une_autre_entreprise_meme_refus_qu_inexistant(): void
    {
        $other = $this->recruiter($this->company('Autre'));
        $this->save(['followup_requested' => true]);
        $a = $this->save(['recruiter_id' => $other->id])->assertUnprocessable()->json('errors');
        $b = $this->save(['recruiter_id' => 999999])->assertUnprocessable()->json('errors');
        $this->assertSame($a, $b);
    }

    public function test_preference_changee_seulement_par_un_choix(): void
    {
        $r1 = $this->recruiter(name: 'Recruteur Un');
        $r2 = $this->recruiter(name: 'Recruteur Deux');
        $this->save(['followup_requested' => true, 'recruiter_id' => $r1->id]);
        $p2 = $this->passage(learner: $this->learner());
        $this->save(['followup_requested' => true, 'recruiter_id' => $r2->id], passage: $p2);
        $this->save(['comment' => 'Modifié plus tard']);
        $this->assertSame($r2->id, $this->company->fresh()?->last_recruiter_id);
    }

    public function test_etiquettes_types_et_valeurs_desactivees(): void
    {
        $this->save(['strength_ids' => [$this->tag['cv']->id]])->assertUnprocessable()->assertJsonValidationErrors('strength_ids');
        $this->save(['strength_ids' => [$this->tag['bases']->id], 'opportunity_id' => null, 'outcome' => 'retenu'])->assertOk();
        $this->save(['opportunity_id' => $this->opp['stage']->id])->assertOk();

        $this->tag['bases']->forceFill(['active' => false])->save();
        $this->opp['stage']->forceFill(['active' => false])->save();
        // Déjà choisies : conservées et affichées désactivées ; on peut en ajouter d'autres.
        $this->save(['strength_ids' => [$this->tag['bases']->id, $this->tag['curieux']->id]])->assertOk()
            ->assertJsonPath('data.strengths.0.active', false);
        // Retirées puis réintroduites : refusées.
        // L'opportunité déjà enregistrée et désactivée reste valable tant qu'on ne la change pas.
        $this->save(['comment' => 'Toujours Stage'])->assertOk()->assertJsonPath('data.opportunity.active', false);
        $this->save(['strength_ids' => [$this->tag['curieux']->id], 'opportunity_id' => null])->assertOk();
        $this->save(['strength_ids' => [$this->tag['bases']->id]])->assertUnprocessable()->assertJsonValidationErrors('strength_ids');
        $this->save(['opportunity_id' => $this->opp['stage']->id])->assertUnprocessable()->assertJsonValidationErrors('opportunity_id');
    }

    // ---------------------------------------------------------------- Opportunité à choix unique (T-65)

    public function test_un_seul_choix_et_texte_autre(): void
    {
        $this->save(['outcome' => 'retenu', 'opportunity_id' => $this->opp['stage']->id])->assertOk();
        // Changer de choix REMPLACE l'opportunité.
        $this->save(['opportunity_id' => $this->opp['emploi']->id])->assertOk()->assertJsonPath('data.opportunity.label', 'Emploi fictif');
        $this->assertSame($this->opp['emploi']->id, $this->evaluation()?->opportunity_type_id);

        // « Autre » avec un texte nettoyé (espaces de bord), puis texte vidé par un envoi explicite.
        $this->save(['opportunity_id' => $this->opp['autre']->id, 'opportunity_other' => '  Mission fictive  '])->assertOk()
            ->assertJsonPath('data.opportunity.is_other', true)->assertJsonPath('data.opportunity_other', 'Mission fictive');
        $this->save(['opportunity_other' => '   '])->assertOk()->assertJsonPath('data.opportunity_other', null);
        $this->save(['opportunity_other' => 'Autre texte'])->assertOk()->assertJsonPath('data.opportunity_other', 'Autre texte');
        $this->save(['opportunity_other' => null])->assertOk()->assertJsonPath('data.opportunity_other', null);

        // « Autre » sans texte : accepté (facultatif).
        $this->save(['opportunity_other' => 'Texte'])->assertOk();
        $log = AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->latest('id')->firstOrFail();
        $this->assertSame('Texte', $log->new_values['opportunity_other']);
    }

    public function test_texte_autre_vide_au_changement_si_omis(): void
    {
        $this->save(['outcome' => 'retenu', 'opportunity_id' => $this->opp['autre']->id, 'opportunity_other' => 'Mission fictive'])->assertOk();
        // Texte OMIS et opportunité changée : vidé automatiquement.
        $this->save(['opportunity_id' => $this->opp['stage']->id])->assertOk()->assertJsonPath('data.opportunity_other', null);
        $this->assertNull($this->evaluation()?->opportunity_other);
        // Retour à « Autre » : l'ancien texte ne revient pas.
        $this->save(['opportunity_id' => $this->opp['autre']->id])->assertOk()->assertJsonPath('data.opportunity_other', null);
        // Opportunité retirée : texte vidé aussi.
        $this->save(['opportunity_other' => 'Encore'])->assertOk();
        $this->save(['opportunity_id' => null])->assertOk()->assertJsonPath('data.opportunity_other', null);
    }

    public function test_texte_non_vide_sans_autre_refuse_sans_rien_ecrire(): void
    {
        $this->save(['outcome' => 'retenu', 'opportunity_id' => $this->opp['stage']->id])->assertOk();
        $saves = EvaluationSave::query()->count();
        $traces = $this->traces();
        foreach ([
            ['opportunity_other' => 'Seul'],
            ['opportunity_id' => $this->opp['emploi']->id, 'opportunity_other' => 'Avec Emploi'],
            ['opportunity_id' => null, 'opportunity_other' => 'Sans opportunité'],
            ['outcome' => 'non_retenu', 'opportunity_id' => $this->opp['autre']->id, 'opportunity_other' => 'Suite incompatible'],
            ['outcome' => 'non_retenu', 'opportunity_other' => 'Texte avec non retenu', 'comment' => 'Ok'],
        ] as $body) {
            $this->save($body)->assertUnprocessable();
        }
        $this->save(['opportunity_other' => 'Seul'])->assertJsonValidationErrors('opportunity_other');
        $this->assertSame($this->opp['stage']->id, $this->evaluation()?->opportunity_type_id);
        $this->assertNull($this->evaluation()?->comment);
        $this->assertSame($saves, EvaluationSave::query()->count());
        $this->assertSame($traces, $this->traces());
    }

    public function test_texte_autre_150_caracteres_au_plus(): void
    {
        $this->save(['outcome' => 'retenu', 'opportunity_id' => $this->opp['autre']->id, 'opportunity_other' => str_repeat('é', 150)])->assertOk();
        $this->save(['opportunity_other' => str_repeat('é', 151)])->assertUnprocessable()->assertJsonValidationErrors('opportunity_other');
        $this->assertSame(150, mb_strlen((string) $this->evaluation()?->opportunity_other));
    }

    public function test_renvoi_avec_texte_autre_reconnu(): void
    {
        $this->save(['outcome' => 'retenu', 'opportunity_id' => $this->opp['autre']->id])->assertOk();
        $id = (string) Str::uuid();
        $this->save(['opportunity_other' => ' Mission '], $id)->assertOk();
        // Même charge normalisée (espaces de bord) : renvoi reconnu, rien de rejoué.
        $this->save(['opportunity_other' => 'Mission'], $id)->assertOk()->assertJsonPath('replayed', true);
        // Champ omis ≠ champ à null : autre contenu, refusé.
        $this->save(['opportunity_other' => null], $id)->assertUnprocessable()->assertJsonPath('code', 'save_id_conflict');
        $this->assertSame('Mission', $this->evaluation()?->opportunity_other);
    }

    public function test_ancien_format_refuse_avant_toute_ecriture(): void
    {
        $id = (string) Str::uuid();
        $this->save(['comment' => 'Avant', 'opportunity_ids' => [$this->opp['stage']->id]], $id)
            ->assertUnprocessable()->assertJsonPath('code', 'client_outdated')->assertJsonValidationErrors('opportunity_ids');
        $this->assertNull($this->evaluation());
        $this->assertSame(0, EvaluationSave::query()->count());
        // Un renvoi d'un identifiant DÉJÀ enregistré reçoit la même réponse, sans rien rejouer.
        $this->save(['comment' => 'Enregistré'], $id)->assertOk();
        $this->save(['comment' => 'Enregistré', 'opportunity_ids' => []], $id)->assertUnprocessable()->assertJsonPath('code', 'client_outdated');
        $this->assertSame('Enregistré', $this->evaluation()?->comment);
        $this->assertSame(1, $this->traces());
    }

    public function test_options_portent_is_other(): void
    {
        $data = $this->as()->getJson('/api/v1/me/evaluation-options')->assertOk()->json('data.opportunities');
        $this->assertSame([false, false, true], array_column($data, 'is_other'));
    }

    /** Revue du code, constat 4 : une étiquette ne peut pas être dans les deux rubriques. */
    public function test_meme_etiquette_dans_les_deux_rubriques_refusee_sans_rien_ecrire(): void
    {
        $cv = $this->tag['cv']->id;
        $this->save(['strength_ids' => [$cv], 'improvement_ids' => [$cv]])->assertUnprocessable();
        $this->save(['strength_ids' => [$this->tag['bases']->id], 'improvement_ids' => [$this->tag['bases']->id]])->assertUnprocessable();
        $this->assertNull($this->evaluation());
        $this->assertSame(0, EvaluationSave::query()->count());
        $this->assertSame(0, $this->traces());
        $this->assertSame(0, DB::table('evaluation_tags')->count());
    }

    public function test_valeur_desactivee_retiree_puis_absente(): void
    {
        $this->save(['improvement_ids' => [$this->tag['cv']->id]])->assertOk();
        $this->tag['cv']->forceFill(['active' => false])->save();
        $this->save(['improvement_ids' => []])->assertOk()->assertJsonPath('data.improvements', []);
        $this->as()->getJson('/api/v1/me/evaluation-options')->assertOk()->assertJsonPath('data.improvements', []);
    }

    public function test_validations_de_forme(): void
    {
        foreach ([['outcome' => 'peut-etre'], ['level_fit' => 5], ['level_fit' => 0], ['comment' => str_repeat('a', 2001)], ['strength_ids' => 'x'], []] as $body) {
            $this->save($body)->assertUnprocessable();
        }
        $this->as()->patchJson("/api/v1/me/passages/{$this->passage->id}/evaluation", ['comment' => 'x', 'save_id' => 'abc'])->assertUnprocessable();
        $this->assertSame(0, EvaluationSave::query()->count());
    }

    // ---------------------------------------------------------------- Renvois (décision 10)

    public function test_renvoi_identique_jamais_rejoue_apres_une_autre_session(): void
    {
        $id = (string) Str::uuid();
        $this->save(['level_technical' => 2], $id)->assertOk();
        $this->save(['level_technical' => 4])->assertOk();
        $this->save(['level_technical' => 2], $id)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('data.level_technical', 4);

        $this->assertSame(4, $this->evaluation()?->level_technical);
        $this->assertSame(2, $this->traces());
    }

    public function test_renvoi_d_une_sauvegarde_sans_changement_et_ordre_different(): void
    {
        $id = (string) Str::uuid();
        $this->save(['strength_ids' => [$this->tag['curieux']->id, $this->tag['bases']->id]], $id)->assertOk();
        $this->save(['strength_ids' => [$this->tag['bases']->id, $this->tag['curieux']->id]], $id)->assertOk()->assertJsonPath('replayed', true);
        $noop = (string) Str::uuid();
        $this->save(['outcome' => null], $noop)->assertOk();
        $this->save(['outcome' => null], $noop)->assertOk()->assertJsonPath('replayed', true);
        $this->assertSame(1, $this->traces());
    }

    public function test_identifiant_reutilise_ailleurs_ou_autre_contenu_refuse(): void
    {
        $id = (string) Str::uuid();
        $this->save(['comment' => 'Premier'], $id)->assertOk();
        $other = $this->passage(learner: $this->learner());
        $this->save(['comment' => 'Premier'], $id, $other)->assertUnprocessable()->assertJsonValidationErrors('save_id')->assertJsonPath('code', 'save_id_conflict');
        $this->save(['comment' => 'Autre'], $id)->assertUnprocessable()->assertJsonValidationErrors('save_id')->assertJsonPath('code', 'save_id_conflict');

        $this->assertNull($this->evaluation($other));
        $this->assertSame('Premier', $this->evaluation()?->comment);
        $this->assertSame(1, EvaluationSave::query()->count());
        $this->assertSame(1, $this->traces());
    }

    public function test_meme_identifiant_pour_deux_comptes_independants(): void
    {
        $other = $this->company('Autre');
        $p2 = $this->passage($other);
        $id = (string) Str::uuid();
        $this->save(['comment' => 'A'], $id)->assertOk();
        $this->save(['comment' => 'B'], $id, $p2, $other)->assertOk()->assertJsonPath('replayed', false);
    }

    // ---------------------------------------------------------------- Droits et fermeture

    public function test_hors_perimetre_404_identique(): void
    {
        $other = $this->company('Autre');
        $foreign = $this->passage($other);
        $bodies = [
            $this->save(['comment' => 'x'], passage: $foreign)->assertNotFound()->json(),
            $this->as()->patchJson('/api/v1/me/passages/999999/evaluation', ['comment' => 'x', 'save_id' => (string) Str::uuid()])->assertNotFound()->json(),
        ];
        $this->assertCount(1, array_unique(array_map('json_encode', $bodies)));
        $this->assertNull($this->evaluation($foreign));
    }

    public function test_autres_roles_et_permission_retiree(): void
    {
        foreach ([Role::Administrateur, Role::Cme, Role::Direction, Role::Apprenant] as $role) {
            $this->app['auth']->forgetGuards();
            $this->actingAs(User::factory()->withRole($role)->create(), 'web')
                ->patchJson("/api/v1/me/passages/{$this->passage->id}/evaluation", ['comment' => 'x', 'save_id' => (string) Str::uuid()])->assertForbidden();
        }
        SpatieRole::findByName(Role::Entreprise->value, 'web')->revokePermissionTo(Permission::EvaluationsUpdate->value);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $this->save(['comment' => 'x'])->assertForbidden();
        $this->as()->getJson('/api/v1/me/evaluation-options')->assertForbidden();
        $this->assertNull($this->evaluation());
    }

    public function test_fermetures(): void
    {
        $this->save(['comment' => 'x'], passage: $this->passage(status: Passage::CANCELLED))->assertStatus(409)->assertJsonPath('code', 'passage_cancelled');
        $this->at('00:00:00', '2026-12-16');
        $this->save(['comment' => 'x'])->assertStatus(409)->assertJsonPath('code', 'passage_closed');
        $this->save(['comment' => 'x'], passage: $this->passage(status: Passage::EVALUATED))->assertStatus(409)->assertJsonPath('code', 'passage_closed');
        $this->assertSame(0, Evaluation::query()->count());
        $this->as()->getJson("/api/v1/me/passages/{$this->passage->id}")->assertOk();
        $this->assertSame(0, EvaluationSave::query()->count());
    }

    // ---------------------------------------------------------------- Modifier l'évaluation (T-32)

    public function test_modifier_un_passage_evalue_le_jour_j(): void
    {
        $this->at('10:20:00');
        $this->as()->postJson("/api/v1/me/passages/{$this->passage->id}/finish")->assertOk();
        $this->save(['outcome' => 'a_l_etude', 'comment' => 'Avant'])->assertOk();
        $before = $this->passage->fresh();
        $this->assertNotNull($before?->ended_at);
        $traces = $this->traces();

        $this->at('11:45:00');
        $this->save([
            'outcome' => 'retenu', 'comment' => 'Après', 'status' => Passage::TO_EVALUATE, 'ended_at' => null,
            'started_at' => '2026-12-15 08:00:00', 'learner_id' => $this->learner()->id, 'company_id' => $this->company('Autre')->id,
        ])->assertOk()->assertJsonPath('data.outcome', 'retenu')->assertJsonPath('data.comment', 'Après');

        $after = $this->passage->fresh();
        $this->assertSame(
            [$before->status, $before->started_at->toIso8601String(), $before->ended_at?->toIso8601String(), $before->learner_id, $before->company_id, $before->event_id],
            [$after?->status, $after?->started_at->toIso8601String(), $after?->ended_at?->toIso8601String(), $after?->learner_id, $after?->company_id, $after?->event_id],
        );
        $this->assertSame(Passage::EVALUATED, $after?->status);
        $this->assertSame(1, Passage::query()->count());
        $this->assertSame(1, Evaluation::query()->count());

        $this->assertSame($traces + 1, $this->traces());
        $log = AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->latest('id')->firstOrFail();
        $this->assertSame(['À l’étude', 'Avant'], [$log->old_values['outcome'] ?? null, $log->old_values['comment'] ?? null]);
        $this->assertSame(['Adéquat', 'Après'], [$log->new_values['outcome'] ?? null, $log->new_values['comment'] ?? null]);

        $this->as()->getJson("/api/v1/me/passages/{$this->passage->id}")->assertOk()
            ->assertJsonPath('data.status', Passage::EVALUATED)->assertJsonPath('data.evaluation.outcome', 'retenu');
    }

    public function test_modifier_sans_changement_ou_renvoi_sans_nouvelle_trace(): void
    {
        $evaluated = $this->passage(status: Passage::EVALUATED);
        $id = (string) Str::uuid();
        $this->save(['level_fit' => 2], $id, $evaluated)->assertOk();
        $traces = $this->traces();

        $this->save(['level_fit' => 2], $id, $evaluated)->assertOk();
        $this->save(['level_fit' => 2], passage: $evaluated)->assertOk();
        $this->assertSame($traces, $this->traces());
        $this->assertSame(2, $this->evaluation($evaluated)?->level_fit);
    }

    // ---------------------------------------------------------------- Journal

    public function test_journal_libelles_et_ordre_sans_fausse_modification(): void
    {
        $this->save(['outcome' => 'retenu', 'level_communication' => 3, 'strength_ids' => [$this->tag['curieux']->id, $this->tag['bases']->id]]);
        $log = AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->sole();
        $this->assertSame('passages', $log->category->value);
        $this->assertSame('Adéquat', $log->new_values['outcome']);
        $this->assertSame('3 – Claire et structurée', $log->new_values['level_communication']);
        $this->assertSame(['Étiquette bases', 'Étiquette curieux'], $log->new_values['strength_ids']);
        $this->assertNull($log->old_values['outcome']);

        $this->save(['strength_ids' => [$this->tag['bases']->id, $this->tag['curieux']->id]])->assertOk();
        $this->assertSame(1, $this->traces());
    }

    // ---------------------------------------------------------------- Options et recruteurs

    public function test_options_actives_dans_l_ordre_et_recruteurs_de_l_entreprise(): void
    {
        $this->opp['stage']->forceFill(['active' => false])->save();
        $mine = $this->recruiter();
        $this->recruiter($this->company('Autre'), 'Recruteur Etranger');
        $this->company->forceFill(['last_recruiter_id' => $mine->id])->save();

        $data = $this->as()->getJson('/api/v1/me/evaluation-options')->assertOk()->json('data');
        $this->assertSame(['Emploi fictif', 'Autre fictive'], array_column($data['opportunities'], 'label'));
        $this->assertSame(['Étiquette bases', 'Étiquette curieux'], array_column($data['strengths'], 'label'));
        $this->assertSame([$mine->id], array_column($data['recruiters'], 'id'));
        $this->assertSame($mine->id, $data['last_recruiter_id']);

        $outside = $this->company('Hors événement', join: false);
        $this->as($outside)->getJson('/api/v1/me/evaluation-options')->assertNotFound();
    }

    public function test_ajout_de_recruteur(): void
    {
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => ' Sara Fictive ', 'email' => ' Sara.Fictive@Example.TEST ', 'phone' => '0611111111', 'company_id' => 999])
            ->assertCreated()->assertJsonPath('data.email', 'sara.fictive@example.test')->assertJsonPath('data.job_title', null);
        $this->assertSame($this->company->id, CompanyRecruiter::query()->sole()->company_id);
        $this->assertSame(1, AuditLog::query()->where('action', AuditAction::CompanyRecruiterAdded->value)->count());

        $existing = CompanyRecruiter::query()->sole();
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => 'Autre nom', 'email' => 'SARA.fictive@example.test', 'phone' => '0622222222'])
            ->assertUnprocessable()->assertJsonPath('code', 'recruiter_exists')->assertJsonPath('recruiter.id', $existing->id);

        $other = $this->company('Autre');
        $this->as($other)->postJson('/api/v1/me/recruiters', ['name' => 'Sara', 'email' => 'sara.fictive@example.test', 'phone' => '0633333333'])->assertCreated();

        foreach ([['email' => 'pas-un-email'], ['name' => str_repeat('n', 151)], ['phone' => str_repeat('0', 31)]] as $bad) {
            $this->as()->postJson('/api/v1/me/recruiters', $bad + ['name' => 'X', 'email' => 'x@example.test', 'phone' => '06'])->assertUnprocessable();
        }
        $this->assertSame(2, CompanyRecruiter::query()->count());
    }

    /** T-67 : chaque information suffit, seule ; aucune ne donne aucun recruteur. */
    public function test_recruteur_avec_une_seule_information(): void
    {
        $alone = ['name' => 'Sara Fictive', 'email' => 'seul@example.test', 'phone' => '0611111111', 'job_title' => 'Responsable RH'];
        foreach ($alone as $field => $value) {
            $this->as()->postJson('/api/v1/me/recruiters', [$field => $value])->assertCreated()
                ->assertJsonPath('data', array_merge(['id' => CompanyRecruiter::query()->max('id'), 'name' => null, 'email' => null, 'phone' => null, 'job_title' => null], [$field => $value]));
        }
        foreach ([[], ['name' => '', 'email' => null], ['name' => '   ', 'phone' => ' ', 'job_title' => '']] as $empty) {
            $this->as()->postJson('/api/v1/me/recruiters', $empty)->assertUnprocessable()
                ->assertJsonPath('errors', ['recruiter' => ['Remplissez au moins une information.']]);
        }
        $this->assertSame(4, CompanyRecruiter::query()->count());
        // Journal des ajouts : jamais un recruteur sans texte (revue du code T-67, constat 7).
        $this->assertSame(array_values($alone), AuditLog::query()->where('action', AuditAction::CompanyRecruiterAdded->value)->orderBy('id')->get()->map(fn (AuditLog $log) => $log->new_values['recruteur'] ?? null)->all());

        // Liste triée sur le nom AFFICHÉ (nom, sinon e-mail, téléphone, fonction).
        $names = array_map(fn (array $r) => $r['name'] ?? $r['email'] ?? $r['phone'] ?? $r['job_title'], $this->as()->getJson('/api/v1/me/evaluation-options')->json('data.recruiters'));
        $this->assertSame(['0611111111', 'Responsable RH', 'Sara Fictive', 'seul@example.test'], $names);

        // Journal de l'évaluation : jamais un recruteur sans texte.
        $phoneOnly = CompanyRecruiter::query()->where('phone', '0611111111')->sole();
        $this->save(['followup_requested' => true, 'recruiter_id' => $phoneOnly->id])->assertOk()->assertJsonPath('data.recruiter.phone', '0611111111');
        $this->assertSame('0611111111', AuditLog::query()->where('action', AuditAction::EvaluationUpdated->value)->latest('id')->firstOrFail()->new_values['recruiter_id'] ?? null);
    }

    /** T-67 : sans e-mail, seul un recruteur aux quatre informations IDENTIQUES est repris (double clic). */
    public function test_doublon_de_recruteur_sans_email(): void
    {
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => 'Sara Fictive', 'phone' => '0611111111'])->assertCreated();
        $first = CompanyRecruiter::query()->sole();
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => ' Sara Fictive ', 'phone' => '0611111111', 'email' => ''])
            ->assertUnprocessable()->assertJsonPath('code', 'recruiter_exists')->assertJsonPath('recruiter.id', $first->id);

        foreach ([['name' => 'Sara Fictive'], ['name' => 'Sara Fictive', 'phone' => '0622222222'], ['name' => 'sara fictive', 'phone' => '0611111111'],
            ['name' => 'Sara Fictive', 'phone' => '0611111111', 'job_title' => 'RH'], ['name' => 'Sara Fictive', 'phone' => '0611111111', 'email' => 'sara@example.test']] as $different) {
            $this->as()->postJson('/api/v1/me/recruiters', $different)->assertCreated();
        }
        // Un recruteur AVEC e-mail n'est pas repris pour un ajout sans e-mail.
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => 'Karim Fictif', 'email' => 'karim@example.test'])->assertCreated();
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => 'Karim Fictif'])->assertCreated();
        // Celui d'une autre entreprise n'est jamais repris.
        $this->as($this->company('Autre'))->postJson('/api/v1/me/recruiters', ['name' => 'Sara Fictive', 'phone' => '0611111111'])->assertCreated();
        $this->assertSame(9, CompanyRecruiter::query()->count());
    }

    public function test_ajout_de_recruteur_ferme_hors_jour_j_ou_hors_evenement(): void
    {
        $this->at('10:00:00', '2026-12-14');
        $this->as()->postJson('/api/v1/me/recruiters', ['name' => 'X', 'email' => 'x@example.test', 'phone' => '06'])->assertStatus(409)->assertJsonPath('code', 'passage_closed');
        $this->at('10:00:00');
        $outside = $this->company('Hors événement', join: false);
        $this->as($outside)->postJson('/api/v1/me/recruiters', ['name' => 'X', 'email' => 'x@example.test', 'phone' => '06'])->assertNotFound();
        $this->app['auth']->forgetGuards();
        $this->actingAs(User::factory()->withRole(Role::Administrateur)->create(), 'web')
            ->postJson('/api/v1/me/recruiters', ['name' => 'X', 'email' => 'x@example.test', 'phone' => '06'])->assertForbidden();
        $this->assertSame(0, CompanyRecruiter::query()->count());
        $this->assertSame(0, AuditLog::query()->where('action', AuditAction::CompanyRecruiterAdded->value)->count());
    }

    // ---------------------------------------------------------------- TagUsage et libellés

    public function test_tag_usage_reel_bloque_le_changement_de_type(): void
    {
        $this->assertFalse(app(TagUsage::class)->isUsed($this->tag['bases']));
        $this->save(['strength_ids' => [$this->tag['bases']->id]]);
        // Même sur un passage annulé ensuite : l'historique compte.
        $this->passage->forceFill(['status' => Passage::CANCELLED])->save();
        $this->assertTrue(app(TagUsage::class)->isUsed($this->tag['bases']));

        $this->app['auth']->forgetGuards();
        $this->actingAs(User::factory()->withRole(Role::Administrateur)->create(), 'web')
            ->patchJson("/api/v1/referentials/etiquettes/{$this->tag['bases']->id}", ['type' => 'a_ameliorer'])
            ->assertUnprocessable()->assertJsonValidationErrors('type');
    }

    public function test_libelles_fixes_conformes_au_cdc(): void
    {
        $this->assertSame(['retenu' => 'Adéquat', 'a_l_etude' => 'À l’étude', 'non_retenu' => 'Non adéquat'], Evaluation::OUTCOMES);
        // Tous les textes (miroir du test côté écran, `evaluation.test.tsx`, « Libellés fixes »).
        $this->assertSame([
            'level_technical' => ['Compétences techniques', [1 => 'Insuffisantes pour nos besoins', 2 => 'Bases à consolider', 3 => 'Opérationnel avec accompagnement', 4 => 'Autonome']],
            'level_communication' => ['Communication', [1 => 'Difficile à suivre', 2 => 'Correcte', 3 => 'Claire et structurée', 4 => 'Très convaincante']],
            'level_motivation' => ['Motivation pour l’entreprise', [1 => 'Faible', 2 => 'Moyenne', 3 => 'Réelle', 4 => 'Très forte, s’est renseigné sur l’entreprise']],
            'level_fit' => ['Adéquation au poste', [1 => 'Faible', 2 => 'Partielle', 3 => 'Bonne', 4 => 'Excellente']],
        ], Evaluation::CRITERIA);
    }
}
