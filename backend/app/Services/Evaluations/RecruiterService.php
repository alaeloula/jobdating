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
use Illuminate\Validation\ValidationException;

/**
 * Recruteurs de l'entreprise, ajoutés depuis la grille (RG-EVA-12, RG-EVA-15 ; plan T-31 v1.2, § 2.3).
 * Mêmes conditions que l'évaluation : événement courant, entreprise inscrite, jour J. Les ajouts d'une
 * même entreprise sont sérialisés par le verrou de sa participation (`event_companies`), ce qui rend le
 * refus des doublons fiable. Ni modification ni suppression (décision 5).
 * T-67 : les quatre informations sont facultatives, il en faut au moins une.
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
     * @param  array{name?: string|null, email?: string|null, phone?: string|null, job_title?: string|null}  $data  validées
     */
    public function create(User $actor, array $data): CompanyRecruiter
    {
        $company = $this->passages->companyOf($actor);
        $details = [];
        foreach (['name', 'email', 'phone', 'job_title'] as $field) {
            $value = trim((string) ($data[$field] ?? ''));
            $details[$field] = $value === '' ? null : ($field === 'email' ? self::normalizeEmail($value) : $value);
        }
        if (array_filter($details, fn (?string $v) => $v !== null) === []) {
            throw ValidationException::withMessages(['recruiter' => 'Remplissez au moins une information.']);
        }

        try {
            return DB::transaction(function () use ($actor, $company, $details): CompanyRecruiter {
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
                $existing = $this->existing($company, $details);
                if ($existing !== null) {
                    throw new RecruiterExistsException($existing);
                }

                $recruiter = new CompanyRecruiter;
                $recruiter->forceFill(['company_id' => $company->id] + $details)->save();
                $this->audit->record(AuditAction::CompanyRecruiterAdded, $company, new: [
                    'recruteur' => $recruiter->displayName(),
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

    /**
     * Recruteur déjà enregistré : même e-mail ; sans e-mail, les quatre informations identiques (double clic).
     *
     * @param  array<string, string|null>  $details
     */
    private function existing(Company $company, array $details): ?CompanyRecruiter
    {
        $mine = CompanyRecruiter::query()->where('company_id', $company->id)->orderBy('id');
        if ($details['email'] !== null) {
            return $mine->whereRaw('LOWER(TRIM(email)) = ?', [$details['email']])->first();
        }

        // Comparaison exacte en PHP : celle de MySQL confond majuscules et accents.
        return $mine->whereNull('email')->get()->first(
            fn (CompanyRecruiter $r) => [$r->name, $r->phone, $r->job_title] === [$details['name'], $details['phone'], $details['job_title']],
        );
    }
}
