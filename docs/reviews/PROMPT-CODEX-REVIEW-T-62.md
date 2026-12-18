# Prompt de revue Codex — code de T-62 (JD-42) : espace Direction et actualisation automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-62. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-62-direction.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : après cette revue, **au plus 2 contre-revues**. Indique pour chaque constat s'il est **rare et sans impact** sur les tâches suivantes (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). Les cas **E-01 à E-17** sont connus et acceptés. **Décision acceptée** : la fiche du suivi ouverte n'est pas relue automatiquement (seule la liste l'est).

## 1. Ce qui est à revoir

- Branche `feature/T-62-direction`, base `develop` (`e309979`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-t62/`.
- Référence : `docs/tasks/PLAN-T-62.md` (**v1.3**), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-62), revues du plan `docs/reviews/REVIEW-PLAN-T-62.md` et `CONTRE-REVUE-PLAN-T-62*.md`.
- Serveur : `routes/api.php` (groupes `/stats` et `/companies`), `bootstrap/app.php`, `app/Http/Middleware/CompaniesReadAccess.php` (nouveau), `app/Http/Resources/CompanyReadResource.php` (nouveau), `app/Http/Controllers/CompanyController.php` ; tests `tests/Feature/Companies/CompaniesDirectionTest.php` (nouveau), `CompanyTest.php`, `tests/Feature/Stats/StatsAccessTest.php`, `tests/Feature/Exports/StatsExportAccessTest.php`.
- Écran : `frontend/src/lib/api.ts`, `lib/autoRefresh.ts`, `lib/editing.ts`, `lib/UpdatedAt.tsx` (nouveaux), `auth/session.ts`, `auth/queries.ts`, `exports/download.ts`, `cv/pdf.ts`, `pages/DashboardPage.tsx` (nouveau ; `HomePage.tsx` supprimé), `stats/OverviewContent.tsx` (extrait de `StatsPage.tsx`), `stats/statsApi.ts`, `pages/StatsPage.tsx`, `companies/api.ts`, `companies/CompaniesConsultation.tsx` et `companies/CompanyBadges.tsx` (nouveaux), `pages/CompaniesPage.tsx`, `pages/FollowUpsPage.tsx`, `followups/api.ts`, `AppRoutes.tsx`, `layout/AppLayout.tsx` ; tests `lib/autoRefresh.test.tsx`, `lib/session.test.ts`, `stats/stats.test.tsx`, `companies/companies.test.tsx`, `followups/followups.test.tsx` et tests adaptés (titre « Tableau de bord »).

## 2. Points à vérifier

1. **Droits** : la Direction lit les statistiques, l'export et les entreprises sans élargir l'entreprise ni l'apprenant ; aucun champ du compte d'une entreprise exposé (réponse, recherche, filtre, cache) ; écritures refusées.
2. **Numéro de session** : aucune réponse d'une session précédente (requête, 419 rejoué, export, CV) ne déconnecte, ne redirige ou n'est appliquée ; une erreur `stale_session` n'affiche jamais de faux message.
3. **Actualisation automatique** : échéance, onglet caché, retour sur l'onglet, saisie (focus et drapeaux), lecture en vol, 401 / 403, démontage ; aucun chemin de relecture hors du contrôle (nouvelles tentatives, retour réseau, retour de fenêtre) ; rien n'est relu pendant une saisie dans le suivi.
4. **Tableau de bord** : courant, courant à zéro, repli sur le dernier événement, bascule, aucun événement, cohérence libellé / chiffres / heure / lien, cycle interrompu.
5. **Écran — états d'erreur, focus, 375 px** : relecture en échec (bandeaux), fiche entreprise (Échap, focus), lecture seule de la Direction sur chaque écran.
6. **Tests qui passeraient sans la protection qu'ils vérifient.**
7. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Stats tests/Feature/Companies tests/Feature/Exports tests/Feature/Authorization` (une seule suite à la fois), PHPStan (`--memory-limit=1G`), Pint sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-62-direction.md`

Première ligne : `# Revue du code T-62 — Espace Direction et actualisation automatique`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
