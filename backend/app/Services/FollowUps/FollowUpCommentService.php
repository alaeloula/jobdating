<?php

namespace App\Services\FollowUps;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Models\Passage;
use App\Models\PassageFollowUpComment;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Commentaires de l'équipe CME sur un passage (T-44 ; plan v1.2, décisions 6 et 12 ; DECISIONS 20/11 ; V3).
 *
 * Chaque mutation et son audit sont dans UNE transaction (une panne d'audit annule la mutation). Correction et
 * suppression : le commentaire est relu SOUS VERROU, rattaché au passage (sinon 404), son auteur ou un
 * administrateur (sinon 403), son existence vérifiée dans la transaction (déjà supprimé : 404, sans audit).
 * Suppression définitive. Le TEXTE n'est jamais transmis au journal d'audit (seulement passage et numéro).
 */
final class FollowUpCommentService
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function add(int $passageId, string $body, User $actor): PassageFollowUpComment
    {
        return DB::transaction(function () use ($passageId, $body, $actor): PassageFollowUpComment {
            Passage::query()->findOrFail($passageId);
            $comment = PassageFollowUpComment::query()->forceCreate([
                'passage_id' => $passageId,
                'user_id' => $actor->id,
                'author_label' => self::authorLabel($actor),
                'body' => $body,
            ]);
            $this->audit->record(AuditAction::FollowUpCommentAdded, $comment, new: ['passage_id' => $passageId], actor: $actor);

            return $comment;
        });
    }

    public function update(int $passageId, int $commentId, string $body, User $actor): PassageFollowUpComment
    {
        return DB::transaction(function () use ($passageId, $commentId, $body, $actor): PassageFollowUpComment {
            $comment = $this->lockedFor($passageId, $commentId, $actor);
            if ($comment->body === $body) {
                return $comment; // aucun changement : ni « corrigé », ni audit
            }
            $comment->forceFill(['body' => $body, 'edited_at' => now()])->save();
            $this->audit->record(AuditAction::FollowUpCommentUpdated, $comment, new: ['passage_id' => $passageId], actor: $actor);

            return $comment;
        });
    }

    public function delete(int $passageId, int $commentId, User $actor): void
    {
        DB::transaction(function () use ($passageId, $commentId, $actor): void {
            $comment = $this->lockedFor($passageId, $commentId, $actor);
            $label = $comment->auditLabel();
            $comment->delete();
            // L'élément n'existe plus : l'audit garde son numéro et son passage, jamais son texte.
            $this->audit->record(AuditAction::FollowUpCommentDeleted, old: ['comment' => $label, 'passage_id' => $passageId], actor: $actor);
        });
    }

    /** Commentaire du passage, relu sous verrou, modifiable par cet acteur ; sinon 404 ou 403. */
    private function lockedFor(int $passageId, int $commentId, User $actor): PassageFollowUpComment
    {
        $comment = PassageFollowUpComment::query()->whereKey($commentId)->where('passage_id', $passageId)->lockForUpdate()->first();
        if ($comment === null) {
            throw new NotFoundHttpException('Commentaire introuvable.');
        }
        if ($comment->user_id !== $actor->id && ! $actor->hasRole(Role::Administrateur->value)) {
            throw new HttpException(403, 'Seul l’auteur du commentaire ou un administrateur peut le modifier.');
        }

        return $comment;
    }

    public static function authorLabel(User $user): string
    {
        $name = trim($user->first_name.' '.$user->last_name);

        return $name !== '' ? $name : (string) ($user->username ?? $user->email ?? 'Compte n° '.$user->id);
    }
}
