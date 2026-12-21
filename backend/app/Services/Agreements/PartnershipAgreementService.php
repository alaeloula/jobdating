<?php

namespace App\Services\Agreements;

use App\Enums\AuditAction;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\PartnershipAgreement;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Events\EventRuleException;
use App\Services\FollowUps\FollowUpCommentService;
use Closure;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Conventions de partenariat (T-66 ; DECISIONS 16/12 et 21/12). Rôles et permission vérifiés par les routes.
 *
 * Écritures : événement courant et non archivé, relu sous verrou ; ordre des verrous : événement, puis convention.
 */
class PartnershipAgreementService
{
    private const ATTEMPTS = 3;

    public function __construct(private readonly AuditLogger $audit) {}

    /**
     * Événement affiché : le courant ; sinon le dernier par date, en lecture seule.
     *
     * @return array<string, mixed>
     */
    public function overview(): array
    {
        $event = Event::query()->current()->first() ?? Event::query()->orderByDesc('date')->orderByDesc('id')->first();
        if ($event === null) {
            return ['event' => null, 'today' => Event::today(), 'default_date' => Event::today(), 'companies' => [], 'data' => []];
        }

        $agreements = PartnershipAgreement::query()->with('company:id,name,logo_path')->where('event_id', $event->id)
            ->orderByDesc('signed_on')->orderByDesc('id')->get();
        $companies = Company::query()
            ->whereIn('id', EventCompany::query()->where('event_id', $event->id)->select('company_id'))
            ->orderBy('name')->orderBy('id')->get(['id', 'name']);

        return [
            'event' => [
                'id' => $event->id,
                'name' => $event->fullName(),
                'date' => $event->date->toDateString(),
                'editable' => $event->is_current && ! $event->isArchived(),
            ],
            'today' => Event::today(),
            // Jour de l'événement une fois arrivé ; avant, aujourd'hui (la date n'est jamais future).
            'default_date' => min($event->date->toDateString(), Event::today()),
            'companies' => $companies->map(fn (Company $c) => ['id' => $c->id, 'name' => $c->name])->values()->all(),
            'data' => $agreements->map(fn (PartnershipAgreement $a) => self::present($a))->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    public static function present(PartnershipAgreement $agreement): array
    {
        return [
            'id' => $agreement->id,
            'company' => ['id' => $agreement->company_id, 'name' => $agreement->company->name, 'has_logo' => $agreement->company->logo_path !== null],
            'signed_on' => $agreement->signed_on->toDateString(),
            'remark' => $agreement->remark,
            'revision' => $agreement->revision,
            'created_by' => $agreement->created_by_label,
            'created_at' => $agreement->created_at->toIso8601String(),
            'corrected_by' => $agreement->updated_by_label,
            'corrected_at' => $agreement->corrected_at?->toIso8601String(),
        ];
    }

    public function create(int $eventId, int $companyId, string $signedOn, ?string $remark, User $actor): PartnershipAgreement
    {
        return $this->guarded(fn () => DB::transaction(function () use ($eventId, $companyId, $signedOn, $remark, $actor): PartnershipAgreement {
            $event = $this->lockWritable($eventId);
            if (! EventCompany::query()->where('event_id', $event->id)->where('company_id', $companyId)->exists()) {
                throw ValidationException::withMessages(['company_id' => 'Cette entreprise ne participe pas à l’événement.']);
            }
            $this->assertDate($signedOn);

            $agreement = PartnershipAgreement::query()->forceCreate([
                'event_id' => $event->id,
                'company_id' => $companyId,
                'signed_on' => $signedOn,
                'remark' => $remark,
                'revision' => 1,
                'created_by' => $actor->id,
                'created_by_label' => FollowUpCommentService::authorLabel($actor),
            ]);
            $this->audit->record(AuditAction::AgreementCreated, $agreement, new: $this->snapshot($agreement, $event), actor: $actor);

            return $agreement;
        }, self::ATTEMPTS));
    }

    public function update(int $id, int $revision, string $signedOn, ?string $remark, User $actor): PartnershipAgreement
    {
        return $this->guarded(fn () => DB::transaction(function () use ($id, $revision, $signedOn, $remark, $actor): PartnershipAgreement {
            [$agreement, $event] = $this->lockAgreement($id, $revision);
            $this->assertDate($signedOn);
            $before = $this->snapshot($agreement, $event);
            $agreement->forceFill(['signed_on' => $signedOn, 'remark' => $remark]);
            if (! $agreement->isDirty()) {
                return $agreement; // aucun changement : ni « corrigée », ni audit
            }
            $remarkChanged = $agreement->isDirty('remark');
            $agreement->forceFill([
                'revision' => $agreement->revision + 1,
                'updated_by' => $actor->id,
                'updated_by_label' => FollowUpCommentService::authorLabel($actor),
                'corrected_at' => now(),
            ])->save();
            $this->audit->record(AuditAction::AgreementUpdated, $agreement, $before,
                $this->snapshot($agreement, $event) + ($remarkChanged ? ['remarque' => 'modifiée'] : []), $actor);

            return $agreement;
        }, self::ATTEMPTS));
    }

    public function delete(int $id, int $revision, User $actor): void
    {
        $this->guarded(fn () => DB::transaction(function () use ($id, $revision, $actor): void {
            [$agreement, $event] = $this->lockAgreement($id, $revision);
            $this->audit->record(AuditAction::AgreementDeleted, $agreement, $this->snapshot($agreement, $event), actor: $actor);
            $agreement->delete();
        }, self::ATTEMPTS));
    }

    /** @return array{evenement: string, date_signature: string} jamais la remarque */
    private function snapshot(PartnershipAgreement $agreement, Event $event): array
    {
        return ['evenement' => $event->fullName(), 'date_signature' => $agreement->signed_on->toDateString()];
    }

    /** @return array{PartnershipAgreement, Event} */
    private function lockAgreement(int $id, int $revision): array
    {
        // L'événement d'une convention ne change jamais : lecture simple, verrou de l'événement, puis de la convention.
        $event = $this->lockWritable((int) PartnershipAgreement::query()->whereKey($id)->valueOrFail('event_id'));
        $agreement = PartnershipAgreement::query()->whereKey($id)->lockForUpdate()->firstOrFail();
        if ($agreement->revision !== $revision) {
            throw new EventRuleException('agreement_changed', 'Cette convention a été modifiée entre-temps : vérifiez la version actuelle.');
        }

        return [$agreement, $event];
    }

    private function lockWritable(int $eventId): Event
    {
        $event = Event::query()->whereKey($eventId)->lockForUpdate()->firstOrFail();
        if ($event->isArchived()) {
            throw EventRuleException::archived();
        }
        if (! $event->is_current) {
            throw new EventRuleException('event_not_current', 'L’événement courant a changé : actualisez la page.');
        }

        return $event;
    }

    private function assertDate(string $signedOn): void
    {
        if ($signedOn > Event::today()) {
            throw ValidationException::withMessages(['signed_on' => 'La date de signature ne peut pas être dans le futur.']);
        }
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $operation
     * @return T
     */
    private function guarded(Closure $operation): mixed
    {
        try {
            return $operation();
        } catch (UniqueConstraintViolationException $e) {
            if (str_contains($e->getMessage(), 'partnership_agreements_event_company_unique')) {
                throw new EventRuleException('agreement_exists', 'Une convention existe déjà pour cette entreprise.');
            }
            throw $e;
        } catch (QueryException $e) {
            if (in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true)) {
                throw EventRuleException::busy();
            }
            throw $e;
        }
    }
}
