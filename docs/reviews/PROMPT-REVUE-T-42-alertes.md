# Prompt de revue Codex — code de T-42 (JD-34) : alertes et rappels de suivi

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-42. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-42-alertes.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-28 sont connus et acceptés. L'événement a lieu en **janvier 2027**.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS 23/12, fiche validée) : seuils par défaut des six listes ; message sans la liste des noms (écart avec NOTIF-02) ; rien tant qu'aucun passage n'a commencé ; Direction en lecture seule, sans notification ; « Écrire à ces apprenants » pour deux listes seulement ; comptes désactivés comptés et signalés ; un seul rappel par événement au rattrapage ; relecture toutes les 60 s, sans temps réel (T-41b).

## 1. Ce qui est à revoir

- Branche `feature/T-42-alertes`, base `develop` (`bbb5a51`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `docs/captures/`, `frontend/recette-t*/`.
- Références : `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (23/12), `docs/reviews/PLAN-T-44.md` (décisions 7 et 17), dernière entrée de `docs/PROGRESS.md`.
- Serveur : `app/Services/Alerts/`, `AlertController.php`, `AlertSettings.php`, `AlertCheck.php`, `AlertList.php`, `NotificationLink.php`, `FollowUpReminderNotifier.php`, `NotificationSender.php`, `NotificationController.php`, `routes/api.php`, `routes/console.php`, migration `2026_12_23_100000_*`.
- Écran : `src/alerts/`, `pages/AlertsPage.tsx`, `notifications/Compose.tsx`, `pages/NotificationsPage.tsx`, `notifications/api.ts`, `pages/DashboardPage.tsx`, `AppRoutes.tsx`, `AppLayout.tsx`.

## 2. Points à vérifier

1. **Calculs** : chaque nombre égal au nombre de lignes de sa liste, et d'accord avec « Statistiques » ; limites des seuils ; passage annulé, inscription retirée, compte désactivé ou supprimé ; coût des requêtes pour environ 300 apprenants et une relecture toutes les 60 s par poste ouvert.
2. **Envoi automatique** : jamais deux messages pour un créneau, même avec deux commandes en même temps ou un échec au milieu ; heure du Maroc ; changement de réglages, d'événement courant ou de date pendant la vérification ; reprise après un arrêt.
3. **Bouton « Vérifier et prévenir l'équipe »** : double clic, réponse perdue, fenêtre fermée puis rouverte, page rechargée, deux personnes en même temps.
4. **Écrire aux apprenants** : destinataires exactement ceux de la liste filtrée au moment de l'envoi ; aucune fuite d'un avis d'entreprise vers l'apprenant (titre, cible, journal, réponse de l'API) ; brouillon et reprise d'envoi partagés avec `Compose`.
5. **Rappels J+7, J+30, J+90** : contrat de `PLAN-T-44.md` ; rattrapage, date modifiée, aucun compte CME, suivi clos entre-temps.
6. **Droits** des cinq rôles sur chaque route, permission retirée, réglages, cibles de notification ; ordre des verrous et risque de blocage avec les passages en cours.
7. **États d'erreur des écrans** : premier chargement et relecture en échec, hors connexion, 403, 409, 422, 5xx, session finie ; bloc du tableau de bord en échec sans cacher les statistiques ; changement rapide de liste ou de filtre ; aucune relecture pendant une saisie.
8. **Affichage** à 375, 820 et 1 280 px, clavier, focus, lecteur d'écran ; adresse avec une liste ou un filtre inconnu.
9. **Migration** : aller et retour, MySQL 8.0 et 8.4, base existante ; nouveaux droits.
10. **Tests qui passeraient sans la protection qu'ils vérifient.**
11. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors de ces points.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Alerts tests/Feature/Notifications tests/Feature/FollowUps/FollowUpReminderTest.php tests/Feature/Authorization` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Revue du code T-42 — alertes et rappels de suivi`. En-tête (date, branche, base) ; constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; critères d'acceptation non couverts ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
