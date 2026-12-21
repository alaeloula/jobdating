# Revue du code T-34 — Test de bout en bout du parcours entreprise sur mobile

Date : **07/12/2026**. Branche : **`feature/T-34-e2e-mobile`**. Base `develop` vérifiée : **`d54d709f5fd304709b67a69bed0c10c7a327c7ef`**. Implémentation non commitée.

Revue de `git diff develop` et des nouveaux fichiers indiqués dans le prompt, selon AGENTS.md, CLAUDE.md, le plan **v1.2** (décisions 1 à 10), CURRENT_TASK, PROGRESS et les deux revues du plan. Références métier : CDC **6.5** et **11.1**. Les exclusions et les décisions validées sont conservées.

## Constats

### 1. Majeur — Deux lanceurs peuvent acquérir le verrou lors de la reprise d'un verrou périmé

**Fichier :** `frontend/e2e/run.mjs:55` et `:64` ; conséquences possibles dans la remise à zéro `:175` et le nettoyage `:125` / `:129`.

**Défaut confirmé.** La création initiale avec `wx` est exclusive, mais la récupération ne l'est pas : le PID est lu, puis le fichier est supprimé sans protéger cette séquence contre un autre récupérateur.

**Scénario reproductible :** laisser un verrou dont le PID est mort ; démarrer A et B. B lit l'ancien PID, puis est suspendu avant `rmSync`. A supprime le verrou périmé et crée son verrou actif. B reprend, supprime le verrou de A, puis crée le sien. Les deux obtiennent `owned.lock = true`.

**Preuve locale :** fonction `takeLock` extraite du fichier sans modification de sa logique, exécutée dans **deux vrais processus Node**, sur un fichier temporaire hors dépôt. Une barrière impose cet entrelacement avant la suppression de B. Résultat : A (PID 17380) et B (PID 16856) annoncent tous deux posséder le verrou ; le fichier final contient 16856. Aucun lancement Docker ni accès SQL dans cette sonde ; processus et fichiers temporaires supprimés.

**Impact :** les deux lanceurs peuvent dépasser les contrôles de ports avant le démarrage de l'API, remettre à zéro la même base fictive et supprimer les ressources de l'autre. Le nettoyage de A peut aussi retirer le verrou de B. Cela invalide la garantie « jamais deux exécutions » et peut fausser les tests de livraison. Aucune concurrence réelle de migrations n'a été provoquée.

**Correction minimale :** sérialiser la récupération du verrou périmé, relire son propriétaire après acquisition de cette protection et conserver l'exclusion jusqu'à la nouvelle acquisition. Employer un identifiant de propriétaire vérifié lors de la libération. Ajouter un contrôle avec deux récupérateurs simultanés ; le second doit refuser tant que le premier est vivant.

**Rareté / report :** course rare, mais possible après un arrêt brutal ; impact direct sur les validations suivantes partageant les ressources e2e. À corriger dans T-34.

### 2. Mineur — La garde accepte une connexion secondaire configurée vers une base interdite

**Fichier :** `backend/app/Support/E2e/IsolationCheck.php:72` à `:92`. Couverture : `backend/tests/Unit/E2eIsolationCheckTest.php:97`.

**Défaut confirmé de la garde, sans fuite démontrée.** Le plan § 2.3 exige le contrôle de toute connexion configurée. Le code vérifie les noms des connexions par défaut/session/file/cache et les paramètres de `mysql`, mais ne parcourt pas `database.connections`.

**Scénario / preuve locale :** configuration nominale fictive et sonde SQL factice ; ajouter `database.connections.secondaire = ['driver' => 'mysql', 'database' => 'jobdating_test', 'url' => null]`. `problems()` renvoie **`[]`**, comme dans le cas nominal. Aucun accès à cette base n'a été réalisé.

**Impact :** une configuration supplémentaire interdite ne serait pas détectée avant la remise à zéro. Les montages et le compte dédié actuels restent des protections indépendantes ; le parcours actuel n'utilise pas cette connexion secondaire. Un accès effectif hors périmètre dépendrait donc d'autres changements ou défauts : il n'est pas établi par cette revue.

**Correction minimale :** contrôler les paramètres résolus de chaque connexion configurée, sans ouvrir les connexions inutilisées, ou retirer explicitement celles qui ne sont pas autorisées dans la configuration e2e. Ajouter un cas négatif vérifiant le refus **sans appel de la sonde** lorsqu'une seule connexion secondaire est fautive.

