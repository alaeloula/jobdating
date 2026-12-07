# Plan T-34 (JD-31) — Test de bout en bout du parcours entreprise sur mobile (375 px)

Version 1.2 — 07/12/2026 (revue Codex : `docs/reviews/REVIEW-PLAN-T-34.md`, « Plan à revoir » : 1 bloquant, 1 majeur, 2 mineurs, traités ; contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-34.md`, « Plan à revoir » : 1 majeur (dépendances PHP), traité ; décisions 6 à 10 validées). Branche `feature/T-34-e2e-mobile` (base `develop`, `d54d709`).

Références : `docs/tasks/CURRENT_TASK.md` (points 1 à 5 validés le 07/12) ; CDC **11.1**, **6.5** (« Entreprise, le jour J »), ENT-01 à ENT-07 ; ARCHITECTURE 1.2 (Playwright pour le parcours entreprise ; avant chaque mise en production) ; DECISIONS 23/11 à 07/12.

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Outil | `@playwright/test` (dépendance de **développement** du frontend), navigateur **Chromium** seul, profil téléphone 375 × 812 (tactile, mobile) ; valide le choix « proposé » d'ARCHITECTURE (ARCH-02, partie e2e) | validé 07/12 |
| 2 | Données | Seeder fictif `E2eSeeder` sur une base **`jobdating_e2e`** séparée, remise à zéro à chaque exécution ; fichiers dans un stockage séparé | validé 07/12 |
| 3 | Parcours | 6.5 étapes 1 à 4 + T-32 / T-33 (§ 4) ; export ajouté avec T-61 | validé 07/12 |
| 4 | Lancement | `npm run e2e` en local ; job CI séparé, à la demande (`workflow_dispatch`) et sur `main` | validé 07/12 |
| 5 | Échec | capture et trace Playwright conservées (artefact CI 7 jours ; dossiers locaux ignorés par git) | validé 07/12 |
| 6 | Isolation | **Par Docker**, pas seulement par réglages : conteneur e2e dédié où `backend/.env` est **masqué par un fichier vide**, `storage/` et `bootstrap/cache/` **masqués par des volumes vides** propres à l'e2e ; **utilisateur MySQL dédié** limité à `jobdating_e2e` ; contrôle de la configuration **effective** avant toute remise à zéro | validé 07/12 |
| 7 | Topologie | **Même montage Docker en local et en CI** (le runner GitHub a Docker) ; un seul script de lancement | validé 07/12 |
| 8 | Minuit | Le lanceur **refuse de démarrer entre 23:30 et 23:59** (heure du Maroc) ; une fermeture `passage_closed` en cours de scénario est signalée comme « jour J terminé pendant le test », distincte d'un défaut | validé 07/12 |
| 10 | Dépendances PHP | Volume **`e2e-vendor` propre à l'e2e** (jamais le volume `backend-vendor` du développement) rempli par `composer install --no-scripts` depuis `composer.lock`, **dans le conteneur isolé** ; `package:discover` lancé ensuite dans ce même conteneur ; jamais `composer run setup` ; l'API monte ce volume en lecture seule ; cache facultatif en CI | validé 07/12 |
| 9 | Premier essai CI | Déclencheur **`pull_request` provisoire** pour valider le job sur la PR de T-34, **retiré avant la fusion** (les déclencheurs définitifs restent ceux de la décision 4) | validé 07/12 |

## 2. Isolation (bloquant de la revue)

Aucune lecture ni écriture possible de la base `jobdating` (données réelles), de `jobdating_test` (PHPUnit), de `backend/.env` ni de `storage/app/private/cvs` (vrais CV).

### 2.1 Conteneur `e2e` (`docker-compose.e2e.yml`, projet Compose **`jobdating-e2e`** distinct)

- Image PHP 8.4 du service `php` existant (même `docker/php`), `working_dir /app`, code `./backend` monté **en lecture seule** sauf les montages ci-dessous ;
- **`/app/.env`** : montage d'un fichier **vide** (`docker/e2e/empty.env`, en lecture seule) → le vrai `.env` est **illisible** dans le conteneur, quel que soit le chemin de chargement de Laravel ;
- **`/app/.env.e2e`** : configuration fictive (commitée), chargée car `APP_ENV=e2e` est fixé dans l'environnement du conteneur ; le lanceur refuse de démarrer si ce fichier manque ;
- **`/app/storage`** : volume Docker `e2e-storage` (vidé à chaque exécution) → les vrais CV de `backend/storage` sont **invisibles** ;
- **`/app/bootstrap/cache`** : volume `e2e-cache` vide → aucun cache de configuration ou de routes extérieur ;
- **`/app/vendor`** : volume **`e2e-vendor`** propre à l'e2e (décision 10) : écrit seulement par l'étape de préparation des dépendances, monté **en lecture seule** pour `e2e:check`, le seeding et l'API ;
- variables du conteneur : `APP_ENV=e2e`, `DB_HOST=mysql`, `DB_PORT=3306`, `DB_DATABASE=jobdating_e2e`, `DB_USERNAME=jobdating_e2e`, `DB_PASSWORD` (valeur de test), `DB_URL=` (vide) ; aucune autre variable héritée de l'hôte (pas de `env_file`, pas de transmission de l'environnement du poste).

### 2.2 MySQL

- Le conteneur e2e rejoint le réseau du MySQL de développement (`jobdating_default`) ou, en CI, un MySQL lancé par le même fichier Compose ;
- **préparation administrateur** (séparée des identifiants de l'application, une fois par exécution) : `CREATE DATABASE IF NOT EXISTS jobdating_e2e`, `CREATE USER IF NOT EXISTS 'jobdating_e2e'`, `GRANT ALL ON jobdating_e2e.*` **seulement** ; aucun droit sur `jobdating` ni `jobdating_test` ;
- `docker/mysql/init/03-base-e2e.sql` fait de même pour un nouveau volume.

### 2.3 Contrôle de la configuration effective (`php artisan e2e:check`, refus avant toute écriture)

Exécuté dans le conteneur e2e **avant** `migrate:fresh` et **avant** le démarrage de l'API. Il vérifie d'abord les **paramètres et chemins résolus sans ouvrir de connexion** ; il ne se connecte qu'à une cible déjà reconnue comme `jobdating_e2e` (pilote MySQL fixé explicitement), pour les seules requêtes de diagnostic. Il échoue (code ≠ 0, message clair) si :
- `app()->environment()` ≠ `e2e` ;
- la connexion par défaut, la connexion de session et toute connexion configurée résolvent une base ≠ `jobdating_e2e`, ou `SELECT DATABASE()` ≠ `jobdating_e2e` ;
- l'utilisateur MySQL connecté voit une autre base que `jobdating_e2e` (`SHOW DATABASES` hors `information_schema` / `performance_schema`) — ce contrôle reste bloquant si le compte préexistait avec des droits plus larges (`CREATE USER IF NOT EXISTS` / `GRANT` ne retirent rien) ; aucune connexion n'est jamais ouverte vers ces autres bases ;
- une racine de disque (`local`, `public`, CV) n'est pas sous le volume e2e, ou `storage/app/private/cvs` contient un fichier avant le seeding ;
- `/app/.env` n'est pas vide ;
- un cache de configuration est présent.

La commande et `E2eSeeder` refusent aussi de s'exécuter si `APP_ENV` ≠ `e2e` (seconde garde). **Tests négatifs** (§ 6) : chaque condition ci-dessus, provoquée volontairement, doit produire un refus.

### 2.4 API

`php artisan serve --host=0.0.0.0 --port=8100 --no-reload` dans le conteneur e2e (port publié `127.0.0.1:8100:8100`) : sans rechargement, l'environnement du conteneur est transmis tel quel au serveur. Disponibilité vérifiée par `GET /up` (aucune route ajoutée) ; le contrôle 2.3 a été fait juste avant, dans le même conteneur et la même configuration.

## 3. Lanceur (`frontend/e2e/run.mjs`, appelé par `npm run e2e`)

Dans l'ordre, chaque étape arrêtant tout en cas d'échec :

1. **Verrou** pris de façon **atomique** (création exclusive de `frontend/e2e/.lock`, refus si présent et processus vivant ; verrou périmé retiré seulement si son processus est mort) ; ressources créées par l'exécution enregistrées pour le nettoyage ; jamais deux exécutions ;
2. **Heure** : refus entre 23:30 et 23:59 (Africa/Casablanca, décision 8) ;
3. **Prérequis** : Docker répond, `backend/.env.e2e` et `docker/e2e/empty.env` présents, ports **8100 et 5174 libres** (refus sinon : jamais réutiliser un serveur existant) ;
4. **MySQL** : démarré si besoin (sans recréer le volume) ; préparation administrateur (2.2) ;
5. **Dépendances PHP** (décision 10) : dans le conteneur isolé (masques en place), `composer install --no-scripts --no-interaction --prefer-dist` vers `e2e-vendor`, puis `php artisan package:discover` ;
5 bis. **Conteneur e2e** : volumes `e2e-storage` et `e2e-cache` recréés vides (seulement eux) ; `php artisan e2e:check` ;
6. **Base** : `migrate:fresh --seed --seeder=E2eSeeder --force` dans le conteneur e2e ;
7. **API** : conteneur e2e en arrière-plan (2.4), attente de `/up` (délai borné) ;
8. **Vite** : `npm run dev -- --port 5174 --strictPort` avec `E2E_API_TARGET=http://localhost:8100` dans **son** environnement ; attente de la page ;
9. **Playwright** : `playwright test` (aucun `webServer` Playwright : les serveurs sont gérés par le lanceur, avant les tests) ;
10. **Nettoyage dans tous les cas** (succès, échec, Ctrl+C, erreur de préparation) : arrêt de **l'arbre de processus** Vite / npm (y compris sous Windows) et du seul conteneur e2e créé, suppression du verrou ; jamais de `docker compose down` global ; MySQL de développement, `backend-vendor` et les autres volumes **jamais** arrêtés ni supprimés.

`vite.config.ts` : cible du proxy `process.env.E2E_API_TARGET ?? 'http://localhost:8000'` (comportement actuel inchangé sans la variable).

## 4. Jeu de données (`E2eSeeder`, fictif)

- Rôles et permissions, référentiels minimaux (campus, filières, classes, promotion, opportunités, étiquettes) ;
- un événement **courant**, daté du jour à l'heure du Maroc (`Event::today()`), emplacement de l'entreprise ;
- une entreprise participante, compte `e2e-entreprise`, mot de passe de test (dans le seeder, jamais un vrai) ;
- trois apprenants inscrits (`Prénom E2E Un`, `Deux`, `Trois`, e-mails `@example.test`), dont un avec un **CV validé** : PDF factice d'une page généré à la volée et enregistré **par le service CV réel** (même disque, même chiffrement, mêmes métadonnées que l'application).

