<?php

namespace App\Services\Passages;

use App\Enums\AuditAction;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\PassageAttempt;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Events\EventRuleException;
use Carbon\CarbonInterface;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Démarrer, terminer et annuler un entretien (ENT-04, RG-PAS-01 à 12 ; plan T-30 v1.3, § 2.2).
 *
 * ORDRE UNIQUE DES VERROUS (aucun chemin inverse) : ligne `events` (partagé) → ligne `event_companies`
 * de l'entreprise (exclusif) → lignes `passage_attempts` (exclusif) → lignes `passages` (exclusif).
 * `finish` et `cancel` prennent seulement événement → passage. Les mutations T-14 gardent leur verrou
 * exclusif sur `events` : un démarrage relit donc toujours un état validé (protocole d'`EventUsage`).
 *
 * Contrôles : 404 (hors périmètre, réponse identique) → 422 / 409 (règles) → écriture. L'heure qui
 * décide du jour J et qui est enregistrée est prise APRÈS toutes les lectures qui peuvent attendre.
 * Les actions de l'administrateur (ADM-10) sont dans `PassageCorrectionService`, avec le même ordre.
 */
class PassageService
{
    private const ATTEMPTS = 3;

    /** Filet contre les doubles soumissions (RG-PAS-05, décision 3). */
    public const DUPLICATE_SECONDS = 10;

    public function __construct(private readonly AuditLogger $audit) {}

    /** Entreprise du compte ; 403 si le compte n'en a pas (comme la liste et la fiche). */
    public function companyOf(User $actor): Company
    {
        $company = Company::query()->where('user_id', $actor->getKey())->first();
        abort_if($company === null, 403);

        return $company;
    }

    /**
     * @return array{passage: Passage, created: bool}
     */
    public function start(User $actor, int $learnerId, string $attemptId, bool $newMeeting): array
    {
        $company = $this->companyOf($actor);
        $run = fn () => self::guarded(fn () => DB::transaction(
            fn () => $this->startLocked($actor, $company, $learnerId, $attemptId, $newMeeting),
            self::ATTEMPTS,
        ));

        try {
            return $run();
        } catch (UniqueConstraintViolationException) {
            // Garde-fou : la transaction perdante est entièrement annulée (aucun passage orphelin),
            // puis une NOUVELLE transaction retrouve la tentative validée (étape 4).
            return $run();
        }
    }

    /**
     * @return array{passage: Passage, created: bool}
     */
    private function startLocked(User $actor, Company $company, int $learnerId, string $attemptId, bool $newMeeting): array
    {
        // 1. Événement courant, verrou partagé.
        $event = Event::query()->current()->sharedLock()->first();
        abort_if($event === null, 404);
        if ($event->isArchived()) {
            throw PassageRuleException::closed();
        }

        // 2. Participation de l'entreprise, verrou exclusif : sérialise les démarrages de ce compte.
        $participation = EventCompany::query()->where('event_id', $event->id)->where('company_id', $company->id)
            ->lockForUpdate()->first();
        abort_if($participation === null, 404);

        // 3. Reprise d'une tentative déjà associée (lecture verrouillante : état validé le plus récent).
        $outcome = 'create';
        $target = null;
        $attempt = PassageAttempt::query()->where('user_id', $actor->getKey())->where('attempt_id', $attemptId)
            ->lockForUpdate()->first();
        if ($attempt !== null) {
            // Verrou seulement ; les refus viennent après le contrôle de l'inscription (étape 5).
            if ($attempt->event_id === $event->id && $attempt->learner_id === $learnerId) {
                $target = Passage::query()->whereKey($attempt->passage_id)->lockForUpdate()->firstOrFail();
            }
            $outcome = 'return';
        } elseif (! $newMeeting) {
            // 4. Filet des 10 s : heure PROVISOIRE, seulement pour chercher le candidat. Un passage dont l'administration
            // a changé l'apprenant n'est pas un double clic : il n'est jamais associé (T-43).
            $probe = now();
            $target = Passage::query()->counted()->where('created_by_admin', false)->whereNull('learner_changed_at')
                ->where('event_id', $event->id)->where('company_id', $company->id)->where('learner_id', $learnerId)
                ->where('started_at', '>=', $probe->copy()->subSeconds(self::DUPLICATE_SECONDS))
                ->orderByDesc('started_at')->orderByDesc('id')
                ->lockForUpdate()->first();
            if ($target !== null) {
                $outcome = 'associate';
            }
        }

        // 5. Apprenant participant (inscrit, non retiré, compte actif) : sinon même 404 qu'inexistant. PREMIÈRE lecture
        // simple de la transaction, donc après l'attente du passage : l'instantané qu'elle ouvre ne peut pas mêler le
        // nouveau commentaire d'une sauvegarde et ses anciennes étiquettes (contre-revue 1 de T-43, constat 6).
        abort_unless(Learner::query()->whereKey($learnerId)->participatingIn($event->id)->exists(), 404);
        if ($attempt !== null) {
            if ($target === null) {
                throw ValidationException::withMessages(['attempt_id' => 'Cette demande ne correspond pas à l’apprenant affiché : rechargez la fiche.']);
            }
            // Apprenant changé depuis par l'administration : jamais le passage d'un autre apprenant (T-43).
            self::assertLearner($target, $learnerId);
            if ($target->isCancelled()) {
                throw PassageRuleException::cancelled();
            }
        }

        // 6. Contrôle temporel FINAL, après toutes les attentes possibles ; aucune écriture avant.
        $now = now();
        self::assertOpen($event, $now);

        // Reprise (rien à écrire) ou filet (cette tentative est associée au passage rendu).
        if ($target !== null) {
            if ($outcome === 'associate') {
                $this->recordAttempt($actor, $attemptId, $target, $now);
            }

            // Lecture verrouillante : l'instantané de la transaction peut dater d'avant l'attente du passage.
            $target->setRelation('evaluation', $target->evaluation()->sharedLock()->first());

            return ['passage' => self::settled($target), 'created' => false];
        }

        $passage = new Passage;
        $passage->forceFill([
            'event_id' => $event->id,
            'company_id' => $company->id,
            'learner_id' => $learnerId,
            'started_at' => $now,
            'status' => Passage::TO_EVALUATE,
            'created_by' => $actor->getKey(),
        ])->save();
        $this->recordAttempt($actor, $attemptId, $passage, $now);
        $passage->setRelation('event', $event)->setRelation('company', $company);
        $this->audit->record(AuditAction::PassageStarted, $passage, new: [
            'evenement' => $event->fullName(),
            'debut' => $this->time($now),
            'statut' => Passage::TO_EVALUATE,
        ], actor: $actor);

        return ['passage' => self::settled($passage->refresh()), 'created' => true];
    }

    /** Terminer : « À évaluer » → « Évalué », heure de fin. Déjà évalué : sans effet. */
    public function finish(User $actor, int $passageId, ?int $shownLearnerId = null): Passage
    {
        $company = $this->companyOf($actor);

        return self::guarded(fn () => DB::transaction(function () use ($actor, $company, $passageId, $shownLearnerId): Passage {
            [$event, $passage] = $this->lockOwned($company, $passageId);
            $now = now();
            self::assertOpen($event, $now);
            if ($passage->isCancelled()) {
                throw PassageRuleException::cancelled();
            }
            self::assertLearner($passage, $shownLearnerId);
            if ($passage->status === Passage::EVALUATED) {
                return self::settled($passage);
            }

            $passage->forceFill(['status' => Passage::EVALUATED, 'ended_at' => $now])->save();
            $this->audit->record(AuditAction::PassageFinished, $passage, ['statut' => Passage::TO_EVALUATE], [
                'evenement' => $event->fullName(),
                'fin' => $this->time($now),
                'statut' => Passage::EVALUATED,
            ], actor: $actor);

            return self::settled($passage);
        }, self::ATTEMPTS));
    }

    /** Annulation logique et définitive, le jour J (RG-PAS-10). Déjà annulé : sans effet. */
    public function cancel(User $actor, int $passageId, ?int $shownLearnerId = null): Passage
    {
        $company = $this->companyOf($actor);

        return self::guarded(fn () => DB::transaction(function () use ($actor, $company, $passageId, $shownLearnerId): Passage {
            [$event, $passage] = $this->lockOwned($company, $passageId);
            $now = now();
            self::assertOpen($event, $now);
            if ($passage->isCancelled()) {
                return self::settled($passage);
            }
            self::assertLearner($passage, $shownLearnerId);

            $previous = $passage->status;
            $passage->forceFill([
                'status' => Passage::CANCELLED,
                'cancelled_at' => $now,
                'cancelled_by' => $actor->getKey(),
            ])->save();
            $this->audit->record(AuditAction::PassageCancelled, $passage, ['statut' => $previous], [
                'evenement' => $event->fullName(),
                'annulation' => $this->time($now),
                'statut' => Passage::CANCELLED,
            ], actor: $actor);

            return self::settled($passage);
        }, self::ATTEMPTS));
    }

    /**
     * Lecture (décision 10) : passage de l'entreprise du compte, dans l'événement COURANT ; sinon
     * 404 identique (inexistant, étranger, ancien événement, aucun courant). Possible après le jour J.
     */
    public function find(User $actor, int $passageId): Passage
    {
        $company = $this->companyOf($actor);
        $eventId = Event::query()->current()->value('id');
        $passage = $eventId === null ? null : Passage::query()->whereKey($passageId)
            ->where('company_id', $company->id)->where('event_id', $eventId)->first();
        abort_if($passage === null, 404);

        return $passage;
    }

    /** Écritures autorisées : événement courant non archivé, le jour J (heure du Maroc). */
    public static function isOpen(Event $event, ?CarbonInterface $at = null): bool
    {
        $day = ($at ?? now())->copy()->setTimezone(Event::TIMEZONE)->toDateString();

        return $event->is_current && ! $event->isArchived() && $event->date->toDateString() === $day;
    }

    /**
     * Événement courant (partagé) puis passage (exclusif) ; 404 hors périmètre.
     *
     * @return array{Event, Passage}
     */
    public function lockOwned(Company $company, int $passageId): array
    {
        $event = Event::query()->current()->sharedLock()->first();
        abort_if($event === null, 404);
        $passage = Passage::query()->whereKey($passageId)
            ->where('company_id', $company->id)->where('event_id', $event->id)
            ->lockForUpdate()->first();
        abort_if($passage === null, 404);

        return [$event, $passage];
    }

    /**
     * Pour l'administrateur : événement et entreprise du passage, qui ne changent jamais. À lire HORS de la
     * transaction : une lecture simple avant les verrous y figerait un état ancien pour toutes les suivantes.
     */
    public static function target(int $passageId): Passage
    {
        $target = Passage::query()->whereKey($passageId)->first(['id', 'event_id', 'company_id']);
        abort_if($target === null, 404, 'Passage introuvable.');

        return $target;
    }

    /**
     * Événement DU passage (partagé), puis passage (exclusif) : même ordre que l'entreprise.
     *
     * @return array{Event, Passage}
     */
    public static function lockTarget(Passage $target): array
    {
        $event = Event::query()->whereKey($target->event_id)->sharedLock()->first();
        abort_if($event === null, 404, 'Passage introuvable.');
        $passage = Passage::query()->whereKey($target->id)->lockForUpdate()->first();
        abort_if($passage === null, 404, 'Passage introuvable.');

        return [$event, $passage];
    }

    public static function assertOpen(Event $event, CarbonInterface $now): void
    {
        if (! self::isOpen($event, $now)) {
            throw PassageRuleException::closed();
        }
    }

    /** Régularisation (T-43) : à partir du jour J (heure du Maroc), sans limite après, événement non archivé. */
    public static function isCorrectable(Event $event, ?CarbonInterface $at = null): bool
    {
        $day = ($at ?? now())->copy()->setTimezone(Event::TIMEZONE)->toDateString();

        return ! $event->isArchived() && $event->date->toDateString() <= $day;
    }

    public static function assertCorrectable(Event $event, CarbonInterface $now): void
    {
        if ($event->isArchived()) {
            throw EventRuleException::archived();
        }
        if (! self::isCorrectable($event, $now)) {
            throw PassageRuleException::notStarted();
        }
    }

    /**
     * Réponse complétée SOUS le verrou du passage : relue après la transaction, elle pourrait montrer l'apprenant ou
     * l'évaluation d'une correction suivante de l'administration (T-43).
     */
    public static function settled(Passage $passage): Passage
    {
        return $passage->loadMissing(['evaluation.opportunity', 'evaluation.tags', 'evaluation.recruiter']);
    }

    /**
     * L'écran montre-t-il encore le bon apprenant ? Une page ouverte avant T-43 n'envoie rien (`null`) : refus
     * seulement si l'administration a changé l'apprenant.
     */
    public static function assertLearner(Passage $passage, ?int $shownLearnerId): void
    {
        if ($shownLearnerId === null ? $passage->learner_changed_at !== null : $shownLearnerId !== $passage->learner_id) {
            throw PassageRuleException::learnerChanged();
        }
    }

    private function recordAttempt(User $actor, string $attemptId, Passage $passage, CarbonInterface $now): void
    {
        $attempt = new PassageAttempt;
        $attempt->forceFill([
            'user_id' => $actor->getKey(),
            'attempt_id' => $attemptId,
            'passage_id' => $passage->id,
            'event_id' => $passage->event_id,
            'learner_id' => $passage->learner_id,
            'created_at' => $now,
        ])->save();
    }

    private function time(CarbonInterface $at): string
    {
        return $at->copy()->setTimezone(Event::TIMEZONE)->format('H:i:s');
    }

    /**
     * Interblocage ou attente trop longue après les reprises : 409 « réessayez », rien n'est modifié.
     *
     * @template T
     *
     * @param  callable(): T  $operation
     * @return T
     */
    public static function guarded(callable $operation): mixed
    {
        try {
            return $operation();
        } catch (QueryException $e) {
            if (! $e instanceof UniqueConstraintViolationException && in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true)) {
                throw EventRuleException::busy();
            }
            throw $e;
        }
    }
}
