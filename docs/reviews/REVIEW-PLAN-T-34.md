# Revue du plan T-34 — Test de bout en bout du parcours entreprise sur mobile

Date : **07/12/2026**. Plan v1.0. Branche vérifiée : `feature/T-34-e2e-mobile`. Base `develop` : `d54d709f5fd304709b67a69bed0c10c7a327c7ef`. Documents non commités ; code T-34 non écrit.

## Références et périmètre

Lecture du prompt, du plan, de CURRENT_TASK, d'AGENTS.md et de CLAUDE.md ; CDC 6.5 et 11.1, architecture et configuration actuelle du dépôt. Inspection du code Laravel installé pour le chargement dotenv, le cache de configuration, le chemin de stockage, `artisan serve` et `migrate:fresh` ; aucune initialisation de l'application réelle exécutée.

Les décisions 1 à 5, dont Playwright/Chromium en développement et la base séparée, sont conservées. Le choix de l'outil n'est pas rouvert. Aucune dépendance installée. Les constats concernent les garanties et la faisabilité du plan, pas des défauts reproduits d'une implémentation e2e déjà livrée.

## Constats

### 1. Bloquant — L'isolation doit être garantie avant le bootstrap, la suppression des tables et le lancement du serveur HTTP

**Plan :** § 2, lignes 21–25 ; § 5 et § 8. **Sources locales :** `backend/vendor/laravel/framework/src/Illuminate/Foundation/Bootstrap/LoadEnvironmentVariables.php`, `Application.php`, `Console/ServeCommand.php` ; `backend/config/database.php`, `filesystems.php`.

**Problème confirmé par lecture du framework installé :** `APP_ENV=e2e` choisit `.env.e2e` seulement si ce fichier existe et si la configuration n'est pas déjà en cache. Si le fichier manque, le chargeur conserve le nom `.env` et le charge ; si la configuration est en cache, il ignore entièrement dotenv. Le dépôt utilise également un repository dotenv immuable : une variable de processus déjà définie prime sur le fichier. La seule affirmation « APP_ENV=e2e, donc .env jamais lu » est ainsi insuffisante.

Le contrôle doit porter sur la configuration réellement utilisée, pas seulement sur `env('DB_DATABASE')` : `DB_URL`, une connexion de session distincte ou une configuration en cache peuvent changer la cible effective. Le contrôle annoncé dans la commande de préparation va dans le bon sens, mais doit être défini avant toute opération destructive et complété pour le stockage.

**Autre point concret :** `ServeCommand::startProcess()` peut retirer des variables de `$_ENV` du processus HTTP enfant lorsque le rechargement est activé. `APP_ENV` figure dans sa liste de transmission ; `LARAVEL_STORAGE_PATH` et `APP_CONFIG_CACHE` n'y figurent pas. Une vérification réussie dans la préparation CLI ne prouve donc pas que l'API utilisera les mêmes chemins/cache.

**Scénarios à couvrir avec des fichiers factices :** `.env.e2e` absent ; variable `DB_DATABASE` ou `DB_URL` héritée d'une autre exécution ; cache de configuration extérieur à l'e2e ; stockage non transmis à l'enfant HTTP. Le premier scénario suffit à lire le fichier interdit avant un éventuel refus de la commande. Dans les autres, une mauvaise configuration peut viser des données ou fichiers interdits si les gardes sont placées trop tard. Aucune connexion à ces bases ni lecture de leur contenu n'a été effectuée ici.

**Correction minimale :** faire refuser le lanceur avant tout bootstrap si le fichier e2e requis manque ; fournir une configuration de processus contrôlée à tous les processus CLI et HTTP, avec chemins de stockage et de cache propres à l'e2e. Vérifier la connexion effective, sa base résolue et les racines réelles des disques avant `migrate:fresh` et avant le vidage de fichiers. Le seeder reste une seconde garde : `FreshCommand` supprime les tables avant d'appeler le seeder. Ne pas effacer le cache partagé du développement pour contourner le problème.

Prévoir explicitement la transmission à l'enfant HTTP, par exemple avec un lancement `serve` sans rechargement et un environnement contrôlé, puis une vérification de sa configuration isolée avant le navigateur. Un compte MySQL dédié limité à `jobdating_e2e` constitue une protection supplémentaire préférable à l'utilisateur `jobdating`, qui a déjà accès aux deux autres bases. Les opérations de création de base/droits doivent rester séparées des identifiants de l'application e2e.

**Impact / fréquence / report :** gravité potentiellement destructive, même si le seeder nominal est fictif. Configuration héritée, cache et fichier manquant sont des erreurs de lancement plausibles. Non reportable : c'est la priorité absolue de T-34. Ajouter des tests négatifs d'isolation avant tout essai contre les ressources locales existantes.

### 2. Majeur — Le contrat de lancement local/CI et le cycle de vie des serveurs ne sont pas encore complets

