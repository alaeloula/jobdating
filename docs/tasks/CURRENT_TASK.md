# Tâche courante – T-01 (JD-14) : mise en ligne sur le serveur YouCode / 1337

Branche prévue : `feature/T-01-deploiement` (base `develop`, `a122403`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). **Urgent** : jour J le **25/12/2026**, dans 7 jours ; la recette par l'équipe CME doit avoir lieu avant.

## Références

- BACKLOG **T-01** : mise en ligne, Docker, HTTPS, déploiement depuis `main`, sauvegardes hors du serveur.
- ARCHITECTURE **§ 9** : un même domaine pour l'application et l'API ; sauvegarde quotidienne de la base et des CV, **restauration testée avant le jour J** (EXI-FIA-02) ; **aucun déploiement le jour d'un événement** (EXI-DISP-01).
- DECISIONS **12/11** : conteneurs Docker sur le serveur, Dockerfiles à produire avec T-01 ; question **ARCH-01** encore ouverte (domaine, proxy et HTTPS, MySQL, sauvegardes, mode de déploiement).
- Serveur, relevé le 18/12 dans la session de déploiement (lecture seule) : Ubuntu 24.04, 6 processeurs, 5,8 Go de mémoire, **disque 14 Go dont 5,3 Go libres**, **Docker absent**, accès par VPN puis SSH (port 4222, compte root), **tunnel Cloudflare** (`cloudflared`) géré depuis le tableau de bord Cloudflare par le responsable du serveur, aucun port web ouvert.
- Code existant : `docker-compose.yml` (développement : MySQL, PHP, Mailpit), `docker-compose.e2e.yml` ; file d'attente `database` (imports, envoi des liens) ; tâches planifiées dans `routes/console.php` (purges, relances du suivi, nettoyage des imports) ; mails d'activation et de réinitialisation ; dépôt GitHub **public** ; pas de branche `main` (seulement `develop`).

## Points à trancher (proposés le 18/12) — **validés le 18/12**

