# Plan T-01 (JD-14) — Mise en ligne sur le serveur YouCode / 1337

**v1.2 (18/12/2026)**. Historique : v1.0 → revue (`docs/reviews/REVIEW-PLAN-T-01.md`, « Plan à revoir », 12 constats) → v1.1 → contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-01.md`, « Plan à revoir », 4 bloquants, 5 majeurs) → **v1.2**. Choix de l'utilisateur (18/12) : pas de 2e contre-revue du plan, vu le délai ; les points sont vérifiés sur la pile réelle (§ 4) et par la revue du code. Fiche : `docs/tasks/CURRENT_TASK.md` (validée le 18/12, alignée sur la v1.2). Branche `feature/T-01-deploiement` (base `develop`, `a122403`). Jour J : **25/12/2026**.

**v1.3 (21/12/2026)**, après la revue du code. Ces choix remplacent les passages correspondants ci-dessous : restauration active dans une nouvelle paire base + fichiers (§ 2.7) ; compte MySQL restreint pour l'application (§ 2.5) ; minuteries systemd au lieu de `cron` (§ 2.7) ; `recette:seed --date` obligatoire (§ 2.3) ; restauration de vérification indépendante de l'instance d'origine (§ 2.7). Le `cloudflared` présent sur le serveur ne publie aucun site : tunnel à créer par le responsable. Détail : `docs/PROGRESS.md`, entrée T-01.

## 0. Jalons

| Date | Jalon |
|---|---|
| 19–20/12 | Phase A dans le dépôt, qualifiée sur le PC (données fictives) ; revue du code |
| 21/12 | Installation de la **recette** sur le serveur ; tests par tunnel SSH |
| **22/12 au plus tard** | **Recette par l'équipe CME** (accès réservé souhaité) |
| 23/12 | Restauration depuis la copie hors serveur ; **répétition de la bascule** ; **point de décision** (domaine sécurisé, disque, copie restaurable, envoi des mails) |
| 24/12 | Bascule exécutée (déjà répétée), vrais imports, **grande sauvegarde du soir**, **gel** |
| 25/12 | Jour J : aucun déploiement, **aucune maintenance** ; sauvegardes sans interruption |

**Reportés après le jour J** : déploiement automatique et registre d'images, adaptation générale du lanceur E2E, Reverb, supervision avancée, test de charge complet. **Import distant des CV (plateforme CME) désactivé** sauf validation du stockage commun (§ 2.5) et de l'accès sortant.

## 1. Décisions

1. Deux installations **séparées** sur le même serveur, une seule publiée à la fois : **`jobdating-recette`** (`APP_ENV=staging`, fictif) puis **`jobdating-prod`** (`APP_ENV=production`) ; chacune a son projet Compose, ses volumes, son `.env` et ses secrets (`/opt/jobdating/recette/`, `/opt/jobdating/prod/`).
2. Conteneurs `web`, `php`, `worker-default`, `worker-imports`, `scheduler`, `mysql`.
3. **Deux ports locaux** : **`127.0.0.1:8080` réservé au tunnel Cloudflare** ; **`127.0.0.1:8081` réservé au tunnel SSH** (tests). Le responsable relie le domaine à `8080` seulement.
4. Secrets uniquement sur le serveur, jamais affichés ; **copie de secours** (clé Laravel, phrase des sauvegardes) gardée par toi hors du serveur.
5. Images construites **sur le PC à partir d'une copie propre du commit**, transférées par fichier (`scp`) et vérifiées par empreinte.
6. Sauvegardes : cohérentes avec pause **hors jours d'événement** ; **sans interruption le 25/12** ; copie hors serveur ; restauration complète testée.
7. Mails : compte personnel pour la recette ; **SMTP de l'école obligatoire pour la bascule**, sauf **dérogation écrite** du responsable (repli : liens d'activation remis par l'administrateur, § 2.9).
8. Sur le serveur, chaque commande est annoncée et attend ton accord ; pare-feu, SSH (4222) et `cloudflared` non touchés.

## 2. Dans le dépôt (phase A)

### 2.1 Construction des images (`deploy/build.sh`, sur le PC)

- **Copie propre** : `git archive <commit>` extrait dans un dossier temporaire ; **seuls les fichiers suivis par Git** existent (aucun `.env`, CV, cache, journal, recette locale) ; refus si le commit n'est pas sur `main` (option `--allow-branch` pour la qualification sur le PC).
- **`docker/prod/php/Dockerfile`** (contexte : `backend/` de la copie propre ; `.dockerignore` en **liste blanche** : `*` puis `!app`, `!bootstrap/app.php`, `!bootstrap/providers.php`, `!config`, `!database`, `!public`, `!resources`, `!routes`, `!artisan`, `!composer.json`, `!composer.lock`) :
  - étape `vendor` (`composer:2` épinglé) : `composer install --no-dev --no-scripts --prefer-dist` puis, code copié, `composer dump-autoload --optimize --no-dev` avec scripts (`package:discover`) ;
  - étape finale **`php:8.4-fpm` épinglée** : extensions `pdo_mysql intl zip pcntl opcache` ; contrôle `php -m` et `composer check-platform-reqs` ; `php.ini` de production (`upload_max_filesize=6M`, `post_max_size=8M`, `memory_limit=256M`, OPcache sans revérification, `expose_php=Off`) ; pool `pm=dynamic`, `pm.max_children=8` (mesuré) ; arborescence `storage/` créée vide ; exécution en **`www-data`** ;
  - **point d'entrée** : `php artisan optimize` au démarrage de chaque conteneur PHP (caches dans le conteneur, avec la configuration effective).
- **`docker/prod/web/Dockerfile`** (contexte : **`docker/prod/web/`**, avec `default.conf` et `maintenance.html` ; **contexte additionnel `frontend`** = `frontend/` de la copie propre, `.dockerignore` en liste blanche : `src`, `public`, `index.html`, `package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`) : étape `build` (`node:24` épinglé, `npm ci`, `npm run build`) ; étape finale `nginx` alpine épinglée.
- **Contrôle des marqueurs** : avant la construction, des fichiers fictifs (`MARQUEUR-…` dans un faux `.env`, un faux CV, un faux journal) sont placés dans le dépôt de travail ; après construction, recherche dans **chaque couche exportée** (`docker save`, extraction des couches) : **aucune occurrence** attendue.
- Images étiquetées par commit (`jobdating-php:<commit>`, `jobdating-web:<commit>`) ; identifiants (`sha256`) consignés.
- **Export** : `docker save -o jobdating-<commit>.tar …` (fichier, jamais un tuyau PowerShell), empreinte SHA-256 ; envoi par `scp -P 4222` ; `load.sh` vérifie l'empreinte puis `docker load -i`.

### 2.2 Nginx (`docker/prod/web/default.conf`) : contrat avec PHP

- **Serveur `:80` (port hôte 8080, Cloudflare)** : `server_name <domaine>` (valeur injectée au démarrage depuis l'environnement, gabarit Nginx) ; adresse du visiteur prise dans **`CF-Connecting-IP`** (module `realip`, source autorisée : la passerelle du réseau Docker du projet, sous-réseau fixé) ; protocole **forcé à HTTPS** pour PHP ; HSTS.
- **Serveur `:81` (port hôte 8081, tunnel SSH)** : `server_name localhost` ; **aucun en-tête de visiteur pris en compte** (adresse = connexion, protocole HTTP) ; pas de HSTS.
- **Serveur par défaut** (tout autre `Host`, sur chaque port) : `444`.
- **Contrat FastCGI** : Nginx transmet à PHP `REMOTE_ADDR` = adresse normalisée, `HTTPS=on` (port 80/Cloudflare) ou rien (port 81), `SERVER_NAME`/`HTTP_HOST` = hôte validé ; il **supprime** les en-têtes `X-Forwarded-*` et `CF-*` avant PHP (`fastcgi_param HTTP_X_FORWARDED_FOR ""` …). **Laravel ne fait confiance à aucun proxy** (aucun changement de `trustProxies`) : `$request->ip()`, `isSecure()` et `url()` viennent de ces valeurs.
- **Maintenance persistante** : si le fichier hôte `/opt/jobdating/<instance>/state/maintenance.on` existe (monté en lecture seule dans `web`), Nginx répond **503** (`maintenance.html`, `Retry-After`) à tout sauf `/up` interne ; indépendant de la recréation de PHP.
- `/api`, `/sanctum`, `/up` → `php:9000` (`SCRIPT_FILENAME /var/www/html/public/index.php`), `client_max_body_size 8m`, `fastcgi_read_timeout 120s` ; écran React : `try_files $uri /index.html`, `/assets/*` en cache long, `index.html` sans cache.
- En-têtes : `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, **CSP** de l'interface (même origine ; `data:` pour les images ; lecteur PDF de même origine) ; en-têtes de Laravel sur les réponses CV **préservés** ; `server_tokens off`, gzip.
- **Journal d'accès** : format sans paramètres (`$uri`), sans cookies ni `Referer` ; journal d'erreurs au niveau `warn`, vérifié sur une erreur CV.

### 2.3 Commandes Artisan (nouvelles)

- **`health:check`** : échoue (code ≠ 0) si la base refuse la connexion, si le schéma n'est pas à jour (`migrate:status` sans migration en attente), si les déclencheurs d'audit manquent, ou si l'écriture puis la lecture d'un fichier témoin dans le disque privé échoue. Sert de contrôle de santé à `php` et aux scripts.
- **`admin:create`** (interactive) : crée le premier administrateur avec un **mot de passe inutilisable haché** (comme `StaffAccountService`) et affiche le **lien d'activation** à l'opérateur (terminal seulement, jamais dans les journaux) ; refuse si un administrateur **actif** existe ; **`--resend`** : réémet un lien pour le **premier administrateur non activé** (et lui seul).
- **`recette:seed`** : refusée si `APP_ENV` ≠ `staging` ; refusée si la base ne porte pas le **marqueur de recette** (`settings`/fichier d'instance écrit par `install.sh --recette`), même vide ; crée un jeu **fictif borné** (référentiels, un événement courant, entreprises et apprenants fictifs, un compte par rôle) avec **mots de passe aléatoires générés à l'exécution**, affichés une seule fois.
- Tests serveur pour chacune (refus, cas nominal, aucune donnée sensible écrite).

### 2.4 `docker-compose.prod.yml`

| Service | Commande | Volumes |
|---|---|---|
| `web` | Nginx | `state/` (lecture seule) ; ports **`127.0.0.1:8080:80`** et **`127.0.0.1:8081:81`** |
| `php` | `php-fpm` (arrêt gracieux `SIGQUIT`, `stop_grace_period: 60s`) | `storage-private` |
| `worker-default` | `queue:work database --queue=default --tries=3 --max-time=3600` | `storage-private` |
| `worker-imports` | `queue:work database-imports --queue=imports --timeout=660` (`stop_grace_period: 11m`) | `storage-private` |
| `scheduler` | `schedule:work` | `storage-private` |
| `mysql` | **`mysql:8.4`** épinglé, `--skip-log-bin`, utf8mb4, durable | `mysql-data` ; **aucun port publié** |

- `name:` du projet = `jobdating-recette` ou `jobdating-prod` (volumes distincts) ; une seule instance publie ses ports à la fois (vérifié par `install.sh`/`deploy.sh`).
- Même `.env` pour tous les services PHP ; secrets MySQL en fichiers (`*_FILE`).
- Santé : `php` → `php artisan health:check` ; `mysql` → requête authentifiée (`mysql -u<app> -p$(cat …) -e 'SELECT 1'`, échoue si refus) ; `web` → `/up` interne.
- Journaux Docker 10 Mo × 3 ; Laravel `daily`, 14 jours ; limites mémoire mesurées (départ : mysql 1,5 Go, php 768 Mo, workers 384 Mo, scheduler 256 Mo, web 128 Mo).

### 2.5 MySQL

- Initialisation par l'image officielle (`MYSQL_DATABASE`, `MYSQL_USER`, `*_PASSWORD_FILE`) ; compte applicatif limité à sa base ; root jamais utilisé par Laravel.
- **`--skip-log-bin`** : déclencheurs d'audit créés par le compte applicatif sans `SUPER` ; reprise possible jusqu'à la **dernière sauvegarde** (pas de journal binaire) — d'où les sauvegardes rapprochées du 25/12 (§ 2.7).
- Vérification par `health:check` (déclencheurs présents, ligne d'audit écrite).

### 2.6 Configuration `deploy/env.production.example` (suivi par Git, aucun secret)

`APP_ENV`, `APP_DEBUG=false`, `APP_URL`, `APP_KEY=` (vide), `LOG_CHANNEL=daily`, `LOG_LEVEL=warning`, `DB_*`, **`SESSION_LIFETIME=720`**, `SESSION_DRIVER=database`, `SESSION_SECURE_COOKIE`, `SESSION_SAME_SITE=lax`, `SESSION_DOMAIN=` (vide : cookie limité à l'hôte), `SANCTUM_STATEFUL_DOMAINS`, `QUEUE_CONNECTION=database`, `CACHE_STORE=database`, `MAIL_*`, plateforme CME (désactivée), `PUBLIC_HOST` (domaine pour Nginx).
- **Tunnel SSH (8081)** : `SANCTUM_STATEFUL_DOMAINS=localhost:8081`, `SESSION_SECURE_COOKIE=false` ; **domaine (8080)** : `APP_URL=https://<domaine>`, `SANCTUM_STATEFUL_DOMAINS=<domaine>`, `SESSION_SECURE_COOKIE=true`. Les deux à la fois pendant la recette (liste Sanctum avec les deux hôtes ; cookie `Secure` → la phase SSH se fait **avant** l'activation du domaine, puis `SESSION_SECURE_COOKIE=true`).

### 2.7 Scripts (`deploy/`)

Tous : `set -euo pipefail`, **un seul verrou détenu par l'opération appelante** (`flock` sur `state/ops.lock`, les sous-étapes ne le reprennent pas), journal de l'opération, aucun secret affiché, refus si l'espace libre est sous la marge mesurée.

- **`install.sh --recette|--prod`** : par **états** consignés dans `state/install.state` (`secrets`, `images`, `mysql-pret`, `migre`, `seed`, `sante`) ; reprend au **dernier état réussi** sans régénérer les secrets ni toucher aux volumes existants ; si un état est incohérent, s'arrête et indique la reprise manuelle. Secrets générés dans des fichiers `600` (`APP_KEY` écrite directement, jamais affichée). Marqueur d'instance écrit en base (recette ou prod).
- **`deploy.sh <commit>`** :
  1. verrou ; **refus un jour d'événement** : interroge la base (tous les événements, date du jour en `Africa/Casablanca`), **refus si la vérification est impossible** ; refus si l'image du commit est absente ;
  2. confirmation par l'opérateur que la CI et l'E2E du commit sur `main` ont réussi ;
  3. mémorise les images en service ;
  4. **fermeture** : crée `maintenance.on` (Nginx → 503), **arrêt gracieux** de `php` (requêtes en cours terminées), des workers (tâches terminées) et du `scheduler` ;
  5. `backup.sh --sous-operation` (capture, **laisse fermé**) ;
  6. `migrate --force` dans un conteneur ponctuel de la nouvelle image ;
  7. recréation des services ; `health:check` **doit réussir** ;
  8. **réouverture** (suppression de `maintenance.on`) seulement si tout a réussi ;
  - échec avant 6 : images précédentes relancées, réouverture ; **échec à 6 ou après** (migration partielle, santé KO après migration réussie) : **site laissé fermé**, procédure de restauration coordonnée (§ 2.8) sur décision.
  - Nettoyage : images au-delà des **deux dernières versions** et cache de construction.
- **`backup.sh`** :
  - **mode complet** (`cron` 02:30 heure du Maroc, **sauf les jours d'événement**, et avant chaque déploiement) : fermeture comme ci-dessus (ou héritée du déploiement), `mysqldump --single-transaction --routines --triggers --no-tablespaces` + archive du disque privé **au même instant**, puis réouverture (sauf sous-opération) **même en cas d'échec** ; durée **chronométrée** sur données fictives.
  - **mode jour J** (`--sans-interruption`, `cron` toutes les 3 h le 25/12, et automatiquement à la place du mode complet un jour d'événement) : `mysqldump --single-transaction` (cohérent pour la base) + archive des fichiers privés prise juste après, **aucune fermeture** (un fichier supprimé entre les deux manquerait : cas rare, documenté).
  - Archive unique chiffrée et authentifiée (`gpg --batch --pinentry-mode loopback --passphrase-file … --symmetric --cipher-algo AES256`), en flux, sans copie en clair ; empreinte SHA-256 ; **en-tête lisible** (instance, commit, date, mode) ; publiée **seulement si tout a réussi** ; garde locale 3 jours.
  - **Copie hors serveur** : `pull-backup.ps1` lancé depuis ton PC (VPN) chaque jour, vérifie l'empreinte ; `backup-status` indique l'âge de la dernière copie récupérée ; **responsable de la copie : toi**, remplaçant à désigner (question au responsable).
- **`restore.sh <archive>`** : vérifie l'empreinte **et** l'authenticité (`gpg` doit réussir) **avant toute action** ; restaure dans une **instance séparée** (`jobdating-restore`, ses volumes, la **clé Laravel de l'instance sauvegardée**, workers et envois arrêtés) ; contrôles : `health:check`, nombres de lignes, **CV fictif ouvert**. Restauration de l'instance active : option explicite + double confirmation, site fermé.

### 2.8 Procédures (`docs/DEPLOIEMENT.md`)

Installation de Docker (dépôt officiel, version récente corrigée), construction et transfert, installation (`install.sh`), tunnel SSH (`ssh -p 4222 -L 8081:127.0.0.1:8081 …`), passage au domaine, mise à jour et retour arrière, **restauration coordonnée** (base + fichiers + clé, décision sur les écritures depuis la sauvegarde), sauvegardes et copie hors serveur, garde des secrets, journaux, ce qu'il ne faut pas toucher.

**Bascule en production (répétée le 23/12, exécutée le 24/12)** : instance de recette fermée et ses ports libérés ; `install.sh --prod` (nouveau projet, nouveaux volumes, **nouvelle clé** et nouveaux mots de passe) ; `admin:create` ; vérifications : aucun compte ni fichier de recette, **activation et réinitialisation reçues par le SMTP de l'école** (ou dérogation écrite : l'administrateur remet les liens d'activation générés par l'application, réinitialisations traitées par l'administrateur), vrais imports ; grande sauvegarde du soir et copie hors serveur ; ouverture aux participants ; Cloudflare Access retiré. L'instance de recette est archivée puis supprimée après le jour J.

### 2.9 Intégration continue et branches

- `ci.yml` : construction des deux images (depuis une copie propre) avec le contrôle des marqueurs ; **backend sur MySQL 8.4** ; `e2e.yml` sur MySQL 8.4.
- Lanceur E2E local inchangé (MySQL 8.0 de développement, volume de développement non touché) ; **qualification 8.4** = CI (backend + E2E) et parcours entreprise rejoué à la main sur la pile de production fictive.
- Branche **`main`** créée depuis `develop` après la fusion de T-01 ; chaque mise en ligne = PR `develop` → `main`.

## 3. Sur le serveur (phase B, chaque commande annoncée et validée)

1. Accord du responsable pour Docker ; installation ; version vérifiée.
2. `/opt/jobdating/` : scripts, Compose, modèle de configuration ; images transférées et vérifiées.
3. `install.sh --recette` ; secrets saisis par toi (compte d'envoi) ; copie de secours de la clé et de la phrase ; `admin:create` ; `recette:seed`.
4. Tests par tunnel SSH (`8081`), liste du § 4.
5. Sauvegarde complète chronométrée, copie sur ton PC, `restore.sh` dans `jobdating-restore`.
6. Domaine relié au port **8080** (accès CME souhaité) ; `SESSION_SECURE_COOKIE=true` ; tests HTTPS hors VPN.
7. 23/12 : répétition de la bascule ; point de décision. 24/12 : bascule.

## 4. Vérifications (pile de production, données fictives, résultats consignés dans `docs/DEPLOIEMENT-RECETTE.md`)

- construction depuis une copie propre ; **marqueurs absents de toutes les couches** ; transfert par fichier, empreinte vérifiée ;
- **installation sur volumes vides** ; **panne simulée** après `mysql-pret` puis reprise ; relance sur instance complète (arrêt propre) ;
- connexion, déconnexion, CSRF, cookies selon le port ; `REMOTE_ADDR` et `isSecure()` vus par PHP sur 8080 (avec `CF-Connecting-IP` simulé) et sur 8081 (en-têtes ignorés) ; **limitation de connexion par adresse** distincte pour deux visiteurs simulés ; `Host` inattendu refusé ;
- CV de 5 Mo déposé puis consulté ; journal Nginx sans lien signé, erreur CV comprise ;
- import d'apprenants : aperçu puis confirmation **qui aboutit** ; **import de CV simulé** (fixture) lu par PHP après recréation de `worker-imports` ; export ;
- mail reçu ; tâche planifiée **exécutée** (`imports:cleanup` sur le volume) ;
- `health:check` en échec quand MySQL refuse, quand une migration manque, quand le volume est en lecture seule ;
- **déploiement** : écriture en cours pendant la fermeture (terminée ou refusée proprement), **sauvegarde refusée** (déploiement arrêté, site fermé), **migration partielle**, **santé KO après migration réussie** → site fermé dans chaque cas ; refus un jour d'événement (date simulée), y compris pour un événement non courant ;
- sauvegarde complète **chronométrée** et mode sans interruption ; `gpg` non interactif sous `cron` ; archive altérée **refusée avant toute action** ; restauration complète dans `jobdating-restore` ;
- **pic disque** (fichier transféré + chargement + deux versions + sauvegardes + recette et prod coexistantes) → marge fixée dans les scripts ;
- suite serveur, PHPStan, Pint ; Vitest, lint, build ; `bash -n` sur chaque script.

## 5. Risques et hypothèses

- Dépendances du responsable (domaine, Docker, disque, sauvegardes hors serveur, SMTP, accès CME) : questions envoyées ; **point de décision le 23/12**, report de l'ouverture soumis au responsable si un point manque.
- Disque 14 Go : images construites sur le PC ; garde locale 3 jours ; marge vérifiée ; agrandissement demandé.
- Pas de journal binaire : perte possible jusqu'à la dernière sauvegarde (au plus 3 h le 25/12).
- Hypothèse : `cloudflared` transmet `CF-Connecting-IP` et joint `127.0.0.1:8080` (vérifié lors du test HTTPS) ; le responsable confirme l'absence de cache sur `/api` et `/sanctum`.
- Compte root et groupe `docker` à confirmer ; PHP jamais en root.

## 6. Ordre

1. Commandes Artisan et tests → images, Nginx, Compose → scripts → vérifications § 4 sur le PC → documentation → CI.
2. Revue du code par Codex (au plus 1 contre-revue), PR, fusion, création de `main`.
3. Phase B selon les jalons.
