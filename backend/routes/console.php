<?php

use App\Models\ExportLog;
use App\Services\Alerts\AlertChecker;
use App\Services\AuditLogger;
use App\Services\FollowUps\FollowUpReminderNotifier;
use App\Services\FollowUps\FollowUpReminderService;
use App\Services\Passwords\PasswordTokenService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Purge annuelle du journal d'audit (EXI-DATA-02) : supprime uniquement les lignes du journal
// d'audit de plus d'un an. Aucune autre donnée de la base n'est touchée.
Artisan::command('audit:purge', function (AuditLogger $audit) {
    $count = $audit->purge();
    $this->info("Journal d'audit : {$count} ligne(s) de plus d'un an supprimée(s).");
})->purpose("Supprime les lignes du journal d'audit de plus d'un an (et rien d'autre)");

Schedule::command('audit:purge')->dailyAt('03:00')->withoutOverlapping();

// Liens d'activation et de réinitialisation expirés (T-05) : suppression, sans journal.
Artisan::command('password-tokens:purge', function (PasswordTokenService $tokens) {
    $count = $tokens->purgeExpired();
    $this->info("Liens expirés : {$count} supprimé(s).");
})->purpose('Supprime les liens d’activation et de réinitialisation expirés');

Schedule::command('password-tokens:purge')->dailyAt('03:15')->withoutOverlapping();

// Purge annuelle du journal des exports (TRA-02, EXI-DATA-02 ; plan T-61 v1.4, § 2.3) : lignes de plus
// d'un an exactement, et rien d'autre.
Artisan::command('export-logs:purge', function () {
    $count = ExportLog::query()->where('created_at', '<', now()->subYear())->toBase()->delete();
    $this->info("Journal des exports : {$count} ligne(s) de plus d'un an supprimée(s).");
})->purpose("Supprime les lignes du journal des exports de plus d'un an (et rien d'autre)");

Schedule::command('export-logs:purge')->dailyAt('03:30')->withoutOverlapping();

// Rappels J+7, J+30, J+90 du suivi des passages (T-44 ; plan v1.2, décisions 7 et 17) : mémorise les jalons
// atteints, avec rattrapage sans doublon, puis notifie le plus récent à l'équipe CME (T-42).
Artisan::command('follow-ups:reminders', function (FollowUpReminderService $reminders, FollowUpReminderNotifier $notifier) {
    $count = $reminders->record();
    $this->info("Suivi des passages : {$count} jalon(s) de rappel mémorisé(s).");
    $result = $notifier->notify();
    $this->info("Suivi des passages : {$result['sent']} rappel(s) envoyé(s) à l'équipe CME.");

    return $result['failed'] === 0 ? 0 : 1;
})->purpose('Mémorise les jalons J+7, J+30 et J+90 atteints du suivi des passages et prévient l’équipe CME');

Schedule::command('follow-ups:reminders')->dailyAt('08:00')->timezone('Africa/Casablanca')->withoutOverlapping();

// Alertes du jour J (NOTIF-02, T-42) : la commande passe souvent, mais n'envoie qu'une fois par créneau réglé par
// l'administrateur. Après un arrêt du serveur, le créneau en cours part au premier passage.
Artisan::command('alerts:check', function (AlertChecker $checker) {
    $check = $checker->runDue();
    $this->info($check === null ? 'Alertes : aucune vérification à faire maintenant.' : "Alertes : vérification faite ({$check->outcome}, {$check->learners_count} apprenant(s)).");
})->purpose('Vérifie les apprenants sous le seuil de passages et prévient l’administrateur et la CME');

Schedule::command('alerts:check')->everyFiveMinutes()->withoutOverlapping(10);

// Imports d'apprenants abandonnés et dossiers temporaires privés (T-13, plan v2.1).
Schedule::command('imports:cleanup')->everyFiveMinutes()->withoutOverlapping();
