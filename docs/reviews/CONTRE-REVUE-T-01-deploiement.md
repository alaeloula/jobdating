# Contre-revue du code T-01 — Mise en ligne

Revue indépendante du 21 décembre 2026 pour JD-14. Branche `feature/T-01-deploiement`, base `develop` à `a122403`. Le périmètre couvre le diff et les fichiers non suivis de T-01, avec les exclusions du mandat. Références de décision dans le [plan v1.3](../tasks/PLAN-T-01.md) et la [revue initiale](REVIEW-T-01-deploiement.md). Les décisions E-01 à E-21 restent acquises.

## Suivi des 14 constats

| Nº | Constat initial | État | Preuve |
| --- | --- | --- | --- |
| 1 | Sauvegarde qui rouvre un site volontairement fermé | Partiel | Marqueur conservé sans arrêt ni démarrage sur un site déjà fermé. Sur redémarrage refusé, archive publiée, marqueur conservé et code 1. Les deux sondes attendues passent sur doubles. Le retrait du marqueur peut toutefois échouer avec un code 0 (constat 3). `deploy/backup.sh:37–42,54–64,83–110`. |
| 2 | Restauration active qui détruit l'état présent | Partiel | La paire distincte et la vérification avant réouverture sont prévues. Un échec remonté au script rétablit les deux références dans la sonde. Deux chemins laissent l'ancienne paire exposée ou la candidate sélectionnée avant validation (constats 1 et 2). `deploy/restore.sh:52–71,112–134`. |
| 3 | Copie hors serveur partielle réputée complète | Corrigé | Copie en répertoire provisoire, vérification de chaque empreinte et publication ensuite. Sonde SSH/SCP simulée avec échec au troisième fichier, relance qui publie, puis refus de la copie publiée après altération, codes 1, 0 et 1. `deploy/pull-backup.ps1:17–33,42–65`. |
| 4 | Événement fictif daté du jour du seed | Corrigé | `--date` obligatoire, date civile valide et sans date passée. Le guide indique le 22/12 et explique comment modifier le jour. La suite passe avec une horloge figée et un événement distinct du jour de création. `backend/app/Console/Commands/RecetteSeed.php:32,54–82`, `backend/tests/Feature/Deployment/DeploymentCommandsTest.php:173–192`, `docs/DEPLOIEMENT.md:66–68`. |
| 5 | Marqueurs de fuite hors des contextes Docker testés | Corrigé | Marqueurs créés dans les contextes de construction, puis recherche dans l'archive, avec témoin positif compressé. Contrôle par lecture. L'essai sans exclusions est consigné dans `docs/PROGRESS.md:1293`. `deploy/build.sh:57–105,109–125`. |
| 6 | Vérification de sauvegarde dépendant de l'ancien serveur | Corrigé | Projet `restore` indépendant, configuration recréée avec le profil SSH sur le port prévu, services d'envoi et de fond absents. `restore:verify` passe sur un CV fictif et refuse un fichier absent ou une autre clé dans la suite locale. La restauration Docker de bout en bout sans dossier d'origine est consignée dans `docs/PROGRESS.md:1293`. `deploy/restore.sh:67–93`. |
| 7 | Installation qui mémorise un environnement incomplet | Corrigé | Fichier temporaire protégé, validation avant remplacement, vérification lors de la reprise. Le refus d'un fichier tronqué et la reprise sont consignés dans `docs/PROGRESS.md:1293`. `deploy/lib.sh:139–168`, `deploy/install.sh:42–55`. |
| 8 | Origine Cloudflare insuffisamment isolée | Partiel | Le guide demande désormais l'exclusivité du relais et la vérification de l'adresse du visiteur. L'essai positif sur téléphone ne valide pas l'exclusivité. Celle-ci reste à établir avec le responsable (constat 6). `docs/DEPLOIEMENT.md:78–90`. |
| 9 | URL signée des CV dans les erreurs Nginx | Corrigé | La route des fichiers CV désactive le journal d'erreurs Nginx de la zone. Le journal d'accès conserve le code HTTP et emploie `$uri`, sans paramètres. Contrôle par lecture. `docker/prod/web/jobdating-common.inc:13–20`, `docker/prod/web/nginx.conf:18–19`. |
| 10 | Double transfert et risque de viser la mauvaise installation | Corrigé | Archive de scripts distincte des images avec empreintes, ordre de transfert indiqué, instance explicite dans `jd.sh`. La réservation des mêmes ports pour recette et production impose l'arrêt de la recette à la bascule, comme indiqué dans le guide. `deploy/build.sh:126–129`, `deploy/load.sh:10–15`, `deploy/jd.sh:4–8`, `docs/DEPLOIEMENT.md:27–45,145–151`. |
| 11 | Droits MySQL trop larges pour l'application | Partiel | Le compte courant reçoit uniquement `SELECT`, `INSERT`, `UPDATE`, `DELETE` sur sa base. Le script contrôle les droits attribués. Installation, migration, restauration et réouverture manuelle emploient le propriétaire pour contrôler l'audit. Deux chemins de reprise contournent encore ce contrôle (constat 4). `deploy/lib.sh:103–120`, `backend/app/Console/Commands/HealthCheck.php:58–69,97–105`. |
| 12 | Images nécessaires au retour supprimables et rétention incomplète | Corrigé | Versions actives, dernière saine et versions des manifestes conservés protégées. Purge des sauvegardes terminées selon la fenêtre prévue, avec conservation de la plus récente. Le guide demande de garder l'image correspondante avec la copie hors serveur. `deploy/lib.sh:190–194`, `deploy/deploy.sh:69–75`, `deploy/backup.sh:101–108`, `docs/DEPLOIEMENT.md:120–129`. |
| 13 | Horaire dépendant de `CRON_TZ` | Corrigé | Minuteries systemd avec le fuseau `Africa/Casablanca` explicite, contrôle des prochaines exécutions dans le guide. Lecture des unités et de la syntaxe systemd. `deploy/systemd/jobdating-backup@.timer:7`, `deploy/systemd/jobdating-backup-jourj.timer:6`, `docs/DEPLOIEMENT.md:109–115`. [Syntaxe des calendriers systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.time.html) |
| 14 | Test des accès de recette comparant uniquement des condensats | Corrigé | Le test de recette compare l'ensemble des valeurs de sortie capturées en mémoire, contrôle leur unicité et les vérifie contre les comptes, puis vérifie le refus d'un second seed. Suite locale réussie. `backend/tests/Feature/Deployment/DeploymentCommandsTest.php:182–203`. |

