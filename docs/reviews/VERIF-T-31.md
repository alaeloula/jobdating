# Vérification du code T-31 — après la contre-revue

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Modifications non commitées.

Vérification courte selon le prompt, `AGENTS.md`, `CLAUDE.md`, la contre-revue, les dernières corrections de PROGRESS et E-07. Seul ce rapport est créé ; aucun fichier de code modifié.

## Suivi des deux constats

| Constat de la contre-revue | État | Preuve |
| --- | --- | --- |
| 1 — Ancienne relecture écrasant un choix déjà confirmé | **Partiellement corrigé** | `frontend/src/companies/useEvaluationAutosave.ts:159` et `:168` capturent les versions avant les relectures après 422/fermeture. `reconcile`, `:265`, conserve les rubriques modifiées depuis cet instant, y compris dans la copie serveur. Les deux tests « relecture arrivée en retard » (niveau et ensemble), `evaluation.test.tsx:288`, réussissent et attendent un champ témoin attestant le traitement du GET. Mais les autres relectures n'ont pas d'instantané : constat résiduel 1 ci-dessous. |
| 2 — Confirmation hors de la pile modale commune | **Corrigé** | `frontend/src/pages/CompanyInterviewPage.tsx:477` utilise `pushLayer` et `onLayerEscape`, puis retire l'écouteur et la couche au nettoyage (`:482`). Le test `evaluation.test.tsx:404` confirme que le premier Échap ne ferme que la confirmation et le suivant ferme la couche inférieure fictive. Le test de focus/inert/restauration reste vert. |

## Constat résiduel

### 1. Majeur — Les relectures déclenchées par le CV restent sans protection de version

**Fichiers :** `frontend/src/pages/CompanyInterviewPage.tsx:363` et `:237` ; `frontend/src/companies/useEvaluationAutosave.ts:265`.

**Défaut confirmé par deux sondes de l'écran réel avec données simulées.** L'instantané est créé seulement dans les branches 422 et fermeture. Pourtant `CvCard.onOutdated` invalide aussi la requête du passage, sans créer d'instantané, puis les nouvelles données passent dans le même `reconcile`. Si `rereadFrom.current` vaut `null`, `newer` vaut faux pour toutes les rubriques : une ancienne réponse peut de nouveau remplacer un choix confirmé, devenu libre de toute requête en vol.

**Scénario reproductible :**

1. Déclencher l'invalidation `['passage', 7]` utilisée par `CvCard.onOutdated` et retarder son GET. Aucun refus 422 n'est nécessaire. Sa réponse contient l'ancien niveau d'adéquation 2.
2. Choisir le niveau 3 ; confirmer son PATCH et constater le niveau 3 sélectionné avec « modifications sauvegardées ».
3. Libérer le GET contenant 2 et un commentaire témoin. Après apparition du commentaire, le niveau 3 n'est plus sélectionné : l'ancienne valeur 2 a remplacé le choix confirmé.

La seconde sonde commence par une 422 suivie d'une première relecture entièrement traitée, qui consomme son instantané. Une nouvelle invalidation du passage reproduit ensuite le même écrasement. Ce n'est donc pas seulement le cas particulier du premier montage sans instantané.

**Impact :** grille et récapitulatif différents de l'état sauvegardé alors que l'indicateur annonce un succès. Pour un ensemble d'étiquettes/opportunités, le changement suivant peut réécrire une base périmée. Les deux sondes exécutées portent sur le niveau ; l'extension aux ensembles découle de la boucle commune de réconciliation.

**Correction minimale :** associer les versions/générations à **chaque** relecture susceptible d'alimenter la grille, notamment l'invalidation CV, et à sa réponse précise. Préserver les valeurs locales et la copie serveur si une rubrique a changé depuis le lancement, même après confirmation. Un seul instantané global consommé par le prochain changement de props ne doit pas servir de correspondance implicite entre plusieurs relectures. Le montage initial peut être traité séparément. Ajouter les deux scénarios à la suite, puis vérifier aussi les relectures qui se remplacent ou échouent.

**Fréquence / report :** moins fréquent qu'un simple refus, car nécessite une relecture CV et une réponse retardée pendant une sauvegarde. Le chemin existe déjà et concerne les données d'évaluation et la logique réutilisée ensuite ; non reportable comme défaut rare sans impact.