**Rareté / report :** nécessite une évolution de configuration ; peu probable dans le scénario présent et sans régression fonctionnelle démontrée pour la tâche suivante. Correction limitée, à intégrer de préférence maintenant pour respecter le contrat d'isolation ; tout report doit expliciter cette limite.

### 3. Mineur — Une suppression de volumes échouée laisse poursuivre la préparation avec des CV résiduels

**Fichiers :** `frontend/e2e/run.mjs:170` et `:171` ; `backend/app/Support/E2e/IsolationCheck.php:95` à la fin de `parameterProblems()`.

**Défaut confirmé.** Le résultat de `docker volume rm -f` est ignoré et sa sortie est masquée. Le lanceur recrée ensuite le marqueur, tandis que la garde ne vérifie jamais que le dossier CV est vide avant le seeding, contrairement au plan § 2.3.

**Scénario :** un conteneur arrêté conserve une référence à un volume e2e après une interruption. Le port est libre, mais Docker refuse la suppression d'un volume encore utilisé. Le lanceur poursuit avec l'ancien contenu. Le marqueur ne prouve pas que le volume a été vidé.

**Preuves locales sans Docker supplémentaire :** exécution de `main` avec commandes factices, suppression de volumes renvoyant le statut 1 : la commande contenant `migrate:fresh` est néanmoins atteinte. Dans une autre sonde, ajout d'un fichier **fictif** `storage/app/private/cvs/fictif.bin` sous un stockage temporaire marqué e2e : `problems()` renvoie **`[]`**. Aucun vrai dossier CV consulté.

**Impact :** remise à zéro SQL avec stockage ancien, fichiers fictifs orphelins et éventuels caches conservés ; les préparations successives ne repartent plus de l'état annoncé. Aucun accès aux CV réels démontré : les volumes concernés restent ceux de l'e2e.

**Correction minimale :** traiter explicitement le cas « volume absent » et échouer sur les autres erreurs de suppression ; retirer seulement les anciens conteneurs e2e identifiés qui empêchent cette opération. Vérifier le stockage CV vide dans le contrôle précédant le seeding, avec un test négatif dédié. Distinguer ce contrôle de celui éventuellement exécuté après le seeding.

**Rareté / report :** peu fréquent, surtout après une interruption ; compromet la reproductibilité des exécutions suivantes. À traiter avec le nettoyage de T-34 plutôt que comme simple détail documentaire.

### 4. Mineur — Le délai de disponibilité ne borne pas une requête HTTP qui reste ouverte

**Fichier :** `frontend/e2e/run.mjs:93` à `:104`, notamment `:97`.

**Défaut confirmé.** La limite de temps est vérifiée entre les appels `fetch`, mais aucune annulation n'est attachée à la requête. Un serveur qui accepte la connexion sans envoyer d'en-têtes peut faire dépasser les 120 secondes annoncées.

**Preuve locale :** fonction `waitFor` extraite, serveur TCP fictif local acceptant sans répondre, délai demandé de 100 ms. Après **526 ms**, la promesse n'est toujours pas terminée. La connexion a ensuite été fermée et le serveur temporaire arrêté. Aucune requête vers l'application dans cette sonde.

**Impact :** diagnostic et nettoyage retardés en cas de serveur bloqué ; la borne réelle dépend du client HTTP ou, en CI, de la limite globale de 30 minutes.

**Correction minimale :** annuler chaque requête au plus tard à l'échéance globale, par exemple avec un signal d'annulation calculé sur le temps restant, et borner également l'attente entre tentatives.

**Rareté / report :** cas de panne peu fréquent, sans impact sur le parcours nominal ou la tâche métier suivante. Report possible dans ERREURS_A_CORRIGER si accepté ; ne pas présenter alors l'attente comme strictement bornée à 120 secondes.

## Points vérifiés sans remarque