**Plan :** § 2, lignes 22–24 ; § 5, lignes 51 et 56 ; contrôles § 6.

**Problème :** la commande unique est annoncée avec une API dans le service Compose `php`, tandis que le nouveau job CI prévoit PHP sur le runner et MySQL de service. Le service Compose actuel impose `DB_HOST=mysql`, `DB_PORT=3306` et monte `/app` ; le MySQL de service CI actuel est joignable depuis le runner et n'est pas ce service Compose. Le chemin `/app/storage/e2e` n'est pas non plus un chemin de travail portable du runner. Le plan ne choisit pas encore entre ces deux topologies ni les paramètres du lanceur pour chacune.

**Scénario :** reprendre le lancement local depuis le job décrit, sans définir sa variante CI : connexion au mauvais réseau MySQL, absence d'utilisateur applicatif ou stockage au mauvais emplacement. Inversement, une API liée uniquement à `127.0.0.1` dans le conteneur ne sera pas accessible par son port publié depuis Windows. Ce sont des incompatibilités à résoudre dans le contrat de lancement, pas des pannes e2e déjà exécutées.

**Correction minimale :** préciser les deux modes supportés, ou employer la même topologie isolée partout. Définir hôte/port MySQL, utilisateur, emplacement des fichiers, commande API, publication de port et contrôle de disponibilité. En Docker, l'API doit écouter sur une interface accessible par la publication de port. Fixer les variables Vite, dont la cible du proxy, dans le processus qui démarre Vite : les serveurs `webServer` démarrent avant `globalSetup`, donc une variable fournie seulement dans ce dernier arriverait trop tard. [Ordre de lancement Playwright](https://playwright.dev/docs/api/class-testconfig).

