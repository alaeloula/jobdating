# Contre-revue du plan T-34 — Test de bout en bout du parcours entreprise sur mobile

Date : **07/12/2026**. Plan **v1.1**. Branche vérifiée : `feature/T-34-e2e-mobile`. Base `develop` : `d54d709f5fd304709b67a69bed0c10c7a327c7ef`. Documents non commités ; code T-34 non écrit.

Contre-revue selon le prompt, AGENTS.md et CLAUDE.md, avec comparaison à la première revue et au code de référence. Décisions 1 à 9 conservées. Aucun conteneur lancé, aucune dépendance installée. Les vérifications ci-dessous portent sur le contrat du plan et le code existant, sans validation d'exécution des futurs montages Docker.

## Suivi des quatre constats et des deux questions

| Point précédent | État | Réponse du plan v1.1 |
| --- | --- | --- |
| Bloquant : isolation avant bootstrap, remise à zéro et processus HTTP | **Corrigé dans la conception du plan** | Décision 6 ; § 2.1–2.4 : masquage de `.env`, du stockage et des caches, environnement contrôlé, compte MySQL limité, contrôle effectif avant migration et `serve --no-reload`. La preuve des montages sur Docker Desktop reste un contrôle préalable de l'implémentation, pas un résultat acquis. |
| Majeur : lancement local/CI et cycle de vie incomplets | **Partiellement corrigé** | Décisions 7 et 9 ; § 3 et § 6 : topologie Docker commune, ports fixes refusés s'ils sont occupés, ordre de démarrage, nettoyage et première validation CI. Il reste l'amorçage des dépendances PHP sur un environnement vierge, constat ci-dessous. |
| Mineur : franchissement de minuit | **Corrigé dans le plan** | Décision 8 ; § 3 étape 2 et § 5 : refus de démarrer de 23:30 à 23:59 en heure du Maroc et diagnostic explicite de fermeture pendant le test. Pas de modification de l'horloge du scénario réel. |
| Mineur : lien CV insuffisant pour vérifier le fichier | **Corrigé** | § 4 et § 5 étape 2 : enregistrement par le service réel, réponse PDF et signature `%PDF`, puis aperçu d'au moins une page ; échec attendu si le fichier factice manque. |
| Question 1 : topologie CI | **Répondue** | Décision 7 : même montage Docker et un lanceur commun, sans API native distincte sur le runner. Les différences de raccordement MySQL sont documentées au § 2.2. |
| Question 2 : minuit et amorçage du workflow | **Répondue** | Décisions 8 et 9 : politique temporelle explicite et déclencheur PR provisoire pour valider le workflow, retiré avant fusion. |

## Nouveau constat

### 1. Majeur — Le volume de dépendances PHP supposé existant n'est pas préparé sur une CI neuve

**Plan :** § 2.1, ligne 32 ; ordre du lanceur § 3, lignes 63–66 ; CI § 6, ligne 102. **Code de référence :** `docker/php/Dockerfile`, `docker-compose.yml`, `backend/artisan:10` et scripts de `backend/composer.json`.

**Problème confirmé par lecture :** le plan monte `/app/vendor` depuis le volume `backend-vendor` « existant », en lecture seule. L'image PHP actuelle installe les extensions et copie le binaire Composer, mais n'installe pas les dépendances du projet. Le job e2e prévu liste Docker, Node, `npm ci` et Chromium, sans préparation Composer. Il ne peut donc pas supposer disposer du volume déjà rempli sur le poste de développement. Le nouveau projet Compose ne désigne pas non plus automatiquement le volume du projet de développement : son nom réel ou son caractère externe devra être explicite.

**Scénario :** premier lancement sur un runner vierge, ou sur un poste sans volume PHP initialisé. Si le volume est déclaré externe, il manque ; s'il est créé vide, `/app/vendor/autoload.php` manque. `artisan e2e:check` échoue alors avant même d'exécuter ses gardes. Le montage en lecture seule ne permet pas de remplir ce volume depuis le conteneur d'application.

