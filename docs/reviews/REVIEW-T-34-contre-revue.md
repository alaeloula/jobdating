# Contre-revue du code T-34 — Test de bout en bout du parcours entreprise sur mobile

Date : **07/12/2026**. Branche : **`feature/T-34-e2e-mobile`**. Base `develop` vérifiée : **`d54d709f5fd304709b67a69bed0c10c7a327c7ef`**. Implémentation non commitée.

Contre-revue selon le prompt, AGENTS.md et CLAUDE.md, comparée à `REVIEW-T-34-e2e.md`, au plan v1.2 et aux corrections décrites dans PROGRESS. Les décisions validées et le périmètre CDC 6.5 / 11.1 sont conservés. Aucun fichier source ou test modifié par cette contre-revue.

Une suite backend complète, lancée avant cette contre-revue, occupait déjà la base de test. Aucun second lancement de suite backend ni de parcours e2e n'a été fait pendant son exécution. Sa fin avec le code 0 a été observée avant les contrôles ciblés ci-dessous.

## Suivi des quatre constats

| Constat précédent | État | Vérification |
| --- | --- | --- |
| 1. Majeur — récupération concurrente du verrou périmé | **Corrigé** | Plus de fichier à reprendre. `run.mjs:51` réserve exclusivement `127.0.0.1:8199`. Deux vrais processus concurrents : un seul obtient le port, sous Windows et Linux. Après arrêt forcé du propriétaire, un nouveau processus acquiert le verrou. Un programme tiers occupant le port reste intact et le lanceur refuse. |
| 2. Mineur — connexion secondaire interdite acceptée | **Corrigé** | `IsolationCheck.php:90` parcourt toutes les connexions configurées, vérifie leur base et refuse leur URL sans les ouvrir. Les cas de base secondaire interdite et d'URL secondaire passent, avec assertion d'absence d'appel à la sonde SQL. |
| 3. Mineur — suppression de volumes échouée ignorée et CV résiduel accepté | **Corrigé** | `run.mjs:102` vérifie la suppression ; conteneurs filtrés par volume **et** projet e2e. Sonde de `main` avec échec simulé : arrêt avant `migrate:fresh`. Volumes absents ou correctement supprimés : poursuite. `IsolationCheck.php:107` refuse les fichiers du stockage privé ; le test négatif passe sans appel de sonde SQL. |
| 4. Mineur — attente HTTP dépassant son échéance | **Corrigé** | Signal d'annulation sur chaque requête et attente entre tentatives limitée au temps restant. Fonction réelle contre un serveur TCP muet : refus après **106 ms** pour une limite demandée de 100 ms, au lieu de la promesse encore ouverte observée précédemment. |

## Constat supplémentaire vérifié puis corrigé

### 1. Mineur — Le contrôle de présence vérifie Chromium graphique, alors que le scénario utilise Headless Shell

**État final : corrigé pendant la contre-revue. Aucun nouveau défaut restant.**

**Fichier :** ancienne vérification dans `frontend/e2e/run.mjs:117` ; correction actuelle à `:119`–`:127`. Référence : `frontend/playwright.config.ts`, lancement Chromium par défaut sans canal graphique explicite.

**Défaut confirmé.** `chromium.executablePath()` désigne `chromium-1255/chrome-win64/chrome.exe` sur ce poste. Le lancement headless par défaut utilisé par le scénario demande l'exécutable distinct `chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe`. Le premier peut être installé alors que le second manque ; la nouvelle vérification accepte alors une préparation qui échouera encore seulement au lancement Playwright.

**Scénario / preuve locale :** cache temporaire `PLAYWRIGHT_BROWSERS_PATH` donnant accès au vrai répertoire Chromium graphique installé, mais ne contenant pas Headless Shell. La fonction réelle `checkBrowser`, extraite du lanceur, accepte ce cache. Un appel réel `chromium.launch()` échoue immédiatement sur l'exécutable Headless Shell absent. Le cache habituel n'a pas été modifié par cette sonde ; le lien temporaire a été retiré.

