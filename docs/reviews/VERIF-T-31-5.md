# Vérification du code T-31 — cinquième vérification

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Modifications non commitées.

Vérification selon le prompt, `AGENTS.md`, `CLAUDE.md`, le rapport précédent et les corrections de PROGRESS. Les trois constats précédents sont suivis ci-dessous, puis l'inventaire est repris ligne par ligne. Aucun fichier de code modifié ; seul ce rapport est créé.

## Suivi des trois constats

| Constat précédent | État | Preuve |
| --- | --- | --- |
| Dépendance déjà vide réinstallée quand le parent change après le départ d'un GET/PATCH | **Corrigé pour les quatre variantes signalées** | `useEvaluationAutosave.ts:213`/`:215` mémorisent l'effacement demandé même si la dépendance était déjà vide. Les réponses PATCH (`:136`) et GET (`:303`) passent par `cascade`. Les **quatre sondes** opportunités/recruteur × GET/PATCH passent. La nouvelle application de `cascade` expose cependant le croisement inverse décrit au constat 1 ci-dessous. |
| Ajout retardé écrasant un choix plus récent après fermeture du formulaire | **Corrigé** | `EvaluationGrid.tsx:379` suit l'intention ; `created`, `:388`, contrôle le formulaire encore ouvert, l'intention inchangée, la demande active et la grille modifiable. `RecruiterForm` transmet l'état de montage et le jeton de départ pour création comme pour doublon. La sonde précédente passe ; quatre variantes complémentaires réussissent : choix plus récent formulaire ouvert avec 201 ou doublon 422, interrupteur coupé, puis Terminer réussi. |
| Recruteur créé invisible après échec du GET des options | **Corrigé** | `EvaluationGrid.tsx:366` conserve les contacts connus, `created` mémorise le contact complet avant la sélection ; la liste réunit options et contacts locaux. `savedRecruiter`, fourni par la page, conserve aussi le contact enregistré. La sonde 503 des options passe : le nouveau recruteur reste visible et coché. |

## Nouveau constat reproduit

### 1. Majeur — Un parent issu d'une ancienne relecture efface encore un choix enfant plus récent et confirmé

**Fichier :** `frontend/src/companies/useEvaluationAutosave.ts:293` à `:304`, en interaction avec la réponse PATCH traitée `:127` à `:136`.

**Chemin déjà recensé :** GET demandé après refus, réponse PATCH et fusion des groupes parent/dépendance. Ce n'est pas une nouvelle entrée asynchrone hors de l'inventaire précédent.

**Défaut confirmé par deux sondes de l'écran réel avec transport simulé.** Le contrôle des versions protège correctement le champ enfant choisi après le départ du GET. En revanche, son parent, non modifié localement, reçoit la valeur de ce GET ancien. `cascade(next)` efface alors l'enfant qui venait précisément d'être protégé. La réponse PATCH avait pourtant confirmé ensemble le parent compatible et ce choix.

**Scénario opportunités :**

1. L'écran est sur Retenu, sans opportunité. Une 422 sur une autre rubrique lance un GET retardé.
2. Ce GET a capturé Non retenu dans une autre session. Cette autre session remet ensuite la suite à Retenu avant la sauvegarde suivante.
3. Dans l'écran audité, choisir Stage. Le PATCH est accepté et renvoie explicitement Retenu + Stage ; l'indicateur annonce les modifications sauvegardées et Stage est sélectionné.
4. Libérer l'ancien GET Non retenu. Le parent n'a pas de version locale plus récente, donc il est appliqué. La version plus récente de `opportunity_ids` empêche sa copie depuis le GET, mais `cascade` le vide immédiatement après : Stage disparaît.

**Variante recruteur :** demande initialement active ; le GET ancien contient une demande coupée, réactivée par l'autre session avant le PATCH du choix de recruteur. Le PATCH accepté renvoie demande active + recruteur 31. Après réception du GET, le parent faux est appliqué et le recruteur confirmé est effacé localement. La sonde vérifie sa sélection avant le GET, attend un commentaire témoin prouvant le traitement du GET, puis échoue sur la conservation de ce choix.

Les fixtures simulent ainsi deux instantanés serveur possibles dans un usage à plusieurs sessions. Aucun test de concurrence MySQL n'est allégué ici.

**Impact confirmé :** choix accepté supprimé de la grille par une réponse ancienne, alors que l'indicateur reste à l'état sauvegardé ; état affiché différent de la réponse de sauvegarde plus récente. Aucune suppression effective en base n'est démontrée par ces sondes.

**Correction minimale commune :** réconcilier le groupe parent/enfant avec une causalité cohérente. Une relecture commencée avant un choix enfant confirmé ne doit pas appliquer isolément un ancien parent qui annule ce choix. Protéger le groupe, écarter/relancer cette relecture après les écritures plus récentes, ou associer les réponses à une génération permettant cette distinction. Prévoir une nouvelle relecture pour reprendre ensuite un changement serveur légitime. Maintenir les invariants de `cascade` : retirer ce contrôle recréerait les incohérences précédentes.

