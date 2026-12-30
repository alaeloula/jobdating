<?php

namespace App\Enums;

/**
 * Actions journalisées (TRA-01). Les actions des tâches suivantes (passages, évaluations,
 * CV, imports, exports) s'ajouteront ici, avec leur catégorie et leur libellé.
 */
enum AuditAction: string
{
    case LoginSucceeded = 'auth.login_succeeded';
    case LoginFailed = 'auth.login_failed';
    case LoginThrottled = 'auth.login_throttled';
    case Logout = 'auth.logout';

    case AccountCreated = 'account.created';
    case AccountUpdated = 'account.updated';
    case AccountDeactivated = 'account.deactivated';
    case AccountReactivated = 'account.reactivated';
    case AccountDeleted = 'account.deleted';
    case AccountRestored = 'account.restored';
    case RoleChanged = 'account.role_changed';
    case ActivationLinkSent = 'account.activation_link_sent';
    case PasswordResetLinkSent = 'account.password_reset_link_sent';
    case LinkEmailFailed = 'account.link_email_failed';
    case AccountActivated = 'account.activated';
    case PasswordReset = 'account.password_reset';
    case PasswordChanged = 'account.password_changed';
    case CompanyCreated = 'company.created';
    case CompanyUpdated = 'company.updated';
    case CompanyProfilesUpdated = 'company.profiles_updated';
    case CompanyCredentialsPrinted = 'company.credentials_printed';

    case LearnerCreated = 'learner.created';
    case LearnerUpdated = 'learner.updated';
    case LearnerCompetencesUpdated = 'learner.competences_updated';
    case LearnerBulkDeactivated = 'learner.bulk_deactivated';
    case LearnerBulkCompetenceAdded = 'learner.bulk_competence_added';
    // Valeur HISTORIQUE, plus jamais écrite (décision du 19/11 : plus de journalisation de chaque
    // consultation de la CNIE). Conservée pour lire les anciennes lignes du journal (contre-revue T-12, constat 7).
    case LearnerCnieViewed = 'learner.cnie_viewed';

    case LearnerImportConfirmed = 'learner_import.confirmed';
    case LearnerImportCompleted = 'learner_import.completed';
    case LearnerImportFailed = 'learner_import.failed';
    case LearnerImportPasswordsDownloaded = 'learner_import.passwords_downloaded';
    case LearnerImportPasswordsDeleted = 'learner_import.passwords_deleted';

    case CompanyImportConfirmed = 'company_import.confirmed';
    case CompanyImportCompleted = 'company_import.completed';
    case CompanyImportFailed = 'company_import.failed';
    case CompanyImportCredentialsViewed = 'company_import.credentials_viewed';
    case CompanyImportCredentialsPrinted = 'company_import.credentials_printed';
    case CompanyImportCredentialsDeleted = 'company_import.credentials_deleted';

    // Fichier d'export préparé pour téléchargement (TRA-01 et TRA-02, T-61) ; détail dans export_logs.
    case ExportPrepared = 'export.prepared';

    case CvUploaded = 'cv.uploaded';
    case CvReplaced = 'cv.replaced';
    case CvRemoved = 'cv.removed';
    case CvImported = 'cv.imported';
    case CvImportCompleted = 'cv_import.completed';
    case CvImportFailed = 'cv_import.failed';
    case CvViewed = 'cv.viewed';
    case CvDownloaded = 'cv.downloaded';

    case EventCreated = 'event.created';
    case EventUpdated = 'event.updated';
    case EventCurrentSet = 'event.current_set';
    case EventCurrentUnset = 'event.current_unset';
    case EventArchived = 'event.archived';
    case EventUnarchived = 'event.unarchived';
    case EventDeleted = 'event.deleted';
    case EventCompanyAdded = 'event_company.added';
    case EventCompanyRemoved = 'event_company.removed';
    case EventCompanyLocationUpdated = 'event_company.location_updated';
    case EventLearnerRemoved = 'event_learner.removed';
    case EventLearnerReinstated = 'event_learner.reinstated';
    // Programme de l'événement (ADM-08, T-15).
    case ProgramItemCreated = 'program.item_created';
    case ProgramItemUpdated = 'program.item_updated';
    case ProgramItemDeleted = 'program.item_deleted';

    // Passages (ENT-04, T-30). Jamais de donnée d'évaluation dans ces lignes.
    case PassageStarted = 'passage.started';
    case PassageFinished = 'passage.finished';
    case PassageCancelled = 'passage.cancelled';
    // Régularisation par l'administrateur (ADM-10, T-43).
    case PassageCreatedByAdmin = 'passage.created_by_admin';
    case PassageLearnerChanged = 'passage.learner_changed';
    // Évaluations (ENT-05, T-31) : une ligne par sauvegarde qui change quelque chose (RG-EVA-06).
    case EvaluationUpdated = 'evaluation.updated';

