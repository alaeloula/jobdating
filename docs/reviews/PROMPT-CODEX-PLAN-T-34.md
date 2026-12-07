# Prompt de revue Codex — plan de T-34 (JD-31) : test de bout en bout du parcours entreprise sur mobile

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-34, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-34.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles). N'installe aucune dépendance.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-34.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-34-e2e-mobile` (base `develop`, `d54d709`), documents non commités.
- Code de référence : `docker-compose.yml`, `docker/mysql/init/`, `frontend/vite.config.ts`, `backend/.env.example` (jamais `backend/.env`), `backend/config/filesystems.php`, `backend/config/sanctum.php`, `backend/config/session.php`, `backend/bootstrap/app.php`, `.github/workflows/ci.yml`, seeders existants (`DemoAccountsSeeder`, `ReferentialsSeeder`, `RolesAndPermissionsSeeder`), écrans du parcours (`src/pages/Company*`, `src/layout/AppLayout.tsx`).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : **11.1**, **6.5** (« Entreprise, le jour J »), ENT-01 à ENT-07.
2. `docs/reference/ARCHITECTURE.md` (outils de test, CI).
3. Décisions du plan 1 à 5 **validées** (dont l'ajout de Playwright en dépendance de développement) : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.

## 3. Points à vérifier en priorité

- **Isolation** (priorité absolue) : l'environnement e2e ne peut-il **jamais** toucher la base `jobdating`, la base `jobdating_test`, `backend/.env` ou le dossier des vrais CV ? Le chargement de `.env.e2e` par `APP_ENV=e2e` est-il fiable avec Laravel 12 (ordre de chargement, variables déjà définies, cache de configuration) ? Garde-fous suffisants ?
- **Lancement** : API dans le conteneur `php` sur 8100, Vite sur 5174, Sanctum (domaines, cookies, CSRF, `SESSION_DOMAIN`), `globalSetup` / `webServer`, ports occupés, arrêt propre, Windows et CI Linux.
- **Données** : événement daté du jour (fuseau du Maroc, exécution vers minuit), seeder idempotent, CV factice.
- **Scénario** : couverture du parcours 6.5 et de T-30 à T-33, robustesse (sélecteurs accessibles, pas de pauses fixes, sauvegarde automatique, confirmations de départ), vérification finale côté serveur.
- **CI** : job séparé, coûts, artefacts sans données réelles.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-34.md`

Première ligne : `# Revue du plan T-34 — Test de bout en bout du parcours entreprise sur mobile`.

En-tête ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
