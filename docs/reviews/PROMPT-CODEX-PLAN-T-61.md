# Prompt de revue Codex — plan de T-61 (JD-41) : exports CSV et Excel, journal des exports

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-61, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-61.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx` (données réelles : il ne doit jamais être ouvert, même pour en lire le modèle). N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-61.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-61-export` (base `develop`, `774cb82`), documents non commités.
- Code de référence : `backend/app/Services/Stats/*` (T-60 : `StatsFilters`, `StatsService` dont `passages()`, `overview()`, `byCompany()`, `byLearner()->all()`, `cross()`), `backend/app/Http/Requests/StatsRequest.php`, `backend/app/Services/Passages/CompanyPassageList.php` (T-33), `backend/app/Http/Controllers/MyPassageListController.php`, `backend/app/Http/Controllers/AuditLogController.php` et `AuditLogIndexRequest.php` (T-06), `backend/app/Services/Imports/PasswordFileExporter.php` (neutralisation, OpenSpout), `backend/app/Support/PrivateTemp.php`, `backend/app/Services/AuditLogger.php` et `routes/console.php` (purge annuelle), `backend/app/Enums/Permission.php` et `Role.php` (`exports.create`), `backend/app/Providers/AppServiceProvider.php` (limiteurs), `backend/routes/api.php`, `frontend/src/pages/StatsPage.tsx`, `CompanyPassagesPage.tsx`, `AuditLogPage.tsx`, `frontend/e2e/parcours-entreprise.spec.ts`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : **5.7** (STAT-05, RG-EXP-01 à 06), **5.8**, **ENT-09**, **TRA-02**, **11.5**, PC-43, PC-32, EXI-DATA-02.
2. `docs/reference/ARCHITECTURE.md` 7.2 (service unique → écran ou flux OpenSpout), table `export_logs`, limitation de débit.
3. `docs/DECISIONS.md` : 16/11 (export du journal d'audit reporté à T-61), 07/12 (T-33, T-34 : export ENT-09 à ajouter à l'e2e), 07/12 (Statistiques T-60).
4. `docs/tasks/PLAN-T-60.md` v1.5 (décisions 9 à 17, notamment 11 et 14 : vue croisée « Done », un onglet par campus).
5. Décisions du plan 1 à 8 **validées** ; 9 (mentions en tête du CSV), 10 (téléchargement par `fetch`), 11 (journal écrit en fin de flux) **proposées** : donne ton avis.

## 3. Points à vérifier en priorité

- **RG-EXP-01 et CDC 11.5** : chaque onglet et chaque CSV vient-il **uniquement** du service de T-60 avec les mêmes filtres ? Le nouveau `passageRows()` réutilise-t-il exactement la base `passages()` ? La comparaison écran / fichier prévue couvre-t-elle chaque vue et chaque format ?
- **Flux et stockage (RG-EXP-04)** : génération XLSX avec fichiers intermédiaires OpenSpout dans `PrivateTemp` — aucun fichier final conservé ; comportement en cas d'erreur au milieu du flux (réponse déjà commencée, journal, fichiers temporaires) ; mémoire et durée pour ≈ 400 apprenants et quelques centaines de passages.
- **Neutralisation (RG-EXP-05)** : couverture de toutes les cellules texte (noms, entreprises, commentaires, libellés de filtres, en-têtes, journal d'audit), CSV et XLSX ; nombres conservés.
- **Droits (5.8, RG-EXP-03, ENT-09)** : barrière de rôle et permissions par export ; entreprise strictement limitée à ses données ; Direction (T-62) et apprenant refusés ; journal des exports réservé à l'administrateur.
- **Journal (TRA-02)** : contenu, moment d'écriture (décision 11), purge à un an, absence de données exportées dans le journal.
- **Frontend** : téléchargement par `fetch` (décision 10), erreurs 403 / 422 / 429 / 500 affichées sans perte des filtres, export identique à la vue affichée (raccourci, tri), 375 px.
- **E2E** : ajout de l'export ENT-09 au scénario.
- Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-61.md`

Première ligne : `# Revue du plan T-61 — Exports CSV et Excel, journal des exports`.

En-tête ; références et périmètre ; avis sur les décisions 9, 10 et 11 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