    // Suivi des passages par l'équipe CME (T-44) : jamais le texte d'un commentaire dans le journal.
    case FollowUpStatusChanged = 'follow_up.status_changed';
    case FollowUpCommentAdded = 'follow_up.comment_added';
    case FollowUpCommentUpdated = 'follow_up.comment_updated';
    case FollowUpCommentDeleted = 'follow_up.comment_deleted';
    // Conventions de partenariat (T-66) : jamais le texte de la remarque.
    case AgreementCreated = 'agreement.created';
    case AgreementUpdated = 'agreement.updated';
    case AgreementDeleted = 'agreement.deleted';
    // Notifications internes (T-41) : jamais le titre ni le message.
    case NotificationSent = 'notification.sent';
    // Réglages des alertes (T-42).
    case AlertSettingsUpdated = 'alert.settings_updated';
    // Recruteurs de l'entreprise (RG-EVA-12, T-31).
    case CompanyRecruiterAdded = 'company.recruiter_added';

    case ReferentialCreated = 'referential.created';
    case ReferentialUpdated = 'referential.updated';
    case ReferentialDeactivated = 'referential.deactivated';
    case ReferentialReactivated = 'referential.reactivated';
    case ReferentialReordered = 'referential.reordered';

    public function category(): AuditCategory
    {
        return match ($this) {
            self::LoginSucceeded, self::LoginFailed, self::LoginThrottled, self::Logout => AuditCategory::Connexions,
            self::AccountCreated, self::AccountUpdated, self::AccountDeactivated, self::AccountReactivated,
            self::AccountDeleted, self::AccountRestored, self::RoleChanged, self::ActivationLinkSent,
            self::PasswordResetLinkSent, self::LinkEmailFailed, self::AccountActivated, self::PasswordReset,
            self::PasswordChanged => AuditCategory::Comptes,
            self::CompanyCreated, self::CompanyUpdated, self::CompanyProfilesUpdated,
            self::CompanyCredentialsPrinted, self::CompanyRecruiterAdded => AuditCategory::Entreprises,
            self::LearnerCreated, self::LearnerUpdated, self::LearnerCompetencesUpdated,
            self::LearnerBulkDeactivated, self::LearnerBulkCompetenceAdded => AuditCategory::Apprenants,
            self::LearnerCnieViewed => AuditCategory::Cnie,
            self::LearnerImportConfirmed, self::LearnerImportCompleted, self::LearnerImportFailed,
            self::LearnerImportPasswordsDownloaded, self::LearnerImportPasswordsDeleted,
            self::CompanyImportConfirmed, self::CompanyImportCompleted, self::CompanyImportFailed,
            self::CompanyImportCredentialsViewed, self::CompanyImportCredentialsPrinted,
            self::CompanyImportCredentialsDeleted, self::ExportPrepared => AuditCategory::ImportsExports,
            self::CvUploaded, self::CvReplaced, self::CvRemoved, self::CvViewed, self::CvDownloaded,
            self::CvImported, self::CvImportCompleted, self::CvImportFailed => AuditCategory::Cv,
            self::EventCreated, self::EventUpdated, self::EventCurrentSet, self::EventCurrentUnset,
            self::EventArchived, self::EventUnarchived, self::EventDeleted, self::EventCompanyAdded,
            self::EventCompanyRemoved, self::EventCompanyLocationUpdated, self::EventLearnerRemoved,
            self::EventLearnerReinstated, self::ProgramItemCreated, self::ProgramItemUpdated,
            self::ProgramItemDeleted => AuditCategory::Evenements,
            self::AgreementCreated, self::AgreementUpdated, self::AgreementDeleted => AuditCategory::Entreprises,
            self::NotificationSent, self::AlertSettingsUpdated => AuditCategory::Notifications,
            self::PassageStarted, self::PassageFinished, self::PassageCancelled, self::PassageCreatedByAdmin,
            self::PassageLearnerChanged, self::EvaluationUpdated,
            self::FollowUpStatusChanged, self::FollowUpCommentAdded, self::FollowUpCommentUpdated,
            self::FollowUpCommentDeleted => AuditCategory::Passages,
            self::ReferentialCreated, self::ReferentialUpdated, self::ReferentialDeactivated,
            self::ReferentialReactivated, self::ReferentialReordered => AuditCategory::Referentiels,
        };
    }