## Nouveaux constats et écarts résiduels

### 1. Bloquant — Compose peut sélectionner la paire active pendant la restauration

**Échéance — avant la bascule du 24/12.** `deploy/lib.sh:25–32`, `deploy/restore.sh:54–64,112–126`, `docker-compose.prod.yml:132–138`.

**Scénario confirmé pour la sélection.** Rendre la configuration d'un projet fictif avec une nouvelle valeur de `DATA_SUFFIX` dans `compose.env`, puis refaire `docker compose config` avec l'ancien suffixe exporté dans le processus. Les volumes de la paire candidate apparaissent au premier rendu, ceux de l'ancienne paire au second. La même priorité s'applique à `RELEASE`. Aucun volume n'a été monté dans cette sonde. [Priorité des variables Compose](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/#ways-to-set-variables-with-interpolation)

**Impact.** La restauration active écrit son suffixe dans le fichier, mais la commande SQL cible le MySQL résolu par Compose. L'import peut écraser les tables de la base à préserver. Le conteneur de copie des fichiers calcule son volume d'après le fichier, ce qui peut également dissocier base et fichiers. Le retour à l'ancien suffixe ne remettrait pas les données SQL en place.

**Correction minimale.** Faire de la configuration de l'instance la seule source des variables qui choisissent l'image et les volumes, y compris pour les commandes Docker directes. Avant toute écriture, vérifier que les deux noms effectifs attendus sont distincts de la paire active et libres, puis vérifier le montage du conteneur MySQL avant l'import.

### 2. Bloquant — Une restauration interrompue laisse une paire candidate ouvrable

**Échéance — avant la bascule du 24/12.** `deploy/restore.sh:112–134`, `deploy/reopen.sh:8–17`, `backend/app/Console/Commands/HealthCheck.php:47–52,73–79`, `docs/DEPLOIEMENT.md:99–105,136–141`.

**Scénario confirmé sur doubles.** Après modification des deux références, faire échouer le démarrage de MySQL dans le script. Le chemin prévu renvoie 1, rétablit les deux anciennes références et laisse le site fermé. Interrompre le processus au même stade fait sortir avec le code 143 et laisse les références candidates persistées. Les anciennes références, conservées dans des variables Bash, ne sont plus disponibles pour le chemin de reprise. Le retour ordinaire dépend aussi du succès de la journalisation et des deux écritures successives.