Ajouter les deux scénarios ci-dessus aux tests. Les tests actuels couvrent le parent modifié localement après le départ de la requête ; il faut aussi couvrir l'enfant modifié et confirmé avant le retour d'un ancien parent serveur.

**Fréquence / report :** nécessite une réponse retardée et un changement transitoire du parent dans une autre session. Moins fréquent qu'une saisie simple, mais affecte un choix confirmé et la fusion commune réutilisée ensuite ; non reportable comme défaut rare sans impact.

## Reprise de l'inventaire

« Vérifié » distingue ici la lecture du chemin et les scénarios locaux exécutés ; il ne signifie pas que tous les ordonnancements possibles ont été testés.

| Chemin de l'inventaire précédent | Vérification présente |
| --- | --- |
| Chargement initial / changement de passage | Initialisation unique et composant identifié par passage conservés. Pas de nouveau partage de valeurs entre passages identifié. |
| Saisie immédiate / commentaire différé | Versions, file et commentaire différé conservés. L'effacement demandé avance maintenant la version de la dépendance même déjà vide ; les champs occupés restent protégés au départ d'une relecture. |
| PATCH 200 / `replayed` | Fusion par versions et champs en attente, puis `cascade`, et alimentation des libellés via `onSaved`. Les variantes précédentes passent ; interaction avec un GET ancien encore incorrecte selon le constat 1. |
| Nouvelle tentative réseau / 5xx / `event_busy` | Même UUID et corps figés ; les choix suivants attendent. Le retour utilise le chemin PATCH commun ; tests réseau livrés réussis. |
| Refus 422 | Rétablissement ciblé sans écraser une nouvelle saisie et renvoi des rubriques valides conservés. Les sondes antérieures et les tests livrés restent verts. |
| GET demandé après refus/fermeture | Instantané propre au rappel et garde des champs occupés. Les relectures croisées et le retour légitime d'une rubrique redevenue libre passent ; ancien parent contre enfant confirmé : constat 1. |
| GET passif / invalidation CV | Pas de réconciliation des valeurs du hook. Les deux sondes CV retardées passent ; le carnet conserve les références absentes de cette projection. |
| Options | Pas de sélection automatique à leur arrivée ; la présélection du recruteur reste liée au clic utilisateur. La fusion avec les contacts connus protège maintenant le recruteur créé en cas de 503 ; sonde réussie. |
| `SavedLabels` | Alimentation depuis passage, options et sauvegardes ; union par identifiant sans suppression. Les sondes de libellé initial, nouveau choix, renommage/état actif et non-mutation passent. Les textes suivent les sources reçues, sans garantie de versionnement des référentiels. |
| POST recruteur / doublon | Contacts complets mémorisés ; sélection conditionnée par jeton, montage, demande et état modifiable. Sondes de fermeture du formulaire, choix plus récent formulaire ouvert, doublon, désactivation et départ après Terminer réussies. |
| Terminer / Annuler / fermeture serveur | Barrière et transitions conservées ; tests livrés réussis. La réponse d'une création encore en cours ne déclenche plus de PATCH après Terminer dans la sonde complémentaire. |

Le reste à corriger se situe donc dans la cohérence du **groupe parent/enfant entre le GET et le PATCH**, pas dans une nouvelle liste de rappels oubliés. Les corrections de sélection et d'affichage des recruteurs sont confirmées sur les variantes exercées.

## Tests locaux exécutés

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **106 tests réussis**, 6 fichiers, 12,70 s, code 0. |
| `npm run build` | Réussi, TypeScript/Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `git diff --check` | Réussi ; avertissements LF/CRLF sur les fichiers modifiés. |

**Sondes hors dépôt :** `%TEMP%\jd31-verif5-probes\verif5.test.tsx`, configuration temporaire reprenant celle du projet et imports vers les sources réelles. Rejeu des quinze sondes précédentes, deux scénarios d'ancien parent et quatre variantes complémentaires de retour d'ajout de recruteur. React/JSDOM, requêtes et données fictives uniquement.

Exécution finale avec filtre `verif`, rapport `final-results.json` : **19 tests réussis, 2 en échec, 23 ignorés**, code 1. Les vingt et un tests sélectionnés durent environ 4,06 s d'après le rapport JSON ; ce mode n'affiche pas le temps total Vitest. Les quinze anciennes sondes et les quatre variantes d'ajout réussissent. Les deux échecs correspondent aux contrôles d'opportunité/recruteur devenu introuvable après traitement du GET ancien, alors qu'ils étaient sélectionnés après confirmation du PATCH.

Backend inchangé : aucun test backend lancé conformément au prompt. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Aucun fichier de code ou test du dépôt modifié, aucun commit ni push. Pas de recette visuelle ni avec lecteur d'écran.

## Verdict

**À reprendre.** Les trois constats précédents sont corrigés sur leurs scénarios et les retours d'ajout de recruteur sont protégés. Un défaut majeur, reproduit dans un chemin déjà inventorié, permet encore à un ancien parent serveur d'effacer un enfant plus récent confirmé. Corriger cette fusion de groupe et ajouter les deux tests avant fusion.
