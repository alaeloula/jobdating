<?php

// API JobDating. Préfixe : /api/v1 (bootstrap/app.php).
// Authentification : session par cookie Sanctum + CSRF, sans jeton (CDC 9.5).

use App\Enums\Permission;
use App\Http\Controllers\AlertController;
use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\Auth\ActivationController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\LogoutController;
use App\Http\Controllers\Auth\MeController;
use App\Http\Controllers\Auth\PasswordChangeController;
use App\Http\Controllers\Auth\PasswordLinkRequestController;
use App\Http\Controllers\Auth\PasswordResetController;
use App\Http\Controllers\CompanyController;
use App\Http\Controllers\CompanyImportController;
use App\Http\Controllers\CompanyLearnerController;
use App\Http\Controllers\CvConsultationController;
use App\Http\Controllers\CvController;
use App\Http\Controllers\CvImportController;
use App\Http\Controllers\EventController;
use App\Http\Controllers\EventParticipantController;
use App\Http\Controllers\EventProgramController;
use App\Http\Controllers\ExportLogController;
use App\Http\Controllers\FollowUpController;
use App\Http\Controllers\LearnerController;
use App\Http\Controllers\LearnerImportController;
use App\Http\Controllers\MyCompanyController;
use App\Http\Controllers\MyEvaluationController;
use App\Http\Controllers\MyEventController;
use App\Http\Controllers\MyLearnerPassageController;
use App\Http\Controllers\MyPassageController;
use App\Http\Controllers\MyPassageListController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\PartnershipAgreementController;
use App\Http\Controllers\PassageCorrectionController;
use App\Http\Controllers\ReferentialController;
use App\Http\Controllers\StaffAccountController;
use App\Http\Controllers\StatsController;
use App\Http\Controllers\StatsExportController;
use Illuminate\Support\Facades\Route;

Route::post('/login', LoginController::class)
    ->middleware('throttle:login')
    ->name('auth.login');

// Mots de passe (T-05, AUTH-02 / AUTH-03). Routes publiques ; jamais de jeton dans une adresse.
Route::middleware('no.store')->group(function () {
    // Demandes de lien : même réponse que le compte existe ou non ; limites dans le contrôleur
    // (1 / min par adresse, 10 / min par IP, budget commun).
    Route::post('/password/forgot', [PasswordLinkRequestController::class, 'forgot'])->name('password.forgot');
    Route::post('/activation/resend', [PasswordLinkRequestController::class, 'resendActivation'])->name('activation.resend');

    Route::middleware('throttle:password-token')->group(function () {
        Route::post('/activation/check', [ActivationController::class, 'check'])->name('activation.check');
        Route::post('/activation', [ActivationController::class, 'activate'])->name('activation.activate');
        Route::post('/password/reset/check', [PasswordResetController::class, 'check'])->name('password.reset.check');
        Route::post('/password/reset', [PasswordResetController::class, 'reset'])->name('password.reset');
    });
});

