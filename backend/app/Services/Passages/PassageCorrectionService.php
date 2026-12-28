<?php

namespace App\Services\Passages;

use App\Enums\AuditAction;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\PassageAttempt;
use App\Models\User;
use App\Services\AuditLogger;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Régularisation d'un passage par l'ADMINISTRATEUR (ADM-10, PC-08 ; plan T-43, § 2 ; DECISIONS 28/12).
 * Rôle et permission sont vérifiés par les routes ; l'évaluation passe par `EvaluationService::saveAsAdmin`.
 *
 * - À partir du jour J (heure du Maroc), sans limite après, pour tout événement non archivé.
 * - L'entreprise et l'événement d'un passage ne changent jamais, ni l'heure d'un passage démarré par l'entreprise.
 *
 * ORDRE DES VERROUS de T-30, sans chemin inverse : événement (partagé) → inscription de l'entreprise (exclusif,
 * quand les rencontres du couple sont comptées) → tentative → passage (exclusif). L'événement partagé empêche un
 * retrait simultané de l'entreprise ou de l'apprenant.
 */
final class PassageCorrectionService
{
    private const ATTEMPTS = 3;

    public function __construct(private readonly AuditLogger $audit) {}

    /**
     * Crée un passage au nom d'une entreprise. `$time` : « HH:MM » à l'heure du Maroc, ou null si l'heure est inconnue.
     *
     * @return array{passage: Passage, created: bool}
     */
    public function create(User $admin, int $eventId, int $companyId, int $learnerId, ?string $time, string $attemptId, int $confirmedMeetings): array
    {
        $run = fn () => PassageService::guarded(fn () => DB::transaction(
            fn () => $this->createLocked($admin, $eventId, $companyId, $learnerId, $time, $attemptId, $confirmedMeetings),
            self::ATTEMPTS,
        ));

        try {
            return $run();
        } catch (UniqueConstraintViolationException) {
            // Même tentative reçue deux fois en même temps : la perdante est annulée, puis relit la gagnante.
            return $run();
        }
    }

    /** @return array{passage: Passage, created: bool} */
    private function createLocked(User $admin, int $eventId, int $companyId, int $learnerId, ?string $time, string $attemptId, int $confirmedMeetings): array
    {
        $event = Event::query()->whereKey($eventId)->sharedLock()->first();
        if ($event === null) {
            throw ValidationException::withMessages(['event_id' => 'Cet événement n’existe pas.']);
        }
        $participation = EventCompany::query()->where('event_id', $event->id)->where('company_id', $companyId)->lockForUpdate()->first();
        $startedAt = self::startOf($event, $time);

        // Double envoi : le même contenu rend le passage déjà créé, un autre contenu est refusé.
        $attempt = PassageAttempt::query()->where('user_id', $admin->getKey())->where('attempt_id', $attemptId)->lockForUpdate()->first();
        if ($attempt !== null) {
            $passage = Passage::query()->whereKey($attempt->passage_id)->lockForUpdate()->firstOrFail();
            if ($attempt->event_id !== $event->id || $attempt->learner_id !== $learnerId || $passage->company_id !== $companyId
                || $passage->start_time_known !== ($time !== null) || ! $passage->started_at->equalTo($startedAt)) {
                throw ValidationException::withMessages(['attempt_id' => 'Cette demande a déjà servi pour un autre passage : rechargez la page.']);
            }
            PassageService::assertLearner($passage, $learnerId);

            return ['passage' => PassageService::settled($passage), 'created' => false];
        }

        $now = now();
        PassageService::assertCorrectable($event, $now);
        if ($participation === null) {
            throw ValidationException::withMessages(['company_id' => 'Cette entreprise n’est pas inscrite à cet événement.']);
        }
        $this->assertEnrolled($event, $learnerId);
        if ($time !== null && $startedAt->greaterThan($now)) {
            throw ValidationException::withMessages(['time' => 'Cette heure n’est pas encore passée.']);
        }
        $this->assertConfirmed($this->meetings($event->id, $companyId, $learnerId), $confirmedMeetings);

        $passage = new Passage;
        $passage->forceFill([
            'event_id' => $event->id,
            'company_id' => $companyId,
            'learner_id' => $learnerId,
            'started_at' => $startedAt,
            'start_time_known' => $time !== null,
            'status' => Passage::TO_EVALUATE,
            'created_by' => $admin->getKey(),
            'created_by_admin' => true,
        ])->save();
        $attempt = new PassageAttempt;
        $attempt->forceFill([
            'user_id' => $admin->getKey(), 'attempt_id' => $attemptId, 'passage_id' => $passage->id,
            'event_id' => $event->id, 'learner_id' => $learnerId, 'created_at' => $now,
        ])->save();
        $this->audit->record(AuditAction::PassageCreatedByAdmin, $passage, new: [
            'evenement' => $event->fullName(),
            'debut' => $time ?? 'Heure non renseignée',
            'statut' => Passage::TO_EVALUATE,
        ], actor: $admin);

        return ['passage' => PassageService::settled($passage->refresh()), 'created' => true];
    }

