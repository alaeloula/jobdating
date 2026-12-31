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
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Conventions de partenariat : une case à cocher par entreprise (T-66, puis T-69 ; DECISIONS 21/12 et 30/12).
 * Rôles et permission vérifiés par les routes.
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
        // Une seule vue de la base : signée puis retirée entre deux lectures, une entreprise manquerait dans les deux listes.
        return DB::transaction(fn (): array => $this->read());
    }

    /** @return array<string, mixed> */
    private function read(): array
    {
        $event = Event::query()->current()->first() ?? Event::query()->orderByDesc('date')->orderByDesc('id')->first();
        if ($event === null) {
            return ['event' => null, 'today' => Event::today(), 'companies' => [], 'data' => []];
        }

        $agreements = PartnershipAgreement::query()->with('company:id,name,logo_path')->where('event_id', $event->id)->orderBy('id')->get();
        $companies = Company::query()
            ->whereIn('id', EventCompany::query()->where('event_id', $event->id)->select('company_id'))
            ->orderBy('name')->orderBy('id')->get(['id', 'name', 'logo_path']);

        return [
            'event' => [
                'id' => $event->id,
                'name' => $event->fullName(),
                'date' => $event->date->toDateString(),
                'editable' => $event->is_current && ! $event->isArchived(),
            ],
            'today' => Event::today(),
            'companies' => $companies->map(fn (Company $c) => self::company($c))->values()->all(),
            // Une entreprise retirée depuis garde sa convention : elle n'est alors que dans cette liste.
            'data' => $agreements->map(fn (PartnershipAgreement $a) => self::present($a))->values()->all(),
        ];
    }

    /** @return array{id: int, name: string, has_logo: bool} rien du compte de l'entreprise */
    private static function company(Company $company): array
    {
        return ['id' => $company->id, 'name' => $company->name, 'has_logo' => $company->logo_path !== null];
    }

    /** @return array<string, mixed> */
    public static function present(PartnershipAgreement $agreement): array
    {
        return [
            'id' => $agreement->id,
            'company' => self::company($agreement->company),
            'created_by' => $agreement->created_by_label,
            'created_at' => $agreement->created_at->toIso8601String(),
        ];
    }

    /**
     * Case cochée. Déjà cochée par quelqu'un d'autre (ou premier envoi dont la réponse s'est perdue) : la convention
     * existante est rendue telle quelle, sans nouvelle ligne d'audit. `wasRecentlyCreated` distingue les deux cas.
     */
    public function sign(int $eventId, int $companyId, User $actor): PartnershipAgreement
    {
        return $this->guarded(fn () => DB::transaction(function () use ($eventId, $companyId, $actor): PartnershipAgreement {
            $event = $this->lockWritable($eventId);
            // Lecture verrouillante : voit la convention validée pendant l'attente du verrou de l'événement.
            $existing = PartnershipAgreement::query()->where('event_id', $event->id)->where('company_id', $companyId)->lockForUpdate()->first();
            if ($existing !== null) {
                return $existing;
            }
            if (! EventCompany::query()->where('event_id', $event->id)->where('company_id', $companyId)->exists()) {
                throw ValidationException::withMessages(['company_id' => 'Cette entreprise ne participe pas à l’événement.']);
            }

            $agreement = PartnershipAgreement::query()->forceCreate([
                'event_id' => $event->id,
                'company_id' => $companyId,
                'signed_on' => Event::today(), // jour où la case est cochée (DECISIONS 30/12)
                'created_by' => $actor->id,
                'created_by_label' => FollowUpCommentService::authorLabel($actor),
            ]);
            $this->audit->record(AuditAction::AgreementCreated, $agreement, new: $this->snapshot($agreement, $event), actor: $actor);

            return $agreement;
        }, self::ATTEMPTS));
    }

    /** Case décochée. L'identifiant suffit : une convention recochée entre-temps en a un autre et n'est pas touchée. */
    public function unsign(int $id, User $actor): void
    {
        $this->guarded(fn () => DB::transaction(function () use ($id, $actor): void {
            // L'événement d'une convention ne change jamais : lecture simple, verrou de l'événement, puis de la convention.
            $event = $this->lockWritable((int) PartnershipAgreement::query()->whereKey($id)->valueOrFail('event_id'));
            $agreement = PartnershipAgreement::query()->whereKey($id)->lockForUpdate()->firstOrFail();
            $this->audit->record(AuditAction::AgreementDeleted, $agreement, $this->snapshot($agreement, $event), actor: $actor);
            $agreement->delete();
        }, self::ATTEMPTS));
    }

    /** @return array{evenement: string, date_signature: string} jamais l'ancienne remarque */
    private function snapshot(PartnershipAgreement $agreement, Event $event): array
    {
        return ['evenement' => $event->fullName(), 'date_signature' => $agreement->signed_on->toDateString()];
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
        } catch (QueryException $e) {
            if (in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true)) {
                throw EventRuleException::busy();
            }
            throw $e;
        }
    }
}