## Points vérifiés sans autre remarque

- **Relecture après refus :** la capture précède le callback qui lance le GET ; la comparaison conserve bien les choix plus récents, même déjà confirmés. La copie serveur est désormais mise à jour par rubrique, sans remplacer les rubriques protégées. Les tests niveau/ensemble vérifient la valeur conservée, l'ancienne valeur non sélectionnée et le nombre de PATCH.
- **Montage et fermeture :** au montage initial, l'absence d'instantané est cohérente avec l'initialisation depuis les mêmes données. La fermeture capture aussi les versions avant son callback ; la file est arrêtée et l'écran se relit. La réserve porte sur les relectures ultérieures non instrumentées, pas sur ce premier montage.
- **Pile modale :** `onLayerEscape` contrôle à la fois la couche supérieure et `defaultPrevented`. L'ordre des écouteurs n'entraîne donc plus une double fermeture ; couche et écouteur sont retirés au démontage. Portail, focus contenu, fond inerte et restauration sont conservés. La couche inférieure du test est fictive, sans vrai CV ouvert.
- **Libellés fixes :** `backend/tests/Feature/Evaluations/EvaluationTest.php:498` vérifie maintenant tous les textes de `CRITERIA`, en plus des suites. Les valeurs correspondent au test frontend de référence. Aucun changement de libellé métier n'a été introduit par cette correction.

## E-07 et report à T-49

**Note exacte et report acceptable dans le périmètre annoncé.** Elle distingue maintenant une lacune de couverture d'un défaut fonctionnel établi, cite la limite d'observation reproduite lors de la contre-revue et conserve les protections existantes : unicité, contrôle passage/contenu et reprise après collision. Les dernières corrections frontend et le test de libellés n'aggravent pas ce cas. Je ne relance pas cette sonde de concurrence déjà documentée ; elle ne fait pas partie des contrôles demandés ici.

E-07 ne doit pas être interprétée comme la preuve d'une exécution concurrente réussie. Pour le futur test, « aucune évaluation créée » vise **le passage refusé** : la première sauvegarde acceptée peut normalement créer son évaluation. Vérifier aussi l'absence de marqueur et d'audit supplémentaires du côté perdant. Cette précision ne remet pas en cause le report accepté à T-49.

## Tests locaux exécutés

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **92 tests réussis**, 6 fichiers, 16,00 s, code 0. |
| `npm run build` | Réussi, TypeScript/Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `docker compose run --rm -T -e APP_ENV=testing -e DB_DATABASE=jobdating_test -e DB_URL= php php artisan test tests/Feature/Evaluations/EvaluationTest.php` | **26 tests réussis, 178 assertions**, 25,33 s, code 0. Une seule suite backend active, sur `jobdating_test` ; disque local simulé par `Tests\TestCase`. |
| `git diff --check` | Réussi ; avertissements LF/CRLF sur des fichiers déjà modifiés. |

**Sondes hors dépôt :** `%TEMP%\jd31-verif-frontend\verif.test.tsx`, avec configuration temporaire reprenant celle du projet. Copie du harnais existant, imports vers les vrais composants du dépôt, accès au QueryClient du harnais pour reproduire exactement l'invalidation CV ; aucun vrai fichier CV utilisé.

Exécution finale : `npx vitest run --config <configuration temporaire> -t 'verif '` : **2 tests en échec, 23 ignorés**, 4,94 s, code 1. Les deux assertions échouent sur la conservation du niveau 3 après confirmation puis traitement du GET ancien ; le commentaire témoin assure que la réponse a réellement atteint la grille. La première sonde seule avait déjà reproduit le même défaut. Aucun fichier de test du dépôt modifié.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Exclusions respectées. Pas de recette visuelle ou avec lecteur d'écran. Aucun commit ni push.

## Verdict

**À reprendre.** La coordination des fenêtres est corrigée et le cas de relecture après 422 est protégé. La garantie reste incomplète pour les relectures déclenchées par le CV, y compris après une première relecture réussie. Étendre la protection à tous les chemins qui alimentent `reconcile`, avec les tests de régression correspondants.