    /** « Marquer comme évalué ». L'heure de fin reste vide : celle du clic serait fausse (DECISIONS 28/12). */
    public function finish(User $admin, int $passageId, int $shownLearnerId): Passage
    {
        $target = PassageService::target($passageId);

        return PassageService::guarded(fn () => DB::transaction(function () use ($admin, $target, $shownLearnerId): Passage {
            [$event, $passage] = PassageService::lockTarget($target);
            $now = now();
            PassageService::assertCorrectable($event, $now);
            if ($passage->isCancelled()) {
                throw PassageRuleException::cancelled();
            }
            PassageService::assertLearner($passage, $shownLearnerId);
            if ($passage->status === Passage::EVALUATED) {
                return PassageService::settled($passage);
            }

            $passage->forceFill(['status' => Passage::EVALUATED, 'admin_updated_at' => $now])->save();
            $this->audit->record(AuditAction::PassageFinished, $passage, ['statut' => Passage::TO_EVALUATE], [
                'evenement' => $event->fullName(),
                'statut' => Passage::EVALUATED,
            ], actor: $admin);

            return PassageService::settled($passage);
        }, self::ATTEMPTS));
    }

    /** Annulation logique et définitive (RG-PAS-10). Déjà annulé : sans effet. */
    public function cancel(User $admin, int $passageId, int $shownLearnerId): Passage
    {
        $target = PassageService::target($passageId);

        return PassageService::guarded(fn () => DB::transaction(function () use ($admin, $target, $shownLearnerId): Passage {
            [$event, $passage] = PassageService::lockTarget($target);
            $now = now();
            PassageService::assertCorrectable($event, $now);
            if ($passage->isCancelled()) {
                return PassageService::settled($passage);
            }
            PassageService::assertLearner($passage, $shownLearnerId);

            $previous = $passage->status;
            $passage->forceFill([
                'status' => Passage::CANCELLED,
                'cancelled_at' => $now,
                'cancelled_by' => $admin->getKey(),
                'cancelled_by_admin' => true,
            ])->save();
            $this->audit->record(AuditAction::PassageCancelled, $passage, ['statut' => $previous], [
                'evenement' => $event->fullName(),
                'annulation' => $now->copy()->setTimezone(Event::TIMEZONE)->format('d/m/Y H:i:s'),
                'statut' => Passage::CANCELLED,
            ], actor: $admin);

            return PassageService::settled($passage);
        }, self::ATTEMPTS));
    }

