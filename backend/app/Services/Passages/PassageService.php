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
        $run = fn () => $this->guarded(fn () => DB::transaction(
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

        // 3. Apprenant participant (inscrit, non retiré, compte actif) : sinon même 404 qu'inexistant.
        abort_unless(Learner::query()->whereKey($learnerId)->participatingIn($event->id)->exists(), 404);

        // 4. Reprise d'une tentative déjà associée (lecture verrouillante : état validé le plus récent).
        $outcome = 'create';
        $target = null;
        $attempt = PassageAttempt::query()->where('user_id', $actor->getKey())->where('attempt_id', $attemptId)
            ->lockForUpdate()->first();
        if ($attempt !== null) {
            if ($attempt->event_id !== $event->id || $attempt->learner_id !== $learnerId) {
                throw ValidationException::withMessages(['attempt_id' => 'Cette demande ne correspond pas à l’apprenant affiché : rechargez la fiche.']);
            }
            $target = Passage::query()->whereKey($attempt->passage_id)->lockForUpdate()->firstOrFail();
            if ($target->isCancelled()) {
                throw PassageRuleException::cancelled();
            }
            $outcome = 'return';
        } elseif (! $newMeeting) {
            // 5. Filet des 10 s : heure PROVISOIRE, seulement pour chercher le candidat.
            $probe = now();
            $target = Passage::query()->counted()
                ->where('event_id', $event->id)->where('company_id', $company->id)->where('learner_id', $learnerId)
                ->where('started_at', '>=', $probe->copy()->subSeconds(self::DUPLICATE_SECONDS))
                ->orderByDesc('started_at')->orderByDesc('id')
                ->lockForUpdate()->first();
            if ($target !== null) {
                $outcome = 'associate';
            }
        }

        // 6. Contrôle temporel FINAL, après toutes les attentes possibles ; aucune écriture avant.
        $now = now();
        $this->assertOpen($event, $now);

        // Reprise (rien à écrire) ou filet (cette tentative est associée au passage rendu).
        if ($target !== null) {
            if ($outcome === 'associate') {
                $this->recordAttempt($actor, $attemptId, $target, $now);
            }

            return ['passage' => $target, 'created' => false];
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

        return ['passage' => $passage, 'created' => true];
    }

    /** Terminer : « À évaluer » → « Évalué », heure de fin. Déjà évalué : sans effet. */
    public function finish(User $actor, int $passageId): Passage
    {
        $company = $this->companyOf($actor);

        return $this->guarded(fn () => DB::transaction(function () use ($actor, $company, $passageId): Passage {
            [$event, $passage] = $this->lockOwned($company, $passageId);
            $now = now();
            $this->assertOpen($event, $now);
            if ($passage->isCancelled()) {
                throw PassageRuleException::cancelled();
            }
            if ($passage->status === Passage::EVALUATED) {
                return $passage;
            }

            $passage->forceFill(['status' => Passage::EVALUATED, 'ended_at' => $now])->save();
            $this->audit->record(AuditAction::PassageFinished, $passage, ['statut' => Passage::TO_EVALUATE], [
                'evenement' => $event->fullName(),
                'fin' => $this->time($now),
                'statut' => Passage::EVALUATED,
            ], actor: $actor);

            return $passage;
        }, self::ATTEMPTS));
    }

    /** Annulation logique et définitive, le jour J (RG-PAS-10). Déjà annulé : sans effet. */
    public function cancel(User $actor, int $passageId): Passage
    {
        $company = $this->companyOf($actor);

        return $this->guarded(fn () => DB::transaction(function () use ($actor, $company, $passageId): Passage {
            [$event, $passage] = $this->lockOwned($company, $passageId);
            $now = now();
            $this->assertOpen($event, $now);
            if ($passage->isCancelled()) {
                return $passage;
            }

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

            return $passage;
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
    private function lockOwned(Company $company, int $passageId): array
    {
        $event = Event::query()->current()->sharedLock()->first();
        abort_if($event === null, 404);
        $passage = Passage::query()->whereKey($passageId)
            ->where('company_id', $company->id)->where('event_id', $event->id)
            ->lockForUpdate()->first();
        abort_if($passage === null, 404);

        return [$event, $passage];
    }

    private function assertOpen(Event $event, CarbonInterface $now): void
    {
        if (! self::isOpen($event, $now)) {
            throw PassageRuleException::closed();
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
    private function guarded(callable $operation): mixed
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
