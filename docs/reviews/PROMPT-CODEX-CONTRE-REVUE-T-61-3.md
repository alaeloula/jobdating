# Prompt de 3e contre-revue Codex — code de T-61 (JD-41) : exports CSV et Excel, journal des exports

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **3e contre-revue du code** de T-61, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-61-contre-revue-3.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur ou un tableur, uniquement des données **fictives**, jamais le serveur local branché sur `jobdating`.

## 1. Ce qui est à revoir

- Branche `feature/T-61-export`, base `develop` (`774cb82`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Revues précédentes : `docs/reviews/REVIEW-T-61-exports.md`, `REVIEW-T-61-contre-revue.md`, `REVIEW-T-61-contre-revue-2.md` (« À reprendre » : 2 majeurs, 2 mineurs, 1 suggestion). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-61).
- Fichiers corrigés ou ajoutés :
  - constat 1 : `frontend/src/exports/ExportMenu.tsx` (`onSettled(error)` après **chaque** tentative), `frontend/src/pages/AuditLogPage.tsx` (journal relu après toute tentative) ;
  - constat 2 (**nouveau comportement validé par l'utilisateur le 11/12**) : `backend/app/Services/Exports/ExportOutdated.php` (refus 409 `current_event_changed`), `ExportRunner.php` (409 sans fichier ni journal), `StatsExport.php` et `CompanyPassagesExport.php` (comparaison dans l'instantané, seulement si l'événement est implicite), `StatsExportController.php` et `MyPassageListController.php` (paramètre `current_event_id` : identifiant ou `none`), `frontend/src/stats/statsApi.ts` (`exportUrl` avec l'événement affiché), `frontend/src/companies/myPassagesApi.ts` (`passagesExportUrl`), `frontend/src/exports/download.ts` (message du 409), `StatsPage.tsx` et `CompanyPassagesPage.tsx` (relecture après un 409) ;
  - constat 3 : `AuditLogPage.tsx` (« Réessayer » dans les deux onglets) ;
  - constat 4 : `ExportMenu.tsx` (raison sur une ligne réservée sous le bouton, liée pendant toute l'indisponibilité, même avec une confirmation) ;
  - suggestion 5 : `frontend/src/companies/passages.test.tsx` (relecture du même filtre).
- Tests : `backend/tests/Feature/Exports/CompanyAndAuditExportDownloadTest.php` (`test_evenement_courant_change_depuis_l_affichage_refus_409`), `StatsExportAccessTest.php`, `frontend/src/audit/audit.test.tsx`, `frontend/src/stats/stats.test.tsx`, `frontend/src/companies/passages.test.tsx`, `frontend/src/exports/download.test.ts`.

## 2. Points à vérifier

1. **Les 5 constats** : corrigé / partiel / non corrigé. Rejoue tes sondes (transfert tronqué sur « Imports et exports » puis export suivant ; bascule E1 → E2 entre la consultation et le clic, en Statistiques et en « Mes passages » ; relecture du journal en échec puis « Réessayer » ; raison à 375 px sur Statistiques, et pendant la confirmation qui suit un export ; relecture du même filtre de « Mes passages »).
2. **Refus 409** : uniquement quand l'événement est implicite et a changé ; jamais pour un événement choisi ; « aucun événement courant » (`none`) traité dans les deux sens ; entreprise non participante ; aucun fichier, aucune ligne dans `export_logs` ni `audit_logs`, dossier temporaire libéré ; message compréhensible et écran relu.
3. **Correspondance écran / fichier** : reste-t-il un chemin où le fichier peut différer de ce qui est affiché au moment du clic ? Le bouton peut-il rester bloqué sans issue ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Exports tests/Feature/Stats tests/Feature/Passages`, PHPStan (`--memory-limit=1G`), `vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Si possible : `npm run e2e` (une fois, seul). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-61-contre-revue-3.md`

Première ligne : `# 3e contre-revue du code T-61 — Exports CSV et Excel, journal des exports`.

En-tête (date, branche, base) ; tableau de suivi des constats ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
