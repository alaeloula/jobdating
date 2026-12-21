<?php

namespace App\Services\Cv;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\Learner;
use App\Models\User;
use App\Services\Companies\CompanyLearnerScope;

/**
 * Qui peut lire quel CV (plan T-21 v1.2, § 1, décisions 7 et 10) : règle UNIQUE, appelée à l'émission
 * du lien ET au service du fichier.
 *
 * | Lecteur                | Actif | Désactivé | Supprimé |
 * | Administrateur         | oui   | oui       | oui      |
 * | CME, Direction         | oui   | oui       | non      |
 * | Apprenant              | son CV seulement             |
 * | Entreprise             | périmètre de l'événement courant (T-24, `CompanyLearnerScope`) |
 *
 * `cv.view` seule ne suffit pas : l'entreprise la possède déjà.
 */
final class CvAccess
{
    public function __construct(private readonly CompanyLearnerScope $companyScope) {}

    public function canRead(User $viewer, Learner $learner): bool
    {
        if ($viewer->trashed() || $viewer->isDeactivated() || ! $viewer->can(Permission::CvView->value)) {
            return false;
        }

        return match ($viewer->currentRole()) {
            Role::Administrateur => true,
            Role::Cme, Role::Direction => ! $learner->user->trashed(),
            Role::Apprenant => $learner->user_id === $viewer->id,
            Role::Entreprise => $this->companyScope->includes($viewer, $learner),
            default => false,
        };
    }
}
