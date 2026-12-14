# Prompt de revue Codex — code de T-61 (JD-41) : exports CSV et Excel, journal des exports

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-61. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-61-exports.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx` (même pour en lire le modèle). N'interroge pas la base `jobdating` (elle contient des données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran ou ouvres un fichier exporté, utilise uniquement des données fictives (jamais le serveur local branché sur `jobdating`).

## 1. Ce qui est à revoir

- Branche `feature/T-61-export`, base `develop` (`774cb82`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-61.md` (**v1.4**, décisions 1 à 15), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-61), revues du plan `docs/reviews/REVIEW-PLAN-T-61.md`, `CONTRE-REVUE-PLAN-T-61.md`, `-2.md`, `-3.md`. CDC : **5.7** (STAT-05, RG-EXP-01 à 06), **5.8**, **ENT-09**, **TRA-01 / TRA-02**, **11.5**, EXI-DATA-02.
- Serveur : `backend/app/Services/Exports/*` (`ExportCell`, `SheetName`, writers, `ExportRunner`, `StatsExport`, `CompanyPassagesExport`, `AuditLogExport`), `backend/app/Services/Audit/AuditLogQuery.php`, `backend/app/Services/Stats/StatsService.php` (`passageRows`), `backend/app/Support/PrivateTemp.php` et `PrivateTempDir.php`, `backend/app/Models/ExportLog.php`, migration `2026_12_08_100000_create_export_logs_table.php`, contrôleurs `StatsExportController`, `MyPassageListController`, `AuditLogController`, `ExportLogController`, `ExportLogIndexRequest`, `backend/routes/api.php`, `backend/routes/console.php` (purge), `AppServiceProvider` (limite `exports`), `PasswordFileExporter` (neutralisation déléguée).
- Tests serveur : `backend/tests/Feature/Exports/*`, `backend/tests/Support/ExportFile.php`, `backend/tests/Unit/ExportCellTest.php`.
- Écran : `frontend/src/exports/download.ts`, `frontend/src/exports/ExportMenu.tsx`, `frontend/src/stats/statsApi.ts` (`exportUrl`), `frontend/src/pages/StatsPage.tsx`, `frontend/src/companies/myPassagesApi.ts`, `frontend/src/pages/CompanyPassagesPage.tsx`, `frontend/src/audit/api.ts`, `frontend/src/pages/AuditLogPage.tsx` (onglet « Exports ») ; tests `frontend/src/exports/download.test.ts` et les ajouts dans `stats.test.tsx`, `passages.test.tsx`, `audit.test.tsx` ; E2E `frontend/e2e/parcours-entreprise.spec.ts` (étape 6 bis).

## 2. Points à vérifier

1. **Fichier = écran (RG-EXP-01, CDC 11.5)** : chaque export appelle-t-il exactement les mêmes méthodes et les mêmes filtres que l'écran, sans calcul propre ? Toute la sélection est-elle exportée (jamais une seule page), y compris « Par apprenant » avec raccourci et le journal d'audit au-delà de 50 lignes ? Tri appliqué à la bonne vue ? `row_count` conforme à la décision 12 (Total exclu) ?
2. **Droits (RG-EXP-03, tableau 2.4)** : un export n'est jamais plus permissif que l'écran ; permissions cumulées pour l'Excel complet ; CSV « Détail » protégé comme le volet apprenant ; entreprise limitée à ses passages de l'événement courant quels que soient les paramètres ; journal des exports réservé à `audit.view` ; refus sans contenu ni ligne de journal.
3. **Chemin de sortie (décisions 11 et 13)** : préparation complète avant tout octet, ligne de journal validée avant l'envoi, dossier temporaire toujours supprimé (succès, échec, envoi interrompu), refus de HEAD et d'une transaction ouverte, instantané de lecture réellement cohérent (REPEATABLE READ, READ ONLY, PDO vérifié), aucune reprise automatique. Que se passe-t-il pour une très grosse sélection (mémoire, temps) ?
4. **Neutralisation et noms d'onglets (décisions 6 et 14)** : toutes les cellules texte (données, en-têtes dynamiques, mentions, filtres, journal d'audit) ; nombres conservés ; noms d'onglets valides pour Excel et LibreOffice dans tous les cas limites.
5. **Mentions (décision 15)** sur les six combinaisons export × format ; événement réellement exporté pour l'entreprise ; heure du Maroc.
6. **Journal des exports et purge** : aucune donnée exportée stockée ; filtres et pagination de `/export-logs` ; purge à un an exactement, sans toucher autre chose.
7. **Écran — états d'erreur en priorité** : fichier jamais enregistré si la taille diffère, si la lecture s'interrompt ou si `X-Export-Size` manque ; messages 403 / 422 / 429 / 500 / réseau lisibles ; bouton occupé ; filtres de l'écran jamais modifiés ; option absente si un droit manque ; accessibilité du menu (rôles, clavier, Échap, focus rendu) ; affichage 375 px (menu et message dans l'écran) ; onglet « Exports ».
8. Les tests passeraient-ils **sans** la protection qu'ils vérifient (sensibilité) ?
9. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Exports tests/Feature/Stats tests/Feature/Audit tests/Feature/Passages tests/Unit`, `docker compose run --rm -T php vendor/bin/phpstan analyse --memory-limit=1G`, `docker compose run --rm -T php vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Si possible : `npm run e2e` (une fois, seul). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-61-exports.md`

Première ligne : `# Revue du code T-61 — Exports CSV et Excel, journal des exports`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