**Impact.** Après une interruption survenant une fois le SQL chargé, `reopen.sh` peut rencontrer un schéma à jour, des déclencheurs présents et un volume inscriptible alors que l'extraction des CV est inachevée ou que la fermeture des sessions n'a pas été exécutée. Le script ne vérifie ni l'état de la restauration ni `restore:verify` et peut relancer les tâches de fond sur cette paire. Cet effet est établi par lecture des contrôles, sans réouverture d'une pile réelle.

**Correction minimale.** Enregistrer durablement l'ancienne paire, la candidate et l'état de validation avant le changement de référence. Publier la nouvelle configuration en une seule écriture. Couvrir les sorties et interruptions récupérables, et utiliser l'état persisté pour reprendre après un arrêt brutal. `reopen.sh` doit refuser une restauration en cours et n'accepter qu'une paire vérifiée ou un retour explicite à l'ancienne paire. Préciser dans le guide qu'en cas d'échec le site reste fermé jusqu'à cette reprise.

### 3. Majeur — Un échec de retrait du marqueur est annoncé comme une réouverture

**Échéance — avant installation.** `deploy/lib.sh:60–61`, `deploy/backup.sh:54–64,83–110`, `deploy/deploy.sh:43`.

**Scénario confirmé sur doubles.** Laisser la sauvegarde fermer le site, simuler un redémarrage sain, puis faire échouer la suppression du seul marqueur de maintenance. Le script annonce « Site rouvert », publie l'archive, renvoie 0 et laisse le marqueur. L'appel dans `reopen_own || …` neutralise `set -e` dans la fonction. Le succès de l'écriture du message masque l'échec de `rm`.

**Impact.** Le site continue à répondre en maintenance alors qu'un opérateur ou le service planifié peut considérer l'opération réussie.

**Correction minimale.** Faire échouer explicitement `maintenance_off` si le marqueur n'a pas été supprimé. Faire remonter son statut à chaque appelant, en particulier dans les fonctions utilisées par `if` et `||`. Afficher la confirmation uniquement après retrait vérifié.

### 4. Majeur — Deux réouvertures automatiques sautent le contrôle des déclencheurs

**Échéance — avant installation.** `deploy/lib.sh:87–109`, `deploy/backup.sh:54–60`, `deploy/deploy.sh:36–44`, `backend/app/Console/Commands/HealthCheck.php:58–69,84–93`.

**Scénario.** Sur une base de test au schéma à jour, rendre un déclencheur d'audit indisponible, puis suivre le chemin de réouverture d'une sauvegarde complète ou de retour avant migration. À la lecture, les deux branches n'exigent que `wait_app`. Dans la sonde MySQL, le contrôle avec le compte courant a affiché « non vérifiables avec ce compte » et renvoyé 0. Le test propriétaire qui exige un déclencheur absent obtient une erreur. La combinaison de ces deux comportements dans une réouverture est déduite des appels des scripts. [Visibilité des déclencheurs dans MySQL 8.4](https://dev.mysql.com/doc/refman/8.4/en/information-schema-triggers-table.html)

**Impact.** L'application peut reprendre les écritures sans audit complet. Les parcours normaux d'installation, de migration et de restauration contrôlent déjà les déclencheurs avec le propriétaire.

**Correction minimale.** Exiger le contrôle propriétaire avant ces deux réouvertures et rendre l'impossibilité de vérifier l'audit bloquante dans ce mode. Garder le contrôle courant compatible avec les droits restreints.

### 5. Majeur — Le verrou hérité et le mode de sauvegarde complète reposent sur des indicateurs non vérifiés

**Échéance — avant installation.** `deploy/lib.sh:43–49`, `deploy/deploy.sh:52–55`, `deploy/backup.sh:21–42,67–92`.

**Scénario confirmé pour le verrou.** Dans une instance temporaire, conserver le verrou dans un premier processus. Un second processus sans indicateur est refusé. Avec le seul indicateur `JOBDATING_LOCK_HELD=1` et le descripteur 9 fermé, il passe l'appel à `take_lock`. Le sous-processus normal, lui, hérite bien du descripteur de la même instance. Par lecture, l'option `--sous-operation` seule saute l'arrêt des services et le contrôle du jour d'événement. Un marqueur préexistant ne prouve pas non plus l'arrêt des écritures des workers, du planificateur ou de PHP.