**Impact :** le premier essai CI et la commande locale ne sont pas reproductibles depuis les prérequis énoncés. Aucun conteneur n'a été lancé pour reproduire cette conséquence ; elle découle du contenu de l'image et de la dépendance explicite d'Artisan à l'autoloader.

**Correction minimale :** ajouter une étape explicite d'installation des dépendances depuis `composer.lock`, dans un volume/image maîtrisé, avant les appels Artisan. Une préparation distincte peut écrire un volume vendor dédié, ensuite monté en lecture seule dans l'API. Un cache peut accélérer cette étape, mais son absence doit être supportée. Si le volume de développement est réutilisé en local, ne pas le modifier ni le supprimer depuis le nettoyage e2e.

Les scripts Composer actuels incluent `artisan package:discover` : la préparation des dépendances doit donc déjà bénéficier des masquages et de l'environnement e2e contrôlé avant tout script qui initialise Laravel. Ne pas reprendre `composer run setup`, qui prévoit notamment la création de `.env`. Tester un démarrage sans aucun cache de dépendances dans la CI et documenter l'installation locale correspondante.

**Fréquence / report :** systématique sur un environnement vierge sans étape supplémentaire ; à corriger dans T-34. Ce n'est pas un cas rare reportable sans impact sur la validation CI.

## Points vérifiés sans remarque

- **Masquage des fichiers :** une lecture via `/app/.env` doit atteindre le fichier vide, et les racines usuelles des disques Laravel doivent atteindre les volumes e2e. Le montage du code en lecture seule ajoute une protection contre les écritures accidentelles. Les chemins résolus et les montages imbriqués devront être vérifiés sur Windows/Docker Desktop ; le nom d'un volume ne constitue pas, à lui seul, cette preuve. S'assurer que le vidage/recréation ne concerne que les volumes e2e, sans recopier de contenu du stockage de développement.
- **Chargement Laravel :** l'absence de `.env.e2e` provoque maintenant un refus du lanceur, tandis que le fichier vide masque la cible de repli. Le cache extérieur est masqué. L'option `--no-reload` transmet l'environnement au processus HTTP enfant dans le code installé de `ServeCommand`. Cette combinaison traite les exceptions relevées dans la première revue ; elle doit être identique pour préparation, seeding et API.
- **Droits MySQL :** le compte applicatif dédié est une protection indépendante des variables de configuration. La préparation administrateur reste distincte, limitée à la base et au compte e2e. `CREATE USER IF NOT EXISTS` et `GRANT` ne retirent pas d'éventuels droits anciens : le contrôle des bases visibles doit donc rester bloquant si le compte préexiste avec des droits plus larges, sans se connecter à ces bases pour les tester.
- **Contrôle effectif :** environnement, configuration résolue, base de la connexion, session, racines des disques, contenu du fichier masqué et absence de cache sont prévus avant `migrate:fresh`. Le contrôle doit vérifier d'abord les paramètres et chemins sans ouvrir une connexion à une cible rejetée ; seules les requêtes de diagnostic sur la connexion e2e autorisée viennent ensuite. Le seeder reste une seconde garde, puisque `FreshCommand` supprime les tables avant de l'appeler.
- **Connexions configurées :** fixer explicitement le pilote MySQL dans l'environnement fictif et distinguer résolution des paramètres d'une connexion de son ouverture. Les connexions inutilisées de `config/database.php` ne nécessitent pas de connexions réelles vers SQLite/PostgreSQL/SQL Server pour être contrôlées. Une configuration interdite doit être refusée sans tentative de lecture de données étrangères.
- **Tests négatifs :** leur principe est réalisable sans données réelles : isoler la logique de garde, simuler les réponses de connexion et les droits, employer des fichiers/racines temporaires et vérifier le refus ainsi que l'absence d'appel destructeur. Changer seulement un nom de base dans la configuration puis laisser s'exécuter les requêtes réelles serait insuffisant. Les montages effectifs restent une vérification d'intégration distincte, dans le conteneur isolé, avant toute remise à zéro.
- **API et Vite :** écoute sur `0.0.0.0` dans le conteneur, publication sur la boucle locale de l'hôte, port Vite strict et cible du proxy fournie à son processus. Le lanceur gère les deux serveurs avant Playwright : l'ancien problème d'ordre `webServer`/`globalSetup` est ainsi évité. La disponibilité HTTP doit être vérifiée sur les processus créés, sans réutilisation d'un serveur déjà présent.
- **Verrou et nettoyage :** séquence et traitement des échecs sont définis. Réaliser la prise de verrou de manière atomique, enregistrer les ressources possédées par l'exécution et libérer le verrou même si la préparation échoue. Sous Windows, vérifier l'arrêt de l'arbre de processus Vite/npm ; cibler le conteneur e2e, sans `down` global ni suppression des volumes du développement. Ce sont des vérifications d'implémentation, pas de nouvelles décisions métier.
- **Minuit :** la fenêtre interdite réduit le risque et le franchissement restant est diagnostiqué comme échec explicite, pas comme réussite ou omission du test. Contrôler la date effective avant d'attribuer une fermeture à minuit : une fermeture hors de ce cas doit rester un défaut à investiguer. La politique validée ne promet plus que le scénario est toujours le jour J par sa seule date de seeding.
- **CV :** `CvStorage` utilise le disque privé local, chiffre le contenu et conserve les métadonnées via le service. Le nouveau plan vérifie la réponse déchiffrée et le rendu PDF, ce qui est cohérent. Le seeder doit appeler ce service hors d'une transaction englobante : `CvService` impose déjà cette contrainte. Aucun vrai document n'est nécessaire.
- **Scénario :** attentes de sauvegarde avant départ et finalisation, reprise du passage incomplet, annulation logique, deux passages/deux apprenants au final, contrôle API avant déconnexion et contexte Sanctum sont explicites. CURRENT_TASK est corrigé sur le total final. L'absence de confirmation de départ lorsque tout est sauvegardé respecte les protections existantes ; ne pas forcer son contournement si elle apparaît.
- **CI et artefacts :** déclencheur PR provisoire pour la première validation, puis déclencheurs définitifs validés. Les artefacts sont limités aux sorties Playwright, pendant sept jours. Les échecs de préparation sans navigateur doivent produire un diagnostic de lancement ; l'absence de trace navigateur dans ce cas n'est pas un défaut. Le coût du job doit inclure installation des dépendances, construction d'image et éventuels caches froids.

