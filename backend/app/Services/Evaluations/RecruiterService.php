<?php

namespace App\Services\Evaluations;

use App\Enums\AuditAction;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Events\EventRuleException;
use App\Services\Passages\PassageRuleException;
use App\Services\Passages\PassageService;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * Recruteurs de l'entreprise, ajoutés depuis la grille (RG-EVA-12, RG-EVA-15 ; plan T-31 v1.2, § 2.3).
 * Mêmes conditions que l'évaluation : événement courant, entreprise inscrite, jour J. Les ajouts d'une
 * même entreprise sont sérialisés par le verrou de sa participation (`event_companies`), ce qui rend le
 * refus des doublons fiable. Ni modification ni suppression (décision 5).
 */
class RecruiterService
{
    private const ATTEMPTS = 3;

    public function __construct(private readonly AuditLogger $audit, private readonly PassageService $passages) {}

    /** E-mail comparé sans espaces ni majuscules. */
    public static function normalizeEmail(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    /**
     * @param  array{name: string, email: string, phone: string, job_title?: string|null}  $data  validées
     */
    public function create(User $actor, array $data): CompanyRecruiter
    {
        $company = $this->passages->companyOf($actor);
        $email = self::normalizeEmail($data['email']);

        try {
            return DB::transaction(function () use ($actor, $company, $data, $email): CompanyRecruiter {
                $event = Event::query()->current()->sharedLock()->first();
                abort_if($event === null, 404);
                $participation = EventCompany::query()->where('event_id', $event->id)->where('company_id', $company->id)
                    ->lockForUpdate()->first();
                abort_if($participation === null, 404);
                // Parents des clés étrangères (fiche entreprise, compte pour le journal) verrouillés AVANT le
                // contrôle de l'heure (revue du code T-31, constat 1) ; ordre de T-11 : entreprise, puis compte.
                Company::query()->whereKey($company->id)->sharedLock()->firstOrFail();
                User::query()->withTrashed()->whereKey($actor->getKey())->sharedLock()->firstOrFail();

                if (! PassageService::isOpen($event, now())) {
                    throw PassageRuleException::closed();
                }

                // Lecture APRÈS le verrou : état courant ; doublons historiques départagés par identifiant.
                $existing = CompanyRecruiter::query()->where('company_id', $company->id)
                    ->whereRaw('LOWER(TRIM(email)) = ?', [$email])->orderBy('id')->first();
                if ($existing !== null) {
                    throw new RecruiterExistsException($existing);
                }

                $recruiter = new CompanyRecruiter;
                $recruiter->forceFill([
                    'company_id' => $company->id,
                    'name' => trim($data['name']),
                    'email' => $email,
                    'phone' => trim($data['phone']),
                    'job_title' => isset($data['job_title']) && trim((string) $data['job_title']) !== '' ? trim((string) $data['job_title']) : null,
                ])->save();
                $this->audit->record(AuditAction::CompanyRecruiterAdded, $company, new: [
                    'recruteur' => $recruiter->name,
                    'email' => $recruiter->email,
                    'telephone' => $recruiter->phone,
                    'fonction' => $recruiter->job_title,
                ], actor: $actor);

                return $recruiter;
            }, self::ATTEMPTS);
        } catch (QueryException $e) {
            if (in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true)) {
                throw EventRuleException::busy();
            }
            throw $e;
        }
    }
}