**Impact :** le diagnostic anticipé reste incomplet en cas de cache partiel : installation des dépendances, remise à zéro de la base fictive et démarrage des serveurs peuvent encore précéder cet échec. Aucune sortie de l'isolation ni donnée réelle menacée par ce défaut. L'installation complète documentée et celle de la CI fournissent les deux binaires.

**Correction relue et rejouée :** `checkBrowser` lance désormais `chromium.launch()` puis ferme le navigateur, avant la préparation Docker. Aucun chemin ou numéro de révision codé en dur. Avec le code corrigé, les deux caches temporaires « vide » et « Chromium graphique seulement » produisent le refus attendu, code 1 et message d'installation ; le cache complet réel est accepté, code 0. Les ressources temporaires sont retirées et le cache réel reste intact.

**Rareté / report :** peu fréquent, cache partiel seulement ; sans impact sur les tâches métier suivantes avec l'installation complète. Désormais traité, aucun report nécessaire.

## Points vérifiés sans remarque

- **Exclusivité du verrou :** fonction réelle testée avec deux processus Node sur Windows, puis dans un conteneur Linux `node:24-alpine` sans montage du dépôt et sans réseau. Un gagnant/un refus, réacquisition après arrêt forcé, refus face à un programme tiers sans arrêter ce programme. Aucun passage simultané de migrations provoqué.
- **Volumes :** les deux noms supprimés restent `jobdating-e2e_e2e-storage` et `jobdating-e2e_e2e-cache`. La recherche des conteneurs applique conjointement le filtre du volume et `label=com.docker.compose.project=jobdating-e2e`. Aucun retrait global du projet de développement ni suppression de `backend-vendor`. Les commandes supplémentaires d'échec ont été simulées, sans supprimer de ressources de développement.
- **Sensibilité des nouveaux tests PHP :** deux mutations évaluées uniquement en mémoire, dans des processus PHP distincts, sans initialisation Laravel ni SQL. Retirer la boucle des connexions fait échouer les **deux cas secondaires** ; retirer le refus des fichiers privés fait échouer le **cas CV résiduel**. Dans chaque mutation, PHPUnit renvoie le code 1 attendu. Les trois cas réussissent avec le vrai code dans la suite ciblée Docker ; aucun fichier source ou test n'a été réécrit pour ces mutations.
- **Configuration réelle acceptée :** les deux appels `e2e:check` du parcours ont réussi dans le conteneur avant la remise à zéro. Le contrôle des connexions inutilisées ne tente pas de les ouvrir. Migrations, seeding et parcours ont ensuite abouti sur la base dédiée.
- **Absence de régression applicative dans le diff :** les corrections portent sur l'outillage e2e et ses gardes ; aucune Policy, règle de périmètre, grille d'évaluation, logique de passages ou de statistiques modifiée. Les montages et l'environnement explicite de `docker-compose.e2e.yml` conservent l'isolation examinée lors de la première revue.
- **Scénario conservé :** vrai PDF fictif reçu et rendu, sauvegardes attendues avant départ/finalisation, modification, reprise, annulation, vue groupée, compteurs serveur avant déconnexion ; mobile 375 × 812. Export toujours différé à T-61 conformément au plan.
- **CI :** installation complète Chromium prévue ; artefacts limités aux sorties Playwright, conservation sept jours. Le déclencheur PR provisoire reste à retirer après le premier job CI réussi et avant fusion, conformément à la décision 9. Aucun lancement ou résultat GitHub Actions revendiqué ici.
- **Nettoyage observé après succès :** aucun conteneur du projet e2e restant et aucun port 8199/8100/5174 en écoute. Identifiant et date de démarrage du MySQL de développement identiques avant/après ; il n'a pas été recréé. Les empreintes des fichiers de garde et de tests sont restées identiques ; seule la correction du contrôle du navigateur a été relue pendant la contre-revue.

## Contrôles locaux et résultats