1. **Une seule instance sur ce serveur**, en deux temps : d'abord **préproduction** pour la recette de la CME, avec les comptes et données **fictifs** (`DemoAccountsSeeder`) ; puis, avant le jour J, **base remise à zéro** et passage en **production** (vrais imports, aucun compte de test). Pas de serveur séparé pour la préproduction.
2. **Conteneurs** (nouveau `docker-compose.prod.yml`, Dockerfiles de production) :
   - **web** (Nginx) : sert l'écran React construit et transmet `/api` et `/sanctum` à PHP ; **seul port publié : `127.0.0.1:8080`** (local seulement) ;
   - **php** (PHP-FPM 8.4, dépendances sans les outils de développement, caches Laravel) ;
   - **worker** (file d'attente) et **scheduler** (tâches planifiées), même image que php ;
   - **mysql** 8, dédié, mode strict, port non publié, données dans un volume ;
   - stockage privé des CV dans un volume ; redémarrage automatique de chaque conteneur.
3. **HTTPS par Cloudflare** : le tunnel du responsable envoie le domaine vers `http://localhost:8080` ; Laravel fait confiance au proxy (protocole HTTPS transmis) ; cookies de session sécurisés. `APP_URL`, `SESSION_DOMAIN` et `SANCTUM_STATEFUL_DOMAINS` sont réglés dans le `.env` du serveur quand le domaine est connu, **sans changer le code**. En attendant, test depuis ton PC par **tunnel SSH** (`http://localhost:8080`).
4. **Secrets** : le `.env` de production n'existe **que sur le serveur** (lisible par root seulement), jamais dans le dépôt ni dans les messages ; `APP_KEY` généré sur le serveur ; mots de passe MySQL générés sur le serveur ; **jeton de la plateforme CME saisi par toi seul** sur le serveur.
5. **Déploiement** : le serveur est derrière le VPN, donc GitHub ne peut pas le joindre. Proposition : un script `deploy.sh` lancé **sur le serveur** (récupère la branche `main`, reconstruit, migre, vide et refait les caches) ; création de la branche `main` (fusion `develop` → `main` par PR pour chaque mise en ligne). Le déploiement **automatique** reste une question pour le responsable.
6. **Sauvegardes** : chaque nuit, copie de la base et des CV, chiffrée, gardée 7 jours sur le serveur ; **copie hors du serveur** dès que le responsable indique une destination ; **restauration testée** avant le jour J.
7. **Mails** (activation des comptes, mot de passe oublié) : il faut un **serveur SMTP** réel. **Précision du 18/12** : pas de serveur de mail installé sur ce serveur (mails rejetés ou classés en indésirables sans enregistrements DNS du domaine, port 25 souvent bloqué) ; on utilise un **compte d'envoi** fourni par l'école ou un service d'envoi, configuré dans le `.env` (question au responsable). Sans lui, les comptes peuvent être activés par les liens générés par l'administrateur (déjà prévu). **Choix du 18/12** : pour les tests, le compte de messagerie personnel du responsable technique (mot de passe d'application saisi par lui seul dans le `.env` du serveur) ; le compte d'envoi de l'école le remplace avant la production.
8. **Questions encore ouvertes pour le responsable** : nom de domaine (relié à `localhost:8080`) ; agrandissement du disque à 30 ou 40 Go ; accord pour installer Docker ; compte root ou `ycloud` ; destination des sauvegardes hors serveur ; SMTP.
9. **Sur le serveur, chaque commande est annoncée et attend ton accord** ; aucune modification du pare-feu, de SSH (port 4222) ni de `cloudflared`.
10. **Hors périmètre** : Reverb (non utilisé à ce jour), supervision avancée, test de charge (tâche à part), recette elle-même (T-50).

## Précisions après les revues du plan (18/12, plan v1.2, acceptées par l'utilisateur)

Elles **remplacent** les points correspondants ci-dessus :
- point 1 : recette et production sont **deux installations séparées** (`jobdating-recette`, `jobdating-prod`), avec leurs propres volumes et secrets ; comptes de recette créés par `recette:seed` (`APP_ENV=staging`, mots de passe aléatoires), `DemoAccountsSeeder` reste réservé au local ; premier administrateur créé par `admin:create` ;
- point 2 : deux workers (`default` et `imports`) ; **MySQL 8.4** ; ports locaux **8080 (tunnel Cloudflare)** et **8081 (tunnel SSH)** ;
- point 3 : Laravel ne fait confiance à aucun proxy ; Nginx transmet à PHP l'adresse du visiteur et le HTTPS ;
- point 5 : images **construites sur le PC** à partir d'une copie propre du commit, transférées par fichier ; mise à jour par `deploy.sh` avec maintenance persistante ;
- point 6 : garde locale **3 jours** ; pas de maintenance le 25/12 (sauvegardes sans interruption toutes les 3 h ce jour-là) ;
- point 7 : le **SMTP de l'école est obligatoire pour la bascule**, sauf dérogation écrite du responsable.
- Jalons : recette CME le 22/12 au plus tard, répétition de la bascule et point de décision le 23/12, bascule le 24/12.

- **Correction du 21/12 (hypothèse fausse)** : le `cloudflared` présent sur le serveur ne publie rien ; c'est un client utilisé par un autre service. Aucun tunnel n'existe encore pour JobDating : le responsable doit en créer un (domaine → `http://127.0.0.1:8080`). Le choix du serveur est à confirmer par lui avant d'installer Docker (machine déjà utilisée par un autre service).

## Critères d'acceptation

- Sur le serveur, `docker compose -f docker-compose.prod.yml up -d` démarre l'application ; elle répond sur `127.0.0.1:8080` uniquement.
- Depuis ton PC (VPN et tunnel SSH), connexion et navigation avec un compte fictif : session, CSRF, fichiers CV et tâches de fond fonctionnent.
- Quand le domaine est relié : accès en HTTPS depuis l'extérieur, connexion qui tient (cookies), aucune autre modification du code.
- Un `deploy.sh` documenté met à jour l'application en quelques minutes ; une sauvegarde est faite puis **restaurée avec succès** sur une base de test.
- Aucun secret dans le dépôt ; procédure de mise en ligne et de restauration écrite dans `docs/`.
