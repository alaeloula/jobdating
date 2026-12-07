# JobDating — dossier de démarrage

Projet au stade du socle technique, sans fonctionnalités métier. Le socle est initialisé dans `backend/` et `frontend/` : voir leurs README pour le lancement et `docs/PROGRESS.md` pour les validations et limites.

Références dans `docs/reference/` : cahier des charges V2, présentation fonctionnelle, architecture. Ordre des tâches : `docs/BACKLOG.md`.

## Stack spécifiée dans le CDC V2
- Backend : PHP 8.4, Laravel 12, API REST `/api/v1`, Sanctum (cookies/CSRF), Spatie Permission.
- Frontend : React 19, TypeScript, Vite, Tailwind CSS, React Router.
- Base : MySQL 8 strict, migrations Laravel.
- Infrastructure cible : Nginx, stockage privé, jobs, planificateur, Reverb.

Ne pas remplacer ces choix sans décision explicite. L'architecture détaillée est une cible, pas une obligation d'installer chaque composant dès le premier jour.

## Comment démarrer
1. Lire `CLAUDE.md`, `docs/tasks/CURRENT_TASK.md` et `docs/PROGRESS.md`.
2. Consulter les sections pertinentes du CDC, pas nécessairement tout le PDF.
3. Réaliser une tâche verticale à la fois (API + UI + tests).
4. Faire une revue indépendante et tester localement avant commit.

## Test de bout en bout (parcours entreprise du jour J, 375 px)
Prérequis : Docker Desktop démarré, `npm ci` et `npx playwright install chromium` dans `frontend/`.

```
cd frontend
npm run e2e
```

Le lanceur (`frontend/e2e/run.mjs`) prépare un environnement **isolé** (conteneur `docker-compose.e2e.yml`, base `jobdating_e2e`, compte MySQL dédié, stockage et dépendances PHP propres), vérifie l'isolation (`php artisan e2e:check`) **avant** toute remise à zéro, remplit la base de données **fictives** (`E2eSeeder`), démarre l'API (port 8100) et Vite (port 5174), lance Playwright, puis arrête tout. Le vrai `backend/.env`, les bases `jobdating` et `jobdating_test` et les vrais CV ne sont jamais lus ni modifiés. Refus : entre 23:30 et 23:59 (heure du Maroc), si un port est occupé ou si une autre exécution est en cours. Sur échec : capture et trace dans `frontend/test-results/`.

## Attention
Les décisions métier sont dans l'annexe C du CDC ; `docs/DECISIONS.md` liste les décisions techniques et les points encore ouverts.