**Impact.** Un mauvais lancement peut faire se chevaucher deux opérations ou faire publier comme « complète » une archive prise pendant des écritures ou sur un état intermédiaire. Les empreintes valident le transfert des fichiers, pas la cohérence de la paire.

**Correction minimale.** Vérifier que la sous-opération a hérité du descripteur verrouillé de l'instance et que le site est fermé avec les services d'écriture arrêtés. Chaque autre lancement doit prendre son propre verrou. Si le site était déjà fermé et que l'arrêt des écritures ne peut être établi, l'archive doit être signalée comme une capture sans garantie de cohérence ou la sauvegarde complète doit être refusée.

### 6. Majeur — Le guide ne donne pas de preuve d'exclusivité de l'origine Cloudflare

**Échéance — avant installation avec accès HTTPS.** `docs/DEPLOIEMENT.md:73–90`, `docker-compose.prod.yml:37–41`, `docker/prod/web/default.conf.template:21–26,40–43`.

**Risque conditionnel à l'hôte.** Suivre le § 4 et obtenir l'adresse publique du téléphone dans le journal confirme que le chemin autorisé transmet l'information attendue. Cet essai réussirait aussi si un autre processus ou autre compte sur l'hôte pouvait joindre l'origine qui lui fait confiance. La séparation des ports Cloudflare et SSH ne constitue pas en soi une restriction entre processus locaux.

**Impact.** Le contrôle de l'adresse utilisé par la limite d'essais dépendrait alors d'une information que le relais seul est censé fournir. La revue n'établit pas l'existence d'un tel accès sur le serveur choisi.

**Correction minimale.** Faire consigner le mécanisme d'isolation par le responsable et vérifier que l'origine Cloudflare est accessible par le relais autorisé et refusée depuis un compte local non autorisé. Garder le domaine fermé tant que ce contrôle manque. La recette par le chemin SSH reste possible sans cette ouverture. [En-têtes du relais Cloudflare](https://developers.cloudflare.com/fundamentals/reference/http-headers/#trust-visitor-ip-headers)

## Contrôles locaux

- `php artisan test tests/Feature/Deployment --do-not-cache-result` **10 tests réussis, 77 assertions**, code 0. Exécution dans Docker avec l'image de développement locale, MySQL 8.4, un réseau et un volume propres, le code monté en lecture seule, des données fictives et une clé éphémère pour les tests. Une première image indisponible a empêché le lancement. Le premier passage effectif a donné 9 réussites et une erreur liée à une clé de test manquante. Le dernier passage a corrigé ce paramétrage.
- Sonde MySQL 8.4 distincte sur le schéma fictif migré. `SHOW GRANTS` donne `USAGE` global et les quatre droits de lecture et d'écriture des lignes sur la base de test pour `jobdating_app`. `health:check` renvoie 0 avec l'avertissement d'audit pour ce compte et 0 sans cet avertissement pour le propriétaire. Les ressources MySQL de la revue ont été supprimées.
- PHPStan avec `--memory-limit=1G`, code 0. Pint sur les 9 fichiers PHP de T-01, code 0. `bash -n` sur 10 scripts, code 0. Analyse syntaxique de `pull-backup.ps1`, aucune erreur. `git diff --check a122403`, code 0 avec avertissements Git de conversion de fins de ligne.
- Sondes indépendantes sur doubles pour la sauvegarde sur site fermé, le redémarrage refusé, le marqueur impossible à retirer, la restauration avec erreur remontée et avec interruption, le verrou hérité et la copie interrompue. Rendus Compose réels, sans démarrage de conteneur, pour la priorité du suffixe.
- Aucune connexion au serveur cible. La suite applicative complète, la reconstruction des images, la restauration Docker de bout en bout et l'exécution des minuteries n'ont pas été rejouées dans cette contre-revue. Les essais de qualification consignés dans `docs/PROGRESS.md` sont attribués à leur auteur.

## Verdict

**À reprendre.** La bascule du 24/12 dépend de deux garanties encore absentes. L'import doit être contraint à une paire distincte de celle à préserver, et la réouverture doit refuser une paire dont la restauration n'a pas été validée. Les dix tests de déploiement passent, mais ne couvrent pas ces chemins des scripts.
