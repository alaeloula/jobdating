<?php

namespace App\Enums;

/**
 * Rôles de l'application (CDC 3.1). Un compte a un seul rôle (RG-ACC-06).
 */
enum Role: string
{
    case Administrateur = 'administrateur';
    case Cme = 'cme';
    case Direction = 'direction';
    case Entreprise = 'entreprise';
    case Apprenant = 'apprenant';

    public function label(): string
    {
        return match ($this) {
            self::Administrateur => 'Administrateur',
            self::Cme => 'CME – Chargé Média Emploi',
            self::Direction => 'Direction',
            self::Entreprise => 'Entreprise',
            self::Apprenant => 'Apprenant',
        };
    }

    /**
     * Page d'accueil du rôle dans l'application React (AUTH-01, RG-ACC-03).
     *
     * La Direction arrive sur le tableau de bord de pilotage, en lecture seule
     * (choix du responsable technique, 14/11/2026 : AUTH-01 ne la précise pas).
     */
    public function homePath(): string
    {
        return match ($this) {
            self::Administrateur, self::Cme, self::Direction => '/pilotage',
            self::Entreprise => '/entreprise',
            self::Apprenant => '/ma-journee',
        };
    }

    /**
     * Permissions du rôle, d'après la matrice des droits (CDC 3.2).
     *
     * L'administrateur reçoit chaque permission explicitement, sans règle « peut tout » :
     * ses propres restrictions (CDC 3.1) restent ainsi vérifiables.
     *
     * @return list<Permission>
     */
    public function permissions(): array
    {
        return match ($this) {
            self::Administrateur => Permission::cases(),
            self::Cme => [
                Permission::ReferentialsManage,
                Permission::ProgramManage,
                Permission::LocationsManage,
                Permission::ProgramView,
                Permission::LearnersView,
                Permission::CvView,
                Permission::CompaniesView,
                Permission::CompaniesProfilesManage,
                Permission::LearnersCompetencesManage,
                Permission::LearnersViewCnie,
                Permission::EvaluationsView,
                Permission::DashboardGlobal,
                Permission::StatsCompanies,
                Permission::StatsLearners,
                Permission::ExportsCreate,
                Permission::NotificationsSend,
                Permission::AlertsNotify,
                Permission::CvUpload,
                Permission::CvHistory,
                Permission::FollowUpView,
                Permission::FollowUpManage,
                Permission::ConventionsManage,
            ],
            self::Direction => [
                Permission::ProgramView,
                Permission::LearnersView,
                Permission::LearnersViewCnie,
                Permission::CvView,
                Permission::CompaniesView,
                Permission::EvaluationsView,
                Permission::DashboardGlobal,
                Permission::StatsCompanies,
                Permission::StatsLearners,
                Permission::ExportsCreate,
                Permission::FollowUpView,
                // Seul droit d'écriture de la Direction (DECISIONS 21/12).
                Permission::ConventionsManage,
            ],
            // Périmètre limité (🔸) : ses événements, ses passages, ses données.
            self::Entreprise => [
                Permission::ProgramView,
                Permission::LearnersView,
                Permission::CvView,
                Permission::CompaniesView,
                Permission::PassagesCreate,
                Permission::EvaluationsUpdate,
                Permission::PassagesCancel,
                Permission::EvaluationsView,
                Permission::StatsCompanies,
                Permission::ExportsCreate,
                Permission::NotificationsSend,
            ],
            // Périmètre limité (🔸) : ses événements, son CV. Ses propres passages
            // (APP-02, sans évaluation ni commentaire) relèvent d'une policy, pas d'une permission.
            self::Apprenant => [
                Permission::ProgramView,
                Permission::CvView,
                Permission::CompaniesView,
            ],
        };
    }
}