Les points d'isolation ci-dessus valident l'orientation du plan. Ils ne certifient pas des montages Docker, un garde-fou ou un scénario encore non implémentés.

## Questions éventuelles

Les deux questions de la première revue ont reçu une réponse validée. Aucune nouvelle décision métier requise ; préciser la préparation des dépendances PHP relève de la réalisation du lancement Docker commun.

## Contrôles locaux et limites

Lecture des fichiers de référence, notamment du framework installé, du Dockerfile et des scripts Composer. `git diff --check` : réussi, avertissement LF/CRLF sur CURRENT_TASK. Branche et SHA de base vérifiés.

Aucun conteneur lancé, aucune dépendance installée, aucun test exécuté. Aucune initialisation de Laravel ni requête SQL exécutée. Aucun vrai CV, fichier de Téléchargements, classeur ou `backend/.env` ouvert ; aucune interrogation ni migration sur `jobdating`, `jobdating_test` ou `jobdating_e2e`. Aucun fichier source ou test modifié, aucun commit ni push. Seul livrable : ce rapport.

## Verdict

**Plan à revoir.** Les protections d'isolation, le CV réel, la politique de minuit et le premier déclenchement CI sont désormais cadrés. La préparation du volume de dépendances PHP manque encore pour que le lancement commun fonctionne sur une CI neuve. Compléter ce préalable avant de considérer le plan exécutable.