    public function label(): string
    {
        return match ($this) {
            self::LoginSucceeded => 'Connexion réussie',
            self::LoginFailed => 'Connexion refusée',
            self::LoginThrottled => 'Connexion bloquée (trop de tentatives)',
            self::Logout => 'Déconnexion',
            self::AccountCreated => 'Compte créé',
            self::AccountUpdated => 'Compte modifié',
            self::AccountDeactivated => 'Compte désactivé',
            self::AccountReactivated => 'Compte réactivé',
            self::AccountDeleted => 'Compte supprimé',
            self::AccountRestored => 'Compte restauré',
            self::RoleChanged => 'Rôle modifié',
            self::ActivationLinkSent => 'Lien d’activation remis à la messagerie',
            self::PasswordResetLinkSent => 'Lien de réinitialisation remis à la messagerie',
            self::LinkEmailFailed => 'Échec de remise d’un e-mail de lien',
            self::AccountActivated => 'Compte activé',
            self::PasswordReset => 'Mot de passe réinitialisé',
            self::PasswordChanged => 'Mot de passe changé',
            self::CompanyCreated => 'Entreprise créée',
            self::CompanyUpdated => 'Fiche entreprise modifiée',
            self::CompanyProfilesUpdated => 'Profils recherchés modifiés',
            self::CompanyCredentialsPrinted => 'Fiche de connexion imprimée',
            self::LearnerCreated => 'Apprenant créé',
            self::LearnerUpdated => 'Fiche apprenant modifiée',
            self::LearnerCompetencesUpdated => 'Compétences de l’apprenant modifiées',
            self::LearnerBulkDeactivated => 'Apprenants désactivés en masse',
            self::LearnerBulkCompetenceAdded => 'Compétence ajoutée à une sélection d’apprenants',
            self::LearnerCnieViewed => 'CNIE consultée (ancienne version)',
            self::LearnerImportConfirmed => 'Import d’apprenants confirmé',
            self::LearnerImportCompleted => 'Import d’apprenants terminé',
            self::LearnerImportFailed => 'Import d’apprenants en échec',
            self::LearnerImportPasswordsDownloaded => 'Fichier des mots de passe téléchargé',
            self::LearnerImportPasswordsDeleted => 'Fichier des mots de passe supprimé',
            self::CompanyImportConfirmed => 'Import d’entreprises confirmé',
            self::CompanyImportCompleted => 'Import d’entreprises terminé',
            self::CompanyImportFailed => 'Import d’entreprises en échec',
            self::CompanyImportCredentialsViewed => 'Fiches de connexion de l’import affichées',
            self::CompanyImportCredentialsPrinted => 'Fiches de connexion de l’import imprimées',
            self::CompanyImportCredentialsDeleted => 'Mots de passe de l’import supprimés',
            self::ExportPrepared => 'Export préparé',
            self::CvUploaded => 'CV téléversé',
            self::CvReplaced => 'CV remplacé',
            self::CvRemoved => 'CV retiré',
            self::CvViewed => 'CV consulté',
            self::CvDownloaded => 'CV téléchargé',
            self::CvImported => 'CV importé depuis la plateforme CME',
            self::CvImportCompleted => 'Import de CV (plateforme CME) terminé',
            self::CvImportFailed => 'Import de CV (plateforme CME) en échec',
            self::EventCreated => 'Événement créé',
            self::EventUpdated => 'Événement modifié',
            self::EventCurrentSet => 'Événement désigné comme courant',
            self::EventCurrentUnset => 'Statut courant retiré',
            self::EventArchived => 'Événement archivé',
            self::EventUnarchived => 'Événement désarchivé',
            self::EventDeleted => 'Événement supprimé',
            self::EventCompanyAdded => 'Entreprise ajoutée à un événement',
            self::EventCompanyRemoved => 'Entreprise retirée d’un événement',
            self::EventCompanyLocationUpdated => 'Emplacement d’une entreprise modifié',
            self::EventLearnerRemoved => 'Apprenant retiré d’un événement',
            self::EventLearnerReinstated => 'Apprenant réinscrit à un événement',
            self::ProgramItemCreated => 'Programme : créneau ajouté',
            self::ProgramItemUpdated => 'Programme : créneau modifié',
            self::ProgramItemDeleted => 'Programme : créneau supprimé',
            self::PassageStarted => 'Entretien démarré (passage créé)',
            self::PassageFinished => 'Entretien terminé',
            self::PassageCancelled => 'Passage annulé',
            self::PassageCreatedByAdmin => 'Passage créé par l’administration',
            self::PassageLearnerChanged => 'Apprenant du passage changé',
            self::EvaluationUpdated => 'Évaluation enregistrée',
            self::FollowUpStatusChanged => 'Statut de suivi modifié',
            self::FollowUpCommentAdded => 'Commentaire de suivi ajouté',
            self::FollowUpCommentUpdated => 'Commentaire de suivi corrigé',
            self::FollowUpCommentDeleted => 'Commentaire de suivi supprimé',
            self::AgreementCreated => 'Convention ajoutée',
            self::AgreementUpdated => 'Convention corrigée',
            self::AgreementDeleted => 'Convention supprimée',
            self::NotificationSent => 'Notification envoyée',
            self::AlertSettingsUpdated => 'Réglages des alertes modifiés',
            self::CompanyRecruiterAdded => 'Recruteur ajouté par l’entreprise',
            self::ReferentialCreated => 'Référentiel : valeur ajoutée',
            self::ReferentialUpdated => 'Référentiel : valeur modifiée',
            self::ReferentialDeactivated => 'Référentiel : valeur désactivée',
            self::ReferentialReactivated => 'Référentiel : valeur réactivée',
            self::ReferentialReordered => 'Référentiel : ordre modifié',
        };
    }
}