- **Correction de l'amorçage PHP :** volume `e2e-vendor` distinct de `backend-vendor`, installation depuis le lock avec `--no-scripts`, puis `package:discover` dans le conteneur isolé ; montage en lecture seule pour les étapes suivantes. Le constat majeur de la contre-revue du plan est traité. Le lancement local observé utilisait un volume déjà rempli : aucun essai d'installation sur volume vierge n'est revendiqué ici.
- **Isolation nominale :** code en lecture seule, `.env` masqué par un fichier vide, stockage et cache sur volumes propres, variables de connexion fixées dans Compose, compte MySQL limité à la base e2e. La garde rejette les mauvaises configurations testées avant les appels de diagnostic ; la sonde réelle ne demande que la base courante et les bases visibles. Pas de route ou d'autorisation applicative modifiée.
- **Processus HTTP :** `serve --no-reload`, publication sur `127.0.0.1:8100`, proxy Vite configuré dans son propre environnement. Le lanceur crée un `.env` vide seulement s'il est absent. Il ne lance pas de `down` global et ne supprime pas les volumes de développement.
- **Seeder :** comptes et adresses fictifs, événement courant daté par `Event::today()`, trois apprenants, CV synthétique construit et transmis au véritable `CvService` hors transaction englobante. Seconde garde sur l'environnement et le nom de base avant les insertions.
- **Scénario lu :** Chromium mobile tactile à 375 × 812, rôles et noms accessibles, pas de pause fixe dans la spécification ; réponse PDF, signature et rendu du CV ; attentes de sauvegarde ; modification, reprise, annulation et compteurs 2/2/0. Vérification serveur via `fetch` du navigateur avant déconnexion, avec session et référent de même origine. Export différé à T-61 conformément à la décision validée.
- **Minuit :** refus de démarrer dans la fenêtre validée ; diagnostic `passage_closed` conditionné au changement de date au Maroc. Pas de modification de l'horloge du serveur dans le scénario.
- **CI :** job séparé, installation explicite de Chromium, un seul worker, aucun retry implicite, artefacts limités aux sorties Playwright fictives, conservation sept jours. Le déclencheur PR provisoire est encore présent comme prévu pour le premier essai : **exécuter ce job, puis retirer ce déclencheur avant fusion**. Aucun résultat GitHub Actions vérifié dans cette revue.
- **Nettoyage réellement observé :** après l'échec de lancement du navigateur, aucun conteneur e2e restant, verrou absent, aucun port 8100/5174 en écoute ; MySQL et Mailpit de développement restent actifs. Cela valide ce chemin d'échec sous Windows, pas tous les chemins Ctrl+C/Linux.

## Contrôles locaux et résultats

| Commande / contrôle | Résultat de cette revue |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Unit/E2eIsolationCheckTest.php` | **16 réussis, 33 assertions**, 0,18 s ; tests avec fausse sonde, sans base interrogée par leurs cas. |
| `docker compose run --rm -T php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | **Réussi**, aucune erreur. |
| `npm run lint` | **Réussi**. |
| `npx vitest run` | **357 tests réussis, 24 fichiers**, 30,15 s. |
| `npm run build` | **Réussi** ; avertissement de taille des chunks supérieur à 500 kB. |
| `npm run e2e` — une seule exécution, sans autre exécution e2e ni suite backend | **Échec, code 1**, avant toute étape du scénario : exécutable Chromium headless shell absent dans le cache Playwright local. |
| Sondes de revue | Course du verrou reproduite avec deux processus ; connexion secondaire interdite et CV résiduel acceptés ; poursuite après erreur de suppression simulée ; délai HTTP dépassé. |
| `git diff --check` | **Réussi**, avertissements LF/CRLF seulement. |

Pour l'e2e, l'installation Composer, les deux contrôles d'isolation, les migrations et le seeding de **`jobdating_e2e`**, le démarrage API et Vite ont abouti. Playwright attendait `chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe`, absent sur ce poste. **Aucune interaction métier du navigateur n'a donc été exécutée ici.** Une trace de cet échec de lancement a été produite ; elle ne prouve pas le parcours. Ce prérequis local manquant n'est pas classé comme un défaut du code : README et CI prévoient l'installation du navigateur.

Les deux parcours réussis et les 804 tests backend rapides mentionnés dans PROGRESS sont des résultats communiqués par l'implémenteur, pas réexécutés par cette revue. Suite backend complète, démarrage avec volume vendor vierge, interruptions Ctrl+C et exécution Linux/CI : non vérifiés ici. Aucune installation du navigateur ni seconde exécution e2e effectuée.

Aucun fichier source ou test modifié, aucun commit ni push. Aucun contenu de fichier interdit consulté manuellement, aucun vrai CV ouvert. Aucune requête directe vers `jobdating` ou `jobdating_test` ; les préparations e2e ont utilisé la base dédiée. Les sondes supplémentaires emploient des données fictives et leurs fichiers temporaires ont été retirés. Seul livrable ajouté : ce rapport.

## Verdict

**À reprendre.** Corriger en priorité la reprise concurrente du verrou, compléter les contrôles de préparation relevés et obtenir une exécution du parcours avec Chromium disponible. Les contrôles unitaires et statiques passent, mais cette revue ne fournit pas de parcours navigateur réussi. Avant fusion : suite backend complète seule, preuve du démarrage sans volume vendor préexistant, validation du job CI puis retrait du déclencheur PR provisoire.
