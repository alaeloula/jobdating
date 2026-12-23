# Prompt de contre-revue Codex n° 1 — code de T-42 (JD-34) : alertes et rappels de suivi

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **première contre-revue** de T-42 (deux au maximum). **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-T-42-alertes.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-28 sont connus et acceptés. Les décisions acceptées du premier prompt (`docs/reviews/PROMPT-REVUE-T-42-alertes.md`) restent valables. **Deux choix ajoutés le 23/12, acceptés** : rattrapage du dernier créneau jusqu'à 30 minutes après l'heure de fin ; bouton « Vérifier et prévenir l'équipe » refusé avant le premier passage. L'événement a lieu en **janvier 2027**.

## 1. Ce qui est à revoir

Branche `feature/T-42-alertes`, base `develop` (`bbb5a51`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que le premier prompt). Ton rapport : `docs/reviews/REVIEW-T-42-alertes.md`. Détail des corrections : dernière entrée de `docs/PROGRESS.md`.

## 2. Vérifie chaque correction

| Constat | Correction | Où |
|---|---|---|
| 1 | Envoi gardé dans l'onglet, par compte, avant la demande ; « Reprendre cet envoi » sans aperçu ; effacé par un succès ou un `409` | `alerts/api.ts` (`readAttempt`, `keepAttempt`), `NotifyDialog.tsx`, `AlertsPage.tsx` (`pending`, `track`) |
| 2 | Retour refusé avant toute modification dès qu'un message T-42 existe | migration `2026_12_23_100000_*`, `AlertMigrationTest.php` |
| 3 | `dashboard.global` exigé pour la cible « apprenants d'une liste d'alerte » | `NotificationSender::authorizeTarget` |
| 4 | Événement et seuil rendus par l'aperçu, renvoyés à l'envoi, `409 alert_changed` | `AlertChecker::preview`, `notifyNow`, `AlertController::notify`, `NotifyDialog.tsx` |
| 5 | Limite de 30 minutes après la fin, heure relue après le verrou | `AlertSchedule::due`, `AlertChecker::runDue` |
| 6 | `409 alert_not_started` à l'aperçu et à l'envoi | `AlertChecker::ensureStarted` |
| 7 | `evenement` dans le lien, écart signalé | `NotificationsPage.tsx` (`linkOf`), `AlertsPage.tsx` (`other`), `alerts/api.ts` (`eventFrom`) |

Cherche surtout les **régressions** : envoi en attente impossible à terminer ou affiché à tort, envoi effacé alors que le message est peut-être parti, reprise par un autre compte sur le même poste, session finie pendant l'envoi, deux onglets ouverts, stockage du navigateur refusé ; créneau du jour jamais traité à cause de la nouvelle limite (fin à 23 h, une seule vérification par jour) ; page bloquée sur « autre événement ». Vérifie que les nouveaux tests échouent bien sans la correction.

Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Alerts tests/Feature/Notifications tests/Feature/FollowUps/FollowUpReminderTest.php` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 1 du code T-42 — alertes et rappels de suivi`. En-tête (date, branche, base) ; un tableau des constats 1 à 7 (**corrigé / partiel / non corrigé**, avec la preuve) ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