Route::middleware(['auth:sanctum', 'session.valid'])->group(function () {
    Route::post('/logout', LogoutController::class)->name('auth.logout');
    Route::get('/me', MeController::class)->name('auth.me');

    // Changement de son mot de passe (AUTH-03) : les 5 rôles.
    Route::put('/me/password', PasswordChangeController::class)
        ->middleware(['no.store', 'throttle:password-change'])
        ->name('auth.password.change');

    // Journal d'audit (TRA-01) : administrateur uniquement (CDC 3.2).
    Route::middleware('permission:'.Permission::AuditView->value)->group(function () {
        Route::get('/audit-logs', [AuditLogController::class, 'index'])->name('audit-logs.index');
        Route::get('/audit-logs/filters', [AuditLogController::class, 'filters'])->name('audit-logs.filters');
        // Export du journal d'audit et journal des exports (TRA-02, T-61).
        Route::get('/audit-logs/export', [AuditLogController::class, 'export'])
            ->middleware(['permission:'.Permission::ExportsCreate->value, 'no.head', 'throttle:exports'])->name('audit-logs.export');
        Route::get('/export-logs', [ExportLogController::class, 'index'])->name('export-logs.index');
        Route::get('/export-logs/filters', [ExportLogController::class, 'filters'])->name('export-logs.filters');
    });

    // Comptes de l'équipe : CME, Direction, administrateur (ADM-01, T-10). Administrateur seul.
    Route::middleware('permission:'.Permission::UsersManage->value)->group(function () {
        Route::get('/users', [StaffAccountController::class, 'index'])->name('users.index');
        Route::post('/users', [StaffAccountController::class, 'store'])->name('users.store');
        Route::patch('/users/{id}', [StaffAccountController::class, 'update'])->whereNumber('id')->name('users.update');
        Route::delete('/users/{id}', [StaffAccountController::class, 'destroy'])->whereNumber('id')->name('users.destroy');
        Route::post('/users/{id}/deactivate', [StaffAccountController::class, 'deactivate'])->whereNumber('id')->name('users.deactivate');
        Route::post('/users/{id}/reactivate', [StaffAccountController::class, 'reactivate'])->whereNumber('id')->name('users.reactivate');
        Route::post('/users/{id}/restore', [StaffAccountController::class, 'restore'])->whereNumber('id')->name('users.restore');
        Route::post('/users/{id}/resend-activation', [StaffAccountController::class, 'resendActivation'])->whereNumber('id')->name('users.resend-activation');
        Route::post('/users/{id}/reset-password', [StaffAccountController::class, 'resetPassword'])->whereNumber('id')
            ->middleware('no.store')->name('users.reset-password');
    });

    // Entreprises (ADM-02, T-11). Liste, fiche et profils recherchés : administrateur et CME ; consultation
    // sans données du compte : Direction (T-62, `companies.read`) ; gestion du compte et des identifiants :
    // administrateur.
    $manage = 'permission:'.Permission::CompaniesManage->value;
    $read = 'companies.read';

    Route::get('/companies', [CompanyController::class, 'index'])->middleware($read)->name('companies.index');
    Route::get('/companies/username-suggestion', [CompanyController::class, 'usernameSuggestion'])->middleware($manage)->name('companies.username-suggestion');
    Route::get('/companies/{id}', [CompanyController::class, 'show'])->whereNumber('id')->middleware($read)->name('companies.show');
    Route::put('/companies/{id}/profiles', [CompanyController::class, 'profiles'])->whereNumber('id')
        ->middleware('permission:'.Permission::CompaniesProfilesManage->value)->name('companies.profiles');
    Route::get('/companies/{id}/logo', [CompanyController::class, 'logo'])->whereNumber('id')
        ->middleware('permission:'.Permission::CompaniesView->value.'|'.Permission::CompaniesManage->value)->name('companies.logo');

    Route::middleware($manage)->group(function () {
        Route::post('/companies', [CompanyController::class, 'store'])->middleware('no.store')->name('companies.store');
        Route::patch('/companies/{id}', [CompanyController::class, 'update'])->whereNumber('id')->name('companies.update');
        Route::post('/companies/{id}/logo', [CompanyController::class, 'storeLogo'])->whereNumber('id')->name('companies.logo.store');
        Route::delete('/companies/{id}/logo', [CompanyController::class, 'destroyLogo'])->whereNumber('id')->name('companies.logo.destroy');
        Route::post('/companies/{id}/deactivate', [CompanyController::class, 'deactivate'])->whereNumber('id')->name('companies.deactivate');
        Route::post('/companies/{id}/reactivate', [CompanyController::class, 'reactivate'])->whereNumber('id')->name('companies.reactivate');
        Route::post('/companies/{id}/reset-password', [CompanyController::class, 'resetPassword'])->whereNumber('id')
            ->middleware('no.store')->name('companies.reset-password');
        Route::post('/companies/{id}/credentials-printed', [CompanyController::class, 'credentialsPrinted'])->whereNumber('id')
            ->name('companies.credentials-printed');

        // Import des entreprises (ADM-04, T-64) : administrateur.
        Route::get('/company-imports/expected', [CompanyImportController::class, 'expected'])->name('company-imports.expected');
        Route::post('/company-imports/preview', [CompanyImportController::class, 'preview'])->name('company-imports.preview');
        Route::post('/company-imports', [CompanyImportController::class, 'store'])->name('company-imports.store');
        Route::get('/company-imports', [CompanyImportController::class, 'index'])->name('company-imports.index');
        Route::get('/company-imports/{id}', [CompanyImportController::class, 'show'])->whereNumber('id')->name('company-imports.show');
        Route::get('/company-imports/{id}/credentials', [CompanyImportController::class, 'credentials'])->whereNumber('id')
            ->middleware('no.store')->name('company-imports.credentials');
        Route::post('/company-imports/{id}/credentials-printed', [CompanyImportController::class, 'credentialsPrinted'])->whereNumber('id')
            ->name('company-imports.credentials-printed');
        Route::delete('/company-imports/{id}/credentials', [CompanyImportController::class, 'destroyCredentials'])->whereNumber('id')
            ->name('company-imports.credentials.destroy');
    });

    // Événements (ADM-05, T-14) : administrateur.
    Route::middleware('permission:'.Permission::EventsManage->value)->group(function () {
        Route::get('/events', [EventController::class, 'index'])->name('events.index');
        Route::post('/events', [EventController::class, 'store'])->name('events.store');
        Route::delete('/events/current', [EventController::class, 'unsetCurrent'])->name('events.current.unset');
        Route::get('/events/{id}', [EventController::class, 'show'])->whereNumber('id')->name('events.show');
        Route::patch('/events/{id}', [EventController::class, 'update'])->whereNumber('id')->name('events.update');
        Route::delete('/events/{id}', [EventController::class, 'destroy'])->whereNumber('id')->name('events.destroy');
        Route::post('/events/{id}/current', [EventController::class, 'setCurrent'])->whereNumber('id')->name('events.current.set');
        Route::post('/events/{id}/archive', [EventController::class, 'archive'])->whereNumber('id')->name('events.archive');
        Route::post('/events/{id}/unarchive', [EventController::class, 'unarchive'])->whereNumber('id')->name('events.unarchive');
    });
    Route::get('/event-options', [EventController::class, 'options'])->middleware($manage)->name('events.options');
    Route::get('/events/current/summary', [EventController::class, 'currentSummary'])
        ->middleware('permission:'.Permission::LocationsManage->value)->name('events.current.summary');

    // Participants (ADM-07, T-14) : ajouts et retraits par l'administrateur ; emplacements aussi par la CME.
    Route::get('/events/{id}/companies', [EventParticipantController::class, 'companies'])->whereNumber('id')
        ->middleware('permission:'.Permission::ParticipantsManage->value.'|'.Permission::LocationsManage->value)->name('events.companies');
    Route::patch('/events/{id}/companies/{company}/location', [EventParticipantController::class, 'updateLocation'])
        ->whereNumber(['id', 'company'])->middleware('permission:'.Permission::LocationsManage->value)->name('events.companies.location');
    Route::middleware('permission:'.Permission::ParticipantsManage->value)->group(function () {
        Route::get('/events/{id}/available-companies', [EventParticipantController::class, 'availableCompanies'])->whereNumber('id')->name('events.companies.available');
        Route::post('/events/{id}/companies', [EventParticipantController::class, 'addCompanies'])->whereNumber('id')->name('events.companies.add');
        Route::delete('/events/{id}/companies/{company}', [EventParticipantController::class, 'removeCompany'])->whereNumber(['id', 'company'])->name('events.companies.remove');
        Route::delete('/events/{id}/learners/{learner}', [EventParticipantController::class, 'removeLearner'])->whereNumber(['id', 'learner'])->name('events.learners.remove');
        Route::post('/events/{id}/learners/{learner}/reinstate', [EventParticipantController::class, 'reinstateLearner'])->whereNumber(['id', 'learner'])->name('events.learners.reinstate');
    });

    // Programme de l'événement (ADM-08, T-15). Lecture : RÔLES administrateur, CME et Direction (`program.view`
    // appartient aux cinq rôles) ; gestion : `program.manage`. Hors du groupe `events.manage`.
    Route::middleware(['role:administrateur|cme|direction', 'permission:'.Permission::ProgramView->value])->group(function () {
        Route::get('/events/current/program', [EventProgramController::class, 'current'])->name('events.current.program');
        Route::get('/events/{id}/program', [EventProgramController::class, 'index'])->whereNumber('id')->name('events.program');
    });
    Route::middleware(['role:administrateur|cme', 'permission:'.Permission::ProgramManage->value])->group(function () {
        Route::post('/events/{id}/program', [EventProgramController::class, 'store'])->whereNumber('id')->name('events.program.store');
        Route::patch('/events/{id}/program/{item}', [EventProgramController::class, 'update'])->whereNumber(['id', 'item'])->name('events.program.update');
        Route::delete('/events/{id}/program/{item}', [EventProgramController::class, 'destroy'])->whereNumber(['id', 'item'])->name('events.program.destroy');
    });

    // Événement du compte connecté (ENT-01, APP-00) : le courant, pour son propriétaire uniquement.
    Route::get('/me/company-event', [MyEventController::class, 'company'])->name('me.company-event');
    Route::get('/me/learner-event', [MyEventController::class, 'learner'])->name('me.learner-event');
    // « Mes passages » de l'apprenant (APP-02, T-40b) : SES passages, sans aucune donnée d'évaluation.
    Route::get('/me/learner-passages', [MyLearnerPassageController::class, 'index'])->middleware('role:apprenant')->name('me.learner-passages');

    // « Apprenants » de l'entreprise (ENT-02, T-23) : inscrits à l'événement COURANT, si elle y participe.
    Route::middleware(['role:entreprise', 'permission:'.Permission::LearnersView->value])->group(function () {
        Route::get('/me/event-learners', [CompanyLearnerController::class, 'index'])->name('me.event-learners');
        // Fiche et lien du CV (ENT-03, T-24) : même périmètre ; inexistant ou hors périmètre → même 404.
        Route::get('/me/event-learners/{id}', [CompanyLearnerController::class, 'show'])->whereNumber('id')->name('me.event-learners.show');
        Route::post('/me/event-learners/{id}/cv/link', [CvConsultationController::class, 'companyLink'])->whereNumber('id')
            ->middleware(['permission:'.Permission::CvView->value, 'no.store'])->name('me.event-learners.cv.link');
    });

    // Passages de l'entreprise (ENT-04, T-30) : rôle entreprise ET permission ; entreprise et événement
    // courant déduits du compte ; inexistant, étranger ou hors événement courant → même 404.
    Route::middleware('role:entreprise')->group(function () {
        Route::middleware('permission:'.Permission::PassagesCreate->value)->group(function () {
            // « Mes passages » et résumé du tableau de bord (ENT-01, ENT-07, T-33) : lecture seule.
            Route::get('/me/passages', [MyPassageListController::class, 'index'])->name('me.passages.index');
            Route::get('/me/passages/summary', [MyPassageListController::class, 'summary'])->name('me.passages.summary');
            // Export de « Mes passages » (ENT-09, T-61) : mêmes barrières que la liste, plus exports.create.
            Route::get('/me/passages/export', [MyPassageListController::class, 'export'])
                ->middleware(['permission:'.Permission::ExportsCreate->value, 'no.head', 'throttle:exports'])->name('me.passages.export');
            Route::post('/me/passages', [MyPassageController::class, 'store'])->name('me.passages.store');
            Route::get('/me/passages/{id}', [MyPassageController::class, 'show'])->whereNumber('id')->name('me.passages.show');
            Route::post('/me/passages/{id}/finish', [MyPassageController::class, 'finish'])->whereNumber('id')->name('me.passages.finish');
        });
        Route::post('/me/passages/{id}/cancel', [MyPassageController::class, 'cancel'])->whereNumber('id')
            ->middleware('permission:'.Permission::PassagesCancel->value)->name('me.passages.cancel');
        // Grille d'évaluation et recruteurs (ENT-05, T-31) : jour J, passage « À évaluer » de l'entreprise.
        Route::middleware('permission:'.Permission::EvaluationsUpdate->value)->group(function () {
            Route::patch('/me/passages/{id}/evaluation', [MyEvaluationController::class, 'save'])->whereNumber('id')->name('me.passages.evaluation');
            Route::get('/me/evaluation-options', [MyEvaluationController::class, 'options'])->name('me.evaluation-options');
            Route::post('/me/recruiters', [MyEvaluationController::class, 'addRecruiter'])->name('me.recruiters.store');
        });
    });

    // « Mon CV » de l'apprenant (APP-03, T-21) : état et lien de SON CV seulement.
    Route::middleware(['role:apprenant', 'permission:'.Permission::CvView->value])->group(function () {
        Route::get('/me/cv', [CvConsultationController::class, 'mine'])->name('me.cv');
        Route::post('/me/cv/link', [CvConsultationController::class, 'mineLink'])->middleware('no.store')->name('me.cv.link');
    });

    // Fichier du CV par lien signé (T-21) : session obligatoire, compte et version du lien, droits relus.
    Route::get('/cv-files/{cv}', [CvConsultationController::class, 'file'])->whereNumber('cv')->name('cv.file');

    // Apprenants (ADM-03, T-12). Limités aux RÔLES administrateur, CME et Direction : l'entreprise
    // a `learners.view` pour T-23 (participants de ses événements) et n'accède jamais à ces routes.
    Route::middleware(['role:administrateur|cme|direction', 'permission:'.Permission::LearnersView->value])->group(function () {
        Route::post('/learners/search', [LearnerController::class, 'search'])->name('learners.search');
        Route::get('/learners/{id}', [LearnerController::class, 'show'])->whereNumber('id')->name('learners.show');

        Route::middleware('permission:'.Permission::LearnersCompetencesManage->value)->group(function () {
            Route::post('/learners/selection/count', [LearnerController::class, 'selectionCount'])->name('learners.selection.count');
            Route::put('/learners/{id}/competences', [LearnerController::class, 'competences'])->whereNumber('id')->name('learners.competences');
            Route::post('/learners/bulk-competences', [LearnerController::class, 'bulkCompetences'])->name('learners.bulk-competences');
        });

        Route::middleware('permission:'.Permission::LearnersUpdate->value)->group(function () {
            Route::post('/learners', [LearnerController::class, 'store'])->middleware('no.store')->name('learners.store');
            Route::put('/learners/{id}', [LearnerController::class, 'update'])->whereNumber('id')->name('learners.update');
            Route::post('/learners/{id}/reset-password', [LearnerController::class, 'resetPassword'])->whereNumber('id')
                ->middleware('no.store')->name('learners.reset-password');
            Route::post('/learners/{id}/deactivate', [LearnerController::class, 'deactivate'])->whereNumber('id')->name('learners.deactivate');
            Route::post('/learners/{id}/reactivate', [LearnerController::class, 'reactivate'])->whereNumber('id')->name('learners.reactivate');
            Route::delete('/learners/{id}', [LearnerController::class, 'destroy'])->whereNumber('id')->name('learners.destroy');
            Route::post('/learners/{id}/restore', [LearnerController::class, 'restore'])->whereNumber('id')->name('learners.restore');
            Route::post('/learners/bulk-deactivate', [LearnerController::class, 'bulkDeactivate'])->name('learners.bulk-deactivate');
        });

        // CV (CV-01, CV-04, T-20) : administrateur et CME. La Direction voit l'état dans la fiche, sans action.
        Route::middleware('permission:'.Permission::CvUpload->value)->group(function () {
            Route::post('/learners/{id}/cv', [CvController::class, 'upload'])->whereNumber('id')->name('learners.cv.upload');
            Route::delete('/learners/{id}/cv', [CvController::class, 'remove'])->whereNumber('id')->name('learners.cv.remove');
            // Import immédiat d'un apprenant depuis la plateforme CME (CV-02, T-22).
            Route::post('/learners/{id}/cv/import', [CvImportController::class, 'importOne'])->whereNumber('id')->name('learners.cv.import');
        });
        Route::get('/learners/{id}/cv/history', [CvController::class, 'history'])->whereNumber('id')
            ->middleware('permission:'.Permission::CvHistory->value)->name('learners.cv.history');
        // Consultation (CV-03, T-21) : lien temporaire ; droits fins dans CvAccess (Direction comprise).
        Route::post('/learners/{id}/cv/link', [CvConsultationController::class, 'link'])->whereNumber('id')
            ->middleware(['permission:'.Permission::CvView->value, 'no.store'])->name('learners.cv.link');
    });

    // Statistiques (STAT-01 à 04, T-60) : RÔLES administrateur, CME et Direction (lecture, T-62). L'entreprise a
    // `stats.companies` et `evaluations.view` pour ses propres écrans et n'accède jamais à ces routes.
    Route::middleware('role:administrateur|cme|direction')->prefix('stats')->group(function () {
        Route::middleware('permission:'.Permission::DashboardGlobal->value)->group(function () {
            Route::get('/overview', [StatsController::class, 'overview'])->name('stats.overview');
            Route::get('/options', [StatsController::class, 'options'])->name('stats.options');
            Route::get('/learner-options', [StatsController::class, 'learnerOptions'])->name('stats.learner-options');
        });
        Route::middleware('permission:'.Permission::StatsCompanies->value)->group(function () {
            Route::get('/companies', [StatsController::class, 'companies'])->name('stats.companies');
            Route::get('/companies/{id}', [StatsController::class, 'company'])->where('id', '[1-9][0-9]{0,17}')
                ->middleware('permission:'.Permission::EvaluationsView->value)->name('stats.companies.show');
        });
        // Export (STAT-05, T-61) : + `exports.create` et limiteur ; permissions de chaque vue vérifiées par le contrôleur.
        Route::get('/export', [StatsExportController::class, 'export'])
            ->middleware(['permission:'.Permission::ExportsCreate->value, 'no.head', 'throttle:exports'])->name('stats.export');
        Route::middleware('permission:'.Permission::StatsLearners->value)->group(function () {
            Route::get('/learners', [StatsController::class, 'learners'])->name('stats.learners');
            Route::get('/learners/{id}', [StatsController::class, 'learner'])->where('id', '[1-9][0-9]{0,17}')
                ->middleware('permission:'.Permission::EvaluationsView->value)->name('stats.learners.show');
        });
    });

    // Suivi des passages (T-44 ; DECISIONS 16/11, 20/11) : RÔLES administrateur, CME, Direction ET `follow_up.view` ;
    // statut et commentaires : `follow_up.manage` (administrateur, CME) ; jamais l'entreprise ni l'apprenant.
    $passageId = '[1-9][0-9]{0,17}';
    Route::middleware(['role:administrateur|cme|direction', 'permission:'.Permission::FollowUpView->value])->prefix('follow-ups')
        ->group(function () use ($passageId) {
            Route::get('/', [FollowUpController::class, 'index'])->name('follow-ups.index');
            Route::get('/options', [FollowUpController::class, 'options'])->name('follow-ups.options');
            Route::get('/export', [FollowUpController::class, 'export'])
                ->middleware(['permission:'.Permission::ExportsCreate->value, 'no.head', 'throttle:exports'])->name('follow-ups.export');
            Route::get('/{passage}', [FollowUpController::class, 'show'])->where('passage', $passageId)->name('follow-ups.show');
            Route::middleware('permission:'.Permission::FollowUpManage->value)->group(function () use ($passageId) {
                Route::patch('/{passage}/status', [FollowUpController::class, 'status'])->where('passage', $passageId)->name('follow-ups.status');
                Route::post('/{passage}/comments', [FollowUpController::class, 'addComment'])->where('passage', $passageId)->name('follow-ups.comments.store');
                Route::patch('/{passage}/comments/{comment}', [FollowUpController::class, 'updateComment'])
                    ->where(['passage' => $passageId, 'comment' => $passageId])->name('follow-ups.comments.update');
                Route::delete('/{passage}/comments/{comment}', [FollowUpController::class, 'deleteComment'])
                    ->where(['passage' => $passageId, 'comment' => $passageId])->name('follow-ups.comments.destroy');
            });
        });

    // Régularisation d'un passage (ADM-10, T-43 ; DECISIONS 28/12) : ADMINISTRATEUR seulement ET la permission de chaque
    // action. Le rôle est indispensable : l'entreprise a aussi `passages.create`, pour ses propres routes.
    Route::middleware('role:administrateur')->prefix('passage-corrections')->group(function () use ($passageId) {
        // Inscrits proposés à la création ET au changement d'apprenant : l'une des deux permissions suffit.
        Route::get('/options', [PassageCorrectionController::class, 'options'])
            ->middleware('permission:'.Permission::PassagesCreate->value.'|'.Permission::PassagesChangeLearner->value)->name('passage-corrections.options');
        Route::post('/', [PassageCorrectionController::class, 'store'])
            ->middleware('permission:'.Permission::PassagesCreate->value)->name('passage-corrections.store');
        Route::middleware('permission:'.Permission::EvaluationsUpdate->value)->group(function () use ($passageId) {
            Route::get('/{id}', [PassageCorrectionController::class, 'show'])->where('id', $passageId)->name('passage-corrections.show');
            Route::patch('/{id}/evaluation', [PassageCorrectionController::class, 'evaluation'])->where('id', $passageId)->name('passage-corrections.evaluation');
            Route::post('/{id}/finish', [PassageCorrectionController::class, 'finish'])->where('id', $passageId)->name('passage-corrections.finish');
        });
        Route::patch('/{id}/learner', [PassageCorrectionController::class, 'learner'])->where('id', $passageId)
            ->middleware('permission:'.Permission::PassagesChangeLearner->value)->name('passage-corrections.learner');
        Route::post('/{id}/cancel', [PassageCorrectionController::class, 'cancel'])->where('id', $passageId)
            ->middleware('permission:'.Permission::PassagesCancel->value)->name('passage-corrections.cancel');
    });

    // Alertes (NOTIF-02, STAT-06 ; T-42, DECISIONS 23/12) : lecture pour les trois rôles de pilotage.
    Route::middleware(['role:administrateur|cme|direction', 'permission:'.Permission::DashboardGlobal->value])->prefix('alerts')->group(function () {
        Route::get('/', [AlertController::class, 'index'])->name('alerts.index');
        Route::middleware(['role:administrateur|cme', 'permission:'.Permission::AlertsNotify->value])->group(function () {
            Route::get('/notify-preview', [AlertController::class, 'preview'])->name('alerts.preview');
            Route::post('/notify', [AlertController::class, 'notify'])->name('alerts.notify');
        });
        Route::put('/settings', [AlertController::class, 'updateSettings'])
            ->middleware(['role:administrateur', 'permission:'.Permission::AlertsSettings->value])->name('alerts.settings');
    });

    // Conventions de partenariat (T-66 ; DECISIONS 21/12) : administrateur, CME, Direction ; jamais l'entreprise ni l'apprenant.
    Route::middleware(['role:administrateur|cme|direction', 'permission:'.Permission::ConventionsManage->value])->prefix('conventions')
        ->group(function () use ($passageId) {
            Route::get('/', [PartnershipAgreementController::class, 'index'])->name('conventions.index');
            Route::post('/', [PartnershipAgreementController::class, 'store'])->name('conventions.store');
            Route::patch('/{convention}', [PartnershipAgreementController::class, 'update'])->where('convention', $passageId)->name('conventions.update');
            Route::delete('/{convention}', [PartnershipAgreementController::class, 'destroy'])->where('convention', $passageId)->name('conventions.destroy');
        });

    // Notifications internes (NOTIF-01, T-41) : chacun lit les siennes ; administrateur, CME et entreprise envoient.
    Route::prefix('notifications')->group(function () use ($passageId) {
        Route::get('/', [NotificationController::class, 'index'])->name('notifications.index');
        Route::get('/unread-count', [NotificationController::class, 'unreadCount'])->name('notifications.unread-count');
        Route::post('/read-all', [NotificationController::class, 'readAll'])->name('notifications.read-all');
        Route::patch('/{notification}/read', [NotificationController::class, 'read'])->where('notification', $passageId)->name('notifications.read');
        Route::middleware(['role:administrateur|cme|entreprise', 'permission:'.Permission::NotificationsSend->value])->group(function () {
            Route::get('/recipients-count', [NotificationController::class, 'recipientsCount'])->name('notifications.recipients-count');
            Route::post('/', [NotificationController::class, 'store'])->name('notifications.store');
        });
        Route::middleware(['role:administrateur|cme', 'permission:'.Permission::NotificationsSend->value])->group(function () {
            Route::get('/sent', [NotificationController::class, 'sent'])->name('notifications.sent');
            Route::get('/options', [NotificationController::class, 'options'])->name('notifications.options');
        });
    });

    // Import de groupe des CV depuis la plateforme CME (CV-02, T-22) : administrateur et CME.
    Route::middleware(['role:administrateur|cme', 'permission:'.Permission::CvUpload->value])->group(function () {
        Route::post('/cv-imports/count', [CvImportController::class, 'count'])->name('cv-imports.count');
        Route::post('/cv-imports', [CvImportController::class, 'store'])->name('cv-imports.store');
        Route::get('/cv-imports/latest', [CvImportController::class, 'latest'])->name('cv-imports.latest');
        Route::get('/cv-imports/{id}', [CvImportController::class, 'show'])->whereNumber('id')->name('cv-imports.show');
    });

    // Import des apprenants (ADM-04, T-13) : permission `learners.import` seule (décision 13 du 20/11).
    Route::middleware('permission:'.Permission::LearnersImport->value)->group(function () {
        Route::post('/learner-imports/preview', [LearnerImportController::class, 'preview'])->name('learner-imports.preview');
        Route::post('/learner-imports', [LearnerImportController::class, 'store'])->name('learner-imports.store');
        Route::get('/learner-imports', [LearnerImportController::class, 'index'])->name('learner-imports.index');
        Route::get('/learner-imports/{id}', [LearnerImportController::class, 'show'])->whereNumber('id')->name('learner-imports.show');
        Route::get('/learner-imports/{id}/passwords', [LearnerImportController::class, 'passwords'])->whereNumber('id')
            ->middleware('no.store')->name('learner-imports.passwords');
        Route::delete('/learner-imports/{id}/passwords', [LearnerImportController::class, 'destroyPasswords'])->whereNumber('id')
            ->name('learner-imports.passwords.destroy');
    });

    // Fiche de l'entreprise connectée (ENT-08) : description et site web.
    Route::get('/me/company', [MyCompanyController::class, 'show'])->name('me.company');
    Route::put('/me/company', [MyCompanyController::class, 'update'])->name('me.company.update');

    // Référentiels (ADM-09). Lecture des options : tout utilisateur connecté.
    Route::get('/referentials/{type}/options', [ReferentialController::class, 'options'])->name('referentials.options');

    // Gestion : administrateur et équipe CME (CDC 3.2). Aucune suppression (décision du 16/11/2026).
    Route::middleware('permission:'.Permission::ReferentialsManage->value)->group(function () {
        Route::get('/referentials/{type}', [ReferentialController::class, 'index'])->name('referentials.index');
        Route::post('/referentials/{type}', [ReferentialController::class, 'store'])->name('referentials.store');
        Route::put('/referentials/{type}/order', [ReferentialController::class, 'order'])->name('referentials.order');
        Route::patch('/referentials/{type}/{id}', [ReferentialController::class, 'update'])->whereNumber('id')->name('referentials.update');
    });
});