| Contrôle | Résultat de cette contre-revue |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Unit/E2eIsolationCheckTest.php` | **19 réussis, 39 assertions**, 0,25 s ; cas avec fausse sonde et fichiers temporaires, sans base interrogée par ces cas. |
| Suite backend complète préexistante | Fin avec **code 0 observée par `docker wait`**. PROGRESS communique **867 réussis, 4626 assertions** ; cette suite n'a pas été lancée ni dupliquée par la contre-revue. |
| Mutations de sensibilité PHP en mémoire | **2 échecs attendus** sans le contrôle des connexions secondaires ; **1 échec attendu** sans le contrôle du stockage privé. Aucun fichier modifié, aucune connexion SQL. |
| PHPStan — `docker compose run --rm -T php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | **Réussi**, aucune erreur. |
| `npm run lint` | **Réussi**, également rejoué après la correction du contrôle du navigateur. |
| Premier `npx vitest run` | **356 réussis, 1 échec**, 24 fichiers, 37,80 s. Échec décrit ci-dessous. |
| Rejeu ciblé — `npx vitest run src/companies/evaluation.test.tsx -t 'mode « Modifier »'` | **2 réussis, 55 ignorés**, 4,73 s. |
| Second `npx vitest run` | **357 réussis, 24 fichiers**, 36,01 s. |
| `npm run build` | **Réussi** ; avertissement de taille des chunks supérieur à 500 kB. |
| `npx playwright install chromium` | **Réussi** ; Chromium et Headless Shell révision 1255 installés dans le cache local. |
| `npm run e2e` — une exécution, seule, après les contrôles backend | **Réussi, code 0** : 1 scénario, **17,0 s** pour le parcours, **18,4 s** annoncées par Playwright ; préparation comprise en amont. |
| Sondes Node | Verrou Windows/Linux, libération après arrêt forcé, programme tiers, suppression de volumes en succès/absence/échec, délai HTTP muet et cache navigateur partiel. Résultats détaillés ci-dessus. |
| `git diff --check` | **Réussi**, avertissements LF/CRLF seulement. |

Le premier échec Vitest concerne `evaluation.test.tsx:899`, test « mode Modifier : bandeau, valeurs pré-remplies, sauvegarde, puis retour avec message et sans Terminer » : bouton Retenu introuvable après réouverture. Il ne se reproduit ni dans le rejeu ciblé ni dans la seconde suite complète. Ce fichier et le code applicatif correspondant ne sont pas modifiés par T-34 ; la cause de cet échec ponctuel n'est pas établie. Le premier résultat n'est pas assimilé à une suite entièrement réussie.

Les neuf étapes du scénario réel ont abouti avec la version corrigée du lanceur, dont le PDF fictif, les sauvegardes, la reprise, l'annulation, la vérification serveur des compteurs et la déconnexion. Cette exécution utilisait un volume vendor déjà rempli. Les résultats antérieurs de PROGRESS, notamment le parcours sur volume vendor vide, restent des résultats communiqués par l'implémenteur, distincts des contrôles exécutés ici. La suite backend complète préexistante n'a pas été lancée par cette contre-revue ; sa fin réussie a été observée et son décompte est communiqué dans PROGRESS. Le workflow GitHub Actions et le nettoyage complet du lanceur sous interruption/Linux n'ont pas été exécutés ici ; la sonde Linux portait sur le verrou.

Aucun vrai CV, fichier de Téléchargements ou classeur ouvert ; aucun contenu de `backend/.env` consulté manuellement. Aucun commit ni push. Les sondes de panne et de configuration utilisent des données fictives ; les ressources temporaires des sondes ont été retirées. Seul livrable ajouté : ce rapport.

## Verdict

**À fusionner.** Les quatre constats sont corrigés, leurs sondes rejouées et les nouveaux tests PHP sont sensibles au retrait des protections. Le mineur supplémentaire sur le navigateur a également été corrigé et revérifié. Tests ciblés, analyse statique, suite frontend finale, build et parcours e2e réel réussis ; l'échec Vitest initial non reproduit reste signalé ci-dessus. Avant fusion, conserver l'étape prévue : premier job CI réussi sur la PR, puis retrait du déclencheur PR provisoire.