Préciser aussi : ports stricts, refus d'un serveur déjà présent, absence de réutilisation d'une application non vérifiée, attente de disponibilité de l'API, arrêt des processus/conteneurs créés lors d'un succès, d'un échec de préparation et d'une interruption. Le nettoyage doit préserver MySQL et les volumes existants du développement. `globalSetup` peut fournir une fonction de nettoyage, mais il faut aussi nettoyer si sa propre préparation échoue avant son retour. [Serveurs Playwright](https://playwright.dev/docs/test-webserver), [préparation et nettoyage](https://playwright.dev/docs/test-global-setup-teardown).

Enfin, prévoir l'amorçage de la première exécution CI : un nouveau workflow uniquement présent sur la branche de fonctionnalité ne peut pas être supposé disponible via `workflow_dispatch`. GitHub demande que le workflow soit présent sur la branche par défaut. Documenter une première validation compatible avec ce préalable, sans modifier silencieusement les déclencheurs validés. [Exécution manuelle GitHub Actions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).

**Impact / fréquence / report :** commande locale ou validation CI non reproductible, processus résiduels et risque de viser un serveur incorrect. Conditions normales de développement ; à préciser dans T-34 avant réalisation.

### 3. Mineur — Dater l'événement du jour au seeding ne couvre pas une exécution qui traverse minuit

**Plan :** § 3, ligne 30 ; § 7, ligne 68.

**Problème :** `Event::today()` capture la date au moment de la préparation. Cela ne garantit pas que toute la spécification se déroule encore le jour J. `PassageService::isOpen` recalcule la date à chaque écriture ; le refus après minuit serait alors correct côté application.

**Scénario :** préparation à 23:59, navigation et saisie après 00:00 en heure du Maroc : le test attend Terminer ou Modifier alors que le serveur ferme légitimement les écritures. Une relance du seul test ne remet pas nécessairement les données en place.

**Correction minimale :** choisir une politique explicite sans modifier l'horloge : attendre une fenêtre suffisante avant préparation, ou détecter le franchissement de date et reprendre l'exécution complète après une nouvelle préparation isolée. Distinguer ce cas d'un défaut fonctionnel ; borner les reprises et conserver le diagnostic. Tester cette décision de préparation avec une horloge simulée dans un test de garde, sans figer celle du scénario réel.

**Impact / fréquence / report :** peu fréquent mais prévisible pour une exécution nocturne ; faux échec avant livraison. Peut être documenté comme limite temporaire si le responsable technique l'accepte, mais le plan ne doit pas promettre le jour J « par construction » sans réserve.

### 4. Mineur — La présence d'un lien CV ne prouve pas que le PDF isolé est réellement servi

**Plan :** scénario § 4, étape 2, ligne 39.

**Problème :** l'alternative « aperçu ou lien de téléchargement » permet de réussir sur la seule présence d'un lien. Une fiche dont les métadonnées CV existent mais dont le fichier est absent, mal chiffré ou écrit sur un autre disque peut satisfaire cette assertion sans vérifier la chaîne réelle.

**Scénario :** seeder créant l'enregistrement CV mais pas un fichier exploitable au chemin utilisé par l'API. Le lien est présent ; sa consultation retourne une erreur. Un test limité au lien resterait vert, alors que le CDC 6.5 exige une fiche avec son CV validé.

**Correction minimale :** consulter effectivement le PDF factice et attendre un résultat observable réussi : rendu d'au moins une page ou téléchargement obtenu avec contenu PDF attendu. L'assertion doit échouer si le fichier factice est manquant ; ne pas recourir à un vrai CV ni intercepter la réponse pour la remplacer. La mention « validé » doit correspondre aux métadonnées et au stockage utilisés par le service CV réel.

**Impact / fréquence / report :** risque de test faussement rassurant sur une partie centrale du parcours. Complément limité à intégrer à T-34, utile aux évolutions CV suivantes.

## Points vérifiés sans remarque

- Le vrai navigateur mobile, l'API réelle, la session Sanctum et une base e2e distincte correspondent au minimum demandé par CDC 11.1. Le choix Playwright/Chromium est validé ; aucune installation n'est nécessaire pour cette revue.
- Le parcours couvre connexion, recherche, premier passage évalué, modification, reprise d'un passage incomplet, annulation, tableau de bord et vue groupée. Le report de l'export à T-61 est explicite et cohérent avec l'état livré.
- Les totaux finaux de la spécification sont **2 passages non annulés, 2 apprenants distincts, 0 À évaluer**. CURRENT_TASK mentionne encore « 3 passages » dans son résumé de parcours : harmoniser ce texte avec l'annulation prévue et le plan. La vérification API est pertinente, à effectuer **avant la déconnexion** avec les cookies et le contexte Sanctum appropriés.
- À l'étape Interruption, attendre la confirmation de la suite avant de quitter, ou traiter explicitement la confirmation de départ si l'écriture est encore en cours. Ne pas contourner le bloqueur : sa présence est une protection T-31/T-32 attendue. Attendre l'état de sauvegarde après la dernière saisie, sans pause fixe.
- Les données minimales doivent être créées par le seeder dédié ; `DemoAccountsSeeder` est réservé à `APP_ENV=local` et ne fournit pas directement les fixtures e2e. La génération d'un PDF factice évite toute dépendance aux fichiers locaux réels. Vérifier deux préparations successives et les échecs partiels.
- Avec le navigateur sur `http://localhost:5174` et les requêtes relatives via Vite, les domaines Sanctum proposés sont cohérents. Fixer explicitement les paramètres de cookies adaptés à HTTP local, `SESSION_DOMAIN` et la connexion de session ; employer la même convention d'hôte partout. Une requête finale par un client API séparé doit aussi transmettre le contexte d'origine/référent requis par l'authentification SPA, pas seulement supposer que le partage de cookies suffit.
- Un seul scénario ordonné limite les collisions ; prévoir aussi une exclusion mutuelle des exécutions locales partageant la base/les ports, et ne pas lancer les remises à zéro en parallèle. La séparation de `jobdating_e2e` et `jobdating_test` doit rester effective dans tous les processus.
- Traces et captures ne sont acceptables qu'après validation de l'isolation. Fixer durée de conservation et périmètre des artefacts ; ne pas joindre `.env`, configuration contenant des secrets externes, stockage de développement ou vrais documents.
- Exclure `e2e/` de Vitest est prévu. Les suites existantes doivent conserver leur base et stockage de test actuels, sans modification globale d'environnement induite par le lanceur e2e.

## Questions au responsable technique

1. Confirmer la topologie CI retenue : même ensemble Docker isolé que le local, ou API native sur le runner avec paramètres distincts fournis par le lanceur ?
2. Retenir la politique de franchissement de minuit et le mode d'amorçage du nouveau workflow avant sa présence sur la branche par défaut.

Ces précisions appliquent les décisions validées ; elles ne demandent pas de revalider Playwright, l'export différé ou le principe du job séparé.

## Contrôles et limites

Lecture des fichiers indiqués, du framework Laravel installé et des documentations officielles citées. `git diff --check` : réussi, avertissement LF/CRLF sur CURRENT_TASK. Branche et base vérifiées.

Aucun test backend, frontend ou e2e exécuté, aucun serveur lancé, aucune dépendance installée. Les comportements de bootstrap décrits sont établis par lecture du code local, pas par une expérimentation sur les données du poste. Le plan n'est pas approuvé : aucun résultat de test d'isolation ou de scénario réel encore inexistant n'est allégué.

Aucun vrai CV, fichier de Téléchargements, classeur ou `backend/.env` ouvert ; aucune connexion, requête ou migration sur `jobdating` ou `jobdating_test`. Aucun fichier source ou test modifié, aucun commit ni push. Seul livrable : ce rapport.

## Verdict

**Plan à revoir.** L'objectif et le parcours sont cohérents, mais les garanties d'isolation et le contrat de lancement doivent être complétés avant toute remise à zéro ou exécution réelle. Préciser également le franchissement de minuit et une vérification effective du CV factice.
