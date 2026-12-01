<?php

namespace App\Services\Companies;

use App\Models\Company;
use App\Models\Learner;
use App\Models\User;
use App\Services\Events\EventParticipationService;

/**
 * Périmètre UNIQUE de l'entreprise connectée (plan T-24 v1.1, § 2.1) : liste (T-23), fiche et CV
 * (T-24). Tout est déduit du compte : son entreprise, l'événement COURANT (décision du 23/11) et sa
 * participation. Ouvert avant, pendant et après le jour J tant que l'événement reste courant
 * (DECISIONS du 30/11, écarts avec RG-ENT-01).
 */
final class CompanyLearnerScope
{
    public function __construct(private readonly EventParticipationService $participation) {}

    /** Entreprise du compte ; null si le compte n'a pas de fiche entreprise. */
    public function company(User $viewer): ?Company
    {
        return Company::query()->where('user_id', $viewer->getKey())->first();
    }

    /**
     * Événement courant et emplacement de l'entreprise, ou null si elle n'y participe pas (ou s'il n'y
     * a pas d'événement courant).
     *
     * @return array{id: int, name: string, date: string, location: string, floor: string|null, table_label: string|null}|null
     */
    public function context(Company $company): ?array
    {
        return $this->participation->companyView($company);
    }

    /**
     * Décision d'autorisation : l'entreprise du compte participe à l'événement courant ET l'apprenant y
     * est inscrit, non retiré, compte actif et non supprimé. Jamais d'exception.
     */
    public function includes(User $viewer, Learner $learner): bool
    {
        $company = $this->company($viewer);
        $context = $company === null ? null : $this->context($company);

        return $context !== null && Learner::query()->whereKey($learner->getKey())->participatingIn($context['id'])->exists();
    }
}