## 5. Scénario (`frontend/e2e/parcours-entreprise.spec.ts`, 375 px)

Une spécification en étapes (`test.step`), sélecteurs par **rôle et nom accessible**, attentes sans pause fixe :

1. **Connexion** (profil Entreprise) → accueil : événement, emplacement, « Rechercher un apprenant ».
2. **Recherche** « E2E Un » → fiche → **ouverture du CV** : la réponse du fichier est un PDF (`application/pdf`, début `%PDF`) et l'aperçu affiche au moins une page ; échoue si le fichier factice est absent.
3. **Démarrer l'entretien** → grille : Retenu, une opportunité, un niveau, un commentaire → attendre « modifications sauvegardées » → **Terminer** → message.
4. **Mes passages** : 1 « Évalué », « Retenu · … » ; **Modifier** → changer la suite → attendre la sauvegarde → **Enregistrer les modifications** → message ; nouvelle suite affichée.
5. **Interruption** : « E2E Deux » → Démarrer → choisir une suite → **attendre la sauvegarde** → aller sur « Mes passages » (« À évaluer », pastille 1 ; la confirmation de départ n'apparaît pas car tout est sauvegardé) → **Compléter** → valeurs pré-remplies → Terminer.
6. **Annulation** : « E2E Trois » → Démarrer → **Annuler ce passage** → confirmation → absent de « Mes passages ».
7. **Tableau de bord** : **2 passages, 2 apprenants rencontrés, 0 à évaluer**, derniers passages ; **vue par apprenant**.
8. **Vérification serveur** (avant la déconnexion) : `GET /api/v1/me/passages/summary` dans le contexte du navigateur (cookies de session, en-têtes `Origin` / `Referer` de l'application) → mêmes chiffres.
9. **« Mon compte »** → profil, puis déconnexion.

Une réponse `passage_closed` pendant le scénario produit l'échec explicite « jour J terminé pendant le test » (décision 8) **seulement si la date du Maroc a réellement changé** depuis le seeding ; sinon, c'est un défaut à investiguer.

## 6. Fichiers et tests

- Backend : `.env.e2e` (fictif), `E2eSeeder`, commande `e2e:check` ; tests PHPUnit de `e2e:check` (refus : environnement, base, connexion de session, disque hors volume, `.env` non vide, cache présent ; succès dans le cas nominal simulé), sans toucher à `jobdating` ni `jobdating_e2e` (faux paramètres de configuration).
- Docker : `docker-compose.e2e.yml`, `docker/e2e/empty.env`, `docker/mysql/init/03-base-e2e.sql`.
- Frontend : `@playwright/test` (dev), `playwright.config.ts` (projet téléphone, captures et traces `retain-on-failure`), `e2e/run.mjs`, `e2e/parcours-entreprise.spec.ts`, script `e2e` ; Vitest exclut `e2e/` ; `vite.config.ts` (variable du proxy).
- CI : `.github/workflows/e2e.yml` (`workflow_dispatch`, `push` sur `main`, **`pull_request` provisoire** retiré avant fusion) : Docker Compose (MySQL + e2e), Node, `npm ci`, `npx playwright install --with-deps chromium`, `npm run e2e` (dont l'installation Composer de la décision 10, cache facultatif), artefacts sur échec (7 jours, uniquement `test-results/` et `playwright-report/`) ; un échec de préparation sans navigateur produit un diagnostic de lancement.
- `.gitignore` : sorties Playwright, verrou.
- Documentation : `docs/PROGRESS.md`, `DECISIONS.md` (texte montré avant), section « Test de bout en bout » (commande, prérequis, isolation).

## 7. Contrôles

`npm run e2e` réussi **deux fois de suite**, dont une **sans volume `e2e-vendor` préexistant** (environnement vierge) ; échecs volontaires de préparation (fichier `.env.e2e` absent, port occupé, heure interdite simulée) → refus avant toute écriture et nettoyage complet ; échec volontaire d'une étape (sur une copie) → capture et trace produites ; suites existantes inchangées (backend rapide puis complète seule, Vitest, lint, build) ; job CI exécuté sur la PR (déclencheur provisoire), puis déclencheur retiré.

## 8. Risques et hypothèses

- Montage d'un fichier vide sur `/app/.env` et de volumes sur `storage` / `bootstrap/cache` avec Docker Desktop (Windows) : vérifié en premier par `e2e:check`.
- Réseau : le conteneur e2e rejoint le réseau du MySQL de développement en local ; en CI, le même fichier Compose fournit MySQL.
- Un défaut fonctionnel révélé par le test est **signalé d'abord**, pas corrigé en silence.

## 9. Ordre

1. Docker e2e, `.env.e2e`, `e2e:check` et ses tests négatifs (isolation d'abord, sans aucune remise à zéro).
2. Seeder, lanceur, Playwright et scénario.
3. CI (avec déclencheur provisoire), documentation, contrôles, PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
