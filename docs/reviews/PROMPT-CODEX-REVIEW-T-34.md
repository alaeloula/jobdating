# Prompt de revue Codex — code de T-34 (JD-31) : test de bout en bout du parcours entreprise sur mobile

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-34. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-34-e2e.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas les bases `jobdating` ni `jobdating_test` autrement que par les tests prévus. Tests backend uniquement sur la base de test, **une seule suite à la fois**. Tu peux lancer `npm run e2e` (il ne touche que `jobdating_e2e` et ses volumes) **si aucune autre exécution n'est en cours**.

## 1. Ce qui est à revoir

- Branche `feature/T-34-e2e-mobile`, base `develop` (`d54d709`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-34.md` (**v1.2**, décisions 1 à 10), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-34), revues du plan `docs/reviews/REVIEW-PLAN-T-34.md` et `CONTRE-REVUE-PLAN-T-34.md`. CDC : 6.5, 11.1.
- Isolation : `docker-compose.e2e.yml`, `docker/e2e/empty.env`, `docker/mysql/init/03-base-e2e.sql`, `backend/.env.e2e`, `.gitignore`, `backend/app/Support/E2e/*`, `backend/app/Console/Commands/E2eCheck.php`, `backend/tests/Unit/E2eIsolationCheckTest.php`.
- Données : `backend/database/seeders/E2eSeeder.php`.
- Lancement et scénario : `frontend/e2e/run.mjs`, `frontend/e2e/parcours-entreprise.spec.ts`, `frontend/playwright.config.ts`, `frontend/vite.config.ts`, `frontend/package.json` (dépendance `@playwright/test`, script `e2e`).
- CI et documentation : `.github/workflows/e2e.yml`, `README.md`.

## 2. Points à vérifier

1. **Isolation (priorité absolue)** : un chemin reste-t-il vers `backend/.env`, `jobdating`, `jobdating_test` ou les vrais CV (montages, variables, cache, `package:discover`, `composer install`, `serve`) ? `e2e:check` vérifie-t-il bien la configuration **effective** avant toute écriture, sans se connecter à une cible refusée ? Les tests négatifs passeraient-ils sans la protection qu'ils vérifient ?
2. **Lanceur** : verrou, ports, ordre, attente, nettoyage (succès, échec, Ctrl+C, erreur de préparation) sous Windows et Linux ; préservation du MySQL et des volumes de développement ; création d'un `backend/.env` vide seulement s'il est absent.
3. **Seeder** : données fictives, CV par le service réel, seconde garde.
4. **Scénario** : couverture du parcours 6.5 et de T-30 à T-33, robustesse (sélecteurs accessibles, attentes de sauvegarde, pas de pause fixe), vérification serveur avant déconnexion, diagnostic de minuit.
5. **CI** : job séparé, déclencheur provisoire, artefacts sans données réelles, durée.
6. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Unit/E2eIsolationCheckTest.php`, PHPStan. Frontend : `npm run lint`, `npx vitest run`, `npm run build`. Si possible : `npm run e2e` (une fois, seul). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-34-e2e.md`

Première ligne : `# Revue du code T-34 — Test de bout en bout du parcours entreprise sur mobile`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