    /**
     * Change l'apprenant : évaluation, suivi et commentaires restent liés au passage. `$shownLearnerId` : apprenant
     * affiché avant le changement ; `$shownChangedAt` : date de son dernier changement, connue de l'écran. Demande déjà
     * appliquée (réponse perdue puis renvoyée) : sans effet. Changement défait entre-temps (A → B → A) : refus, car la
     * demande renvoyée porte encore l'ancienne date.
     */
    public function changeLearner(User $admin, int $passageId, int $shownLearnerId, ?string $shownChangedAt, int $newLearnerId, int $confirmedMeetings): Passage
    {
        $target = PassageService::target($passageId);

        return PassageService::guarded(fn () => DB::transaction(function () use ($admin, $target, $shownLearnerId, $shownChangedAt, $newLearnerId, $confirmedMeetings): Passage {
            Event::query()->whereKey($target->event_id)->sharedLock()->firstOrFail();
            EventCompany::query()->where('event_id', $target->event_id)->where('company_id', $target->company_id)->lockForUpdate()->first();
            [$event, $passage] = PassageService::lockTarget($target);

            $now = now();
            PassageService::assertCorrectable($event, $now);
            if ($passage->isCancelled()) {
                throw PassageRuleException::cancelled();
            }
            if ($passage->learner_id === $newLearnerId) {
                return PassageService::settled($passage);
            }
            PassageService::assertLearner($passage, $shownLearnerId);
            $shownAt = $shownChangedAt === null ? null : Carbon::parse($shownChangedAt)->getTimestamp();
            if ($passage->learner_changed_at?->getTimestamp() !== $shownAt) {
                throw PassageRuleException::learnerChanged();
            }
            $this->assertEnrolled($event, $newLearnerId);
            $this->assertConfirmed($this->meetings($event->id, $passage->company_id, $newLearnerId), $confirmedMeetings);

            $before = $passage->learner()->with('user')->firstOrFail();
            // Toujours plus récente que la précédente, même dans la même seconde : elle identifie CE changement.
            $changedAt = $passage->learner_changed_at === null || $passage->learner_changed_at->lt($now->copy()->startOfSecond())
                ? $now : $passage->learner_changed_at->copy()->addSecond();
            $passage->forceFill(['learner_id' => $newLearnerId, 'learner_changed_at' => $changedAt, 'admin_updated_at' => $now])->save();
            $passage->unsetRelation('learner');
            $after = $passage->learner()->with('user')->firstOrFail();
            $this->audit->record(AuditAction::PassageLearnerChanged, $passage,
                ['apprenant' => self::name($before), 'apprenant_id' => $before->id],
                ['evenement' => $event->fullName(), 'apprenant' => self::name($after), 'apprenant_id' => $after->id], actor: $admin);

            return PassageService::settled($passage);
        }, self::ATTEMPTS));
    }

    /**
     * Apprenants inscrits et non retirés. Un compte désactivé depuis reste accepté : la rencontre a eu lieu ;
     * un compte supprimé n'est pas proposé.
     *
     * @return Builder<Learner>
     */
    public static function enrolled(int $eventId): Builder
    {
        return Learner::query()
            ->whereHas('user', fn (Builder $u) => $u->whereNull('deleted_at'))
            ->whereIn('learners.id', EventLearner::query()->where('event_id', $eventId)->whereNull('removed_at')->select('learner_id'));
    }

    private function assertEnrolled(Event $event, int $learnerId): void
    {
        if (! self::enrolled($event->id)->whereKey($learnerId)->exists()) {
            throw ValidationException::withMessages(['learner_id' => 'Cet apprenant n’est pas inscrit à cet événement.']);
        }
    }

    /** Rencontres non annulées du couple, lues sous le verrou de la participation (état validé le plus récent). */
    private function meetings(int $eventId, int $companyId, int $learnerId): int
    {
        return Passage::query()->counted()->where('event_id', $eventId)->where('company_id', $companyId)->where('learner_id', $learnerId)
            ->sharedLock()->count();
    }

    private function assertConfirmed(int $meetings, int $confirmed): void
    {
        if ($meetings > 0 && $meetings !== $confirmed) {
            throw new MeetingExistsException($meetings);
        }
    }

    /** Début réel, ou minuit (heure du Maroc) le jour de l'événement si l'heure est inconnue. En UTC, comme la base. */
    private static function startOf(Event $event, ?string $time): CarbonInterface
    {
        return Carbon::parse($event->date->toDateString().' '.($time ?? '00:00'), Event::TIMEZONE)->setTimezone((string) config('app.timezone'));
    }

    private static function name(Learner $learner): string
    {
        return trim($learner->user->first_name.' '.$learner->user->last_name);
    }
}
