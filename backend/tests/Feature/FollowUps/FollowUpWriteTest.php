<?php

namespace Tests\Feature\FollowUps;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Evaluation;
use App\Models\Passage;
use App\Models\PassageFollowUp;
use App\Models\PassageFollowUpChange;
use App\Models\PassageFollowUpComment;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Écriture du suivi (T-44 ; plan v1.2, décisions 4, 5, 6, 12, 15 ; § 2.3) : statut, révision et 409, type final,
 * non-changement, commentaires, droits, audit sans texte, atomicité avec l'audit.
 */
class FollowUpWriteTest extends FollowUpTestCase
{
    private function snapshot(int $passageId): array
    {
        return [
            'follow_up' => PassageFollowUp::query()->whereKey($passageId)->first()?->only(['status', 'opportunity_type_id', 'revision']),
            'changes' => PassageFollowUpChange::query()->where('passage_id', $passageId)->count(),
            'audit' => AuditLog::query()->where('action', AuditAction::FollowUpStatusChanged)->count(),
            'evaluation' => DB::table('evaluations')->where('passage_id', $passageId)->first(),
        ];
    }

    public function test_transitions_dans_tous_les_sens_historique_audit_evaluation_intacte(): void
    {
        $p = $this->ref->p['p3']->id;
        $evaluation = DB::table('evaluations')->where('passage_id', $p)->first();

        foreach ([['concluant', $this->ref->emploi->id], ['abandonne', null], ['en_cours', null], ['concluant', $this->ref->stage->id]] as $i => [$status, $type]) {
            $this->setStatus($p, ['status' => $status, 'opportunity_type_id' => $type] + $this->current($p))
                ->assertOk()->assertJsonPath('data.status.value', $status)->assertJsonPath('data.revision', $i + 1);
        }
        self::assertSame(['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id, 'revision' => 4],
            PassageFollowUp::query()->find($p)->only(['status', 'opportunity_type_id', 'revision']));
        self::assertSame(4, PassageFollowUpChange::query()->where('passage_id', $p)->count());
        $audit = AuditLog::query()->where('action', AuditAction::FollowUpStatusChanged)->latest('id')->first();
        self::assertSame(['status' => 'en_cours', 'opportunity_type_id' => null], $audit->old_values);
        self::assertSame(['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id], $audit->new_values);
        // L'évaluation de l'entreprise n'est jamais modifiée.
        self::assertEquals($evaluation, DB::table('evaluations')->where('passage_id', $p)->first());
    }

    public function test_type_final_obligatoire_efface_et_type_inactif(): void
    {
        $p = $this->ref->p['p2']->id;
        $this->setStatus($p, ['status' => 'concluant'] + $this->current($p))->assertUnprocessable()->assertJsonValidationErrors('opportunity_type_id');
        $this->setStatus($p, ['status' => 'abandonne', 'opportunity_type_id' => $this->ref->stage->id] + $this->current($p))->assertUnprocessable();
        // Type fourni hors « Concluant » SANS changement de statut (déjà « En cours ») : même refus (revue du code, constat 6).
        $before = $this->snapshot($p);
        $this->setStatus($p, ['status' => 'en_cours', 'opportunity_type_id' => $this->ref->stage->id] + $this->current($p))->assertUnprocessable()->assertJsonValidationErrors('opportunity_type_id');
        self::assertEquals($before, $this->snapshot($p));
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => 999999] + $this->current($p))->assertUnprocessable();

        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $this->current($p))->assertOk();
        // Le type est désactivé ensuite : enregistrer SANS changement est accepté, sans écriture ni audit.
        $this->ref->stage->forceFill(['active' => false])->save();
        $before = $this->snapshot($p);
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $this->current($p))->assertOk();
        self::assertEquals($before, $this->snapshot($p));
        // Affiché et filtrable.
        $this->detail($p)->assertJsonPath('data.opportunity_type', ['id' => $this->ref->stage->id, 'label' => 'Stage fictif', 'active' => false]);
        self::assertSame([$p], $this->rowIds(['opportunity_type_ids' => [$this->ref->stage->id]]));
        // Le NOUVEL affecter est refusé.
        $this->setStatus($p, ['status' => 'en_cours'] + $this->current($p))->assertOk();
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $this->current($p))->assertUnprocessable();
        // Retour à « En cours » : type effacé.
        self::assertNull(PassageFollowUp::query()->find($p)->opportunity_type_id);
    }

    public function test_revision_perimee_aller_retour_et_type_seul_409_sans_ecriture(): void
    {
        $p = $this->ref->p['p1']->id;
        $a = $this->current($p); // A lit la révision 0, « En cours »
        $this->setStatus($p, ['status' => 'abandonne'] + $a)->assertOk(); // B : r1
        $this->setStatus($p, ['status' => 'en_cours'] + $this->current($p))->assertOk(); // B : r2, retour au même statut

        // A est refusé malgré le retour au statut qu'il avait vu.
        $before = $this->snapshot($p);
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $a)->assertStatus(409);
        self::assertEquals($before, $this->snapshot($p));

        // Type seul : A et B voient « Concluant / Stage » (même révision) ; B passe à Emploi ; A est refusé.
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $this->current($p))->assertOk();
        $seen = $this->current($p);
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->emploi->id] + $seen)->assertOk();
        $before = $this->snapshot($p);
        $this->setStatus($p, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $seen)->assertStatus(409);
        self::assertEquals($before, $this->snapshot($p));
    }

    public function test_annulation_apres_affichage_409_puis_reprise_volontaire(): void
    {
        $passage = $this->ref->p['p2'];
        $seen = $this->current($passage->id);
        self::assertSame(['expected_revision' => 0, 'expected_status' => 'en_cours'], $seen);

        // L'entreprise annule le passage après l'affichage (révision toujours 0).
        $passage->forceFill(['status' => Passage::CANCELLED, 'cancelled_at' => now(), 'cancelled_by' => $this->ref->x->user_id])->save();
        $this->setStatus($passage->id, ['status' => 'concluant', 'opportunity_type_id' => $this->ref->stage->id] + $seen)->assertStatus(409);
        self::assertNull(PassageFollowUp::query()->find($passage->id));
        self::assertSame(0, PassageFollowUpChange::query()->where('passage_id', $passage->id)->count());
        self::assertSame(0, AuditLog::query()->where('action', AuditAction::FollowUpStatusChanged)->count());

        // Après relecture (« Abandonné », révision 0), la reprise explicite réussit.
        $fresh = $this->current($passage->id);
        self::assertSame(['expected_revision' => 0, 'expected_status' => 'abandonne'], $fresh);
        $this->setStatus($passage->id, ['status' => 'en_cours'] + $fresh)->assertOk()->assertJsonPath('data.revision', 1);
    }

    public function test_champs_de_concurrence_absents_ou_mal_formes_422(): void
    {
        $p = $this->ref->p['p1']->id;
        foreach ([['status' => 'abandonne'], ['status' => 'abandonne', 'expected_revision' => 0], ['status' => 'abandonne', 'expected_status' => 'en_cours'],
            ['status' => 'abandonne', 'expected_revision' => -1, 'expected_status' => 'en_cours'], ['status' => 'abandonne', 'expected_revision' => 0, 'expected_status' => 'x'],
            ['status' => 'x', 'expected_revision' => 0, 'expected_status' => 'en_cours']] as $body) {
            $this->setStatus($p, $body)->assertUnprocessable();
        }
        $this->setStatus(999999, ['status' => 'abandonne', 'expected_revision' => 0, 'expected_status' => 'en_cours'])->assertNotFound();
        self::assertNull(PassageFollowUp::query()->find($p));
    }

    public function test_commentaires_droits_longueur_suppression_et_audit_sans_texte(): void
    {
        $p = $this->ref->p['p3']->id;
        $other = User::factory()->withRole(Role::Cme)->create();
        $secret = 'Texte témoin fictif à ne jamais journaliser';
        $this->app['auth']->forgetGuards();
        $id = $this->actingAs($this->cme, 'web')->postJson("/api/v1/follow-ups/{$p}/comments", ['body' => "  {$secret}  "])
            ->assertCreated()->assertJsonPath('data.body', $secret)->assertJsonPath('data.mine', true)->json('data.id');

        $this->app['auth']->forgetGuards();
        $this->actingAs($this->cme, 'web')->postJson("/api/v1/follow-ups/{$p}/comments", ['body' => '   '])->assertUnprocessable();
        $this->actingAs($this->cme, 'web')->postJson("/api/v1/follow-ups/{$p}/comments", ['body' => str_repeat('é', 2001)])->assertUnprocessable();
        $this->actingAs($this->cme, 'web')->postJson("/api/v1/follow-ups/{$p}/comments", ['body' => str_repeat('é', 2000)])->assertCreated();

        // Un autre membre CME ne corrige ni ne supprime ; la Direction n'écrit jamais.
        $this->app['auth']->forgetGuards();
        $this->actingAs($other, 'web')->patchJson("/api/v1/follow-ups/{$p}/comments/{$id}", ['body' => 'x'])->assertForbidden();
        $this->actingAs($other, 'web')->deleteJson("/api/v1/follow-ups/{$p}/comments/{$id}")->assertForbidden();
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->direction, 'web')->postJson("/api/v1/follow-ups/{$p}/comments", ['body' => 'x'])->assertForbidden();
        // Commentaire d'un autre passage : 404.
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->cme, 'web')->patchJson("/api/v1/follow-ups/{$this->ref->p['p1']->id}/comments/{$id}", ['body' => 'x'])->assertNotFound();

        // L'auteur corrige (« corrigé ») ; l'administrateur supprime définitivement.
        $this->actingAs($this->cme, 'web')->patchJson("/api/v1/follow-ups/{$p}/comments/{$id}", ['body' => 'Corrigé fictif'])->assertOk();
        self::assertNotNull(PassageFollowUpComment::query()->find($id)->edited_at);
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->admin, 'web')->deleteJson("/api/v1/follow-ups/{$p}/comments/{$id}")->assertNoContent();
        self::assertNull(PassageFollowUpComment::query()->find($id));
        // Correction après suppression : 404, sans audit de correction supplémentaire.
        $updates = AuditLog::query()->where('action', AuditAction::FollowUpCommentUpdated)->count();
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->cme, 'web')->patchJson("/api/v1/follow-ups/{$p}/comments/{$id}", ['body' => 'Trop tard'])->assertNotFound();
        self::assertSame($updates, AuditLog::query()->where('action', AuditAction::FollowUpCommentUpdated)->count());

        // Audit : ajout, correction, suppression journalisés ; le texte n'apparaît NULLE PART dans le journal.
        self::assertSame(2, AuditLog::query()->where('action', AuditAction::FollowUpCommentAdded)->count());
        self::assertSame(1, $updates);
        self::assertSame(1, AuditLog::query()->where('action', AuditAction::FollowUpCommentDeleted)->count());
        // Encodage SANS échappement Unicode : sinon « é » devient \u00e9 et la recherche ne trouverait jamais rien.
        $all = json_encode(DB::table('audit_logs')->get(), JSON_UNESCAPED_UNICODE);
        self::assertStringNotContainsString('témoin fictif', (string) $all);
        self::assertStringNotContainsString('Corrigé fictif', (string) $all);
    }

    public function test_panne_d_audit_annule_ajout_correction_suppression(): void
    {
        $p = $this->ref->p['p3']->id;
        $comment = PassageFollowUpComment::query()->forceCreate(['passage_id' => $p, 'user_id' => $this->cme->id, 'author_label' => 'Cme Fictive', 'body' => 'Avant']);
        $this->withoutExceptionHandling();
        $this->app->instance(AuditLogger::class, new class extends AuditLogger
        {
            public function record(AuditAction $action, ?Model $subject = null, array $old = [], array $new = [], ?User $actor = null, bool $visitor = false): AuditLog
            {
                throw new RuntimeException('Panne d’audit simulée.');
            }
        });

        foreach ([
            fn () => $this->actingAs($this->cme, 'web')->postJson("/api/v1/follow-ups/{$p}/comments", ['body' => 'Nouveau']),
            fn () => $this->actingAs($this->cme, 'web')->patchJson("/api/v1/follow-ups/{$p}/comments/{$comment->id}", ['body' => 'Après']),
            fn () => $this->actingAs($this->cme, 'web')->deleteJson("/api/v1/follow-ups/{$p}/comments/{$comment->id}"),
            fn () => $this->setStatus($p, ['status' => 'abandonne', 'expected_revision' => 0, 'expected_status' => 'en_cours']),
        ] as $call) {
            try {
                $call();
                self::fail('La panne d’audit aurait dû remonter.');
            } catch (RuntimeException $e) {
                self::assertSame('Panne d’audit simulée.', $e->getMessage());
            }
        }
        self::assertSame(['Avant'], PassageFollowUpComment::query()->where('passage_id', $p)->pluck('body')->all());
        self::assertNull(PassageFollowUpComment::query()->find($comment->id)->edited_at);
        self::assertNull(PassageFollowUp::query()->find($p));
        self::assertSame(0, PassageFollowUpChange::query()->count());
        self::assertSame(Evaluation::CONSIDERING, DB::table('evaluations')->where('passage_id', $p)->value('outcome'));
    }
}
