# Prompt de revue Codex — plan de T-62 (JD-42) : espace Direction en lecture seule et actualisation automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-62, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-62.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-62.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` (7 points validés le 17/12) ; branche `feature/T-62-direction` (base `develop`, `e309979`), documents non commités.
- Code de référence :
  - droits : `backend/app/Enums/Role.php`, `Enums/Permission.php`, `routes/api.php` (groupes `/stats`, `/companies`, `/follow-ups`), middlewares de rôle et de permission ;
  - statistiques : `app/Services/Stats/StatsFilters.php` (événement courant), `StatsService.php`, `Http/Controllers/StatsController.php`, `StatsExportController.php`, `tests/Feature/Stats/StatsAccessTest.php` ;
  - entreprises : `app/Http/Controllers/CompanyController.php`, `Http/Resources/CompanyResource.php`, `tests/Feature/Companies/*` ;
  - écran : `frontend/src/AppRoutes.tsx`, `layout/AppLayout.tsx`, `pages/HomePage.tsx`, `pages/StatsPage.tsx`, `stats/statsApi.ts`, `pages/CompaniesPage.tsx`, `pages/FollowUpsPage.tsx`, `followups/api.ts`, `layout/navigation.test.tsx`, `stats/stats.test.tsx`, `followups/followups.test.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Références

1. CDC V2 : **3.1 « Direction (lecture seule) »**, **3.2** (matrice des droits), **5.2 STAT-01**, RG-ACC-01 à 04.
2. `docs/DECISIONS.md` : **16/12 « Actualisation automatique »** (60 s, onglet visible, jamais pendant une saisie).
3. `docs/ERREURS_A_CORRIGER.md` : cas E-01 à E-16 connus et acceptés.

## 3. Points à vérifier en priorité

- **Droits** : ouverture des statistiques et de la lecture des entreprises à la Direction **sans élargir** l'entreprise ni l'apprenant (qui ont `companies.view` et `stats.companies` pour leur propre périmètre) ; écritures toujours refusées ; aucun champ du compte d'une entreprise (identifiant, état, identifiants) visible par la Direction, y compris par la recherche ou un filtre.
- **Actualisation automatique** — partie la plus sensible : minuterie, onglet caché, retour sur l'onglet, report pendant une saisie (règle du focus et drapeaux de modification), chiffres gardés pendant la relecture et après un échec, absence d'effet sur le focus, les volets ouverts et les formulaires du suivi (statut avec révision, commentaires) ; risque qu'une relecture remplace un formulaire en cours ou relance une écriture.
- **Tableau de bord** : réutilisation de la vue globale sans changer l'affichage des statistiques ; événement courant, repli sur le dernier événement, aucun événement ; lien vers les statistiques.
- **Performance** : relectures périodiques de la vue globale et de la liste du suivi par plusieurs utilisateurs.
- **États d'erreur de l'écran** : relecture en échec, session expirée (401), réponse tardive après un changement de filtre, démontage de la page.
- **Tests** : couverture et sensibilité (passeraient-ils sans la protection visée ?).
- Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-62.md`

Première ligne : `# Revue du plan T-62 — Espace Direction et actualisation automatique`.

En-tête ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
