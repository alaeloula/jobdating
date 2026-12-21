# Vérification du code T-31 — seconde vérification

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Changements non commités.

Vérification selon le prompt, `AGENTS.md`, `CLAUDE.md`, la vérification précédente et les corrections de PROGRESS. Périmètre : raccord des relectures, sauvegarde automatique, affichage des choix et tests frontend. Backend inchangé, non retesté conformément au prompt. Seul ce rapport est créé.

## Suivi des deux constats

| Constat suivi | État | Preuve |
| --- | --- | --- |
| Relectures CV sans protection, avec ou sans refus préalable | **Corrigé** | La réconciliation automatique sur changement de `p.evaluation` est supprimée. `CompanyInterviewPage.tsx:242` réconcilie seulement le résultat de la relecture demandée par la grille, avec son instantané `since`. L'invalidation CV (`:390`) ne réconcilie plus les valeurs. **Les deux sondes de la vérification précédente passent**, après attente du traitement du GET. Les tests livrés `evaluation.test.tsx:324` couvrent aussi ces deux cas. Une autre course subsiste pour les choix déjà en file : nouveau constat 1. |
| Coordination de la confirmation avec les autres couches modales | **Corrigé, inchangé** | `LeaveDialog` conserve la pile commune `pushLayer` / `onLayerEscape` / `removeLayer`, le focus contenu et la restauration de l'état inerte. Les tests de fenêtre et de couche inférieure fictive passent dans la suite locale. Aucun vrai CV ouvert. |

## Nouveaux constats

### 1. Majeur — Un choix déjà en file au lancement de la relecture peut encore être écrasé après confirmation

**Fichiers :** `frontend/src/companies/useEvaluationAutosave.ts:158`, `:267` et `:270` ; appelant `frontend/src/pages/CompanyInterviewPage.tsx:242`.

**Défaut confirmé sur l'écran réel, avec transport simulé.** L'instantané mémorise les versions des saisies. Il ne mémorise pas les rubriques dont l'écriture est déjà en attente au lancement du GET. Si cette écriture finit avant le GET, la version locale n'a pas changé depuis `since` et la rubrique n'est plus occupée à l'arrivée de la réponse. `reconcile` accepte alors l'ancienne valeur.

**Scénario reproductible :**

1. L'évaluation contient le niveau d'adéquation 2. Envoyer un choix « à améliorer » et retarder son PATCH.
2. Pendant cette requête, choisir le niveau 3 : il attend dans la file, avec sa version locale déjà incrémentée.
3. Répondre 422 au premier PATCH. Le callback capture cette version, lance une relecture retardée, puis la file envoie le niveau 3.
4. Confirmer ce second PATCH : le niveau 3 est sélectionné et l'indicateur annonce les modifications sauvegardées.
5. Libérer le GET contenant encore le niveau 2 et un commentaire témoin. Après apparition du commentaire, le niveau 3 n'est plus sélectionné : la relecture l'a remplacé par 2.

**Impact :** affichage et copie serveur du hook périmés malgré une écriture confirmée. Pour une rubrique envoyée comme ensemble complet, le changement suivant peut réécrire une base périmée. La sonde exécutée porte sur le niveau ; le même contrôle de versions est commun aux ensembles.

**Correction minimale :** inclure dans le contexte de relecture les rubriques déjà sales/en attente/en vol, commentaire différé compris, ou une génération d'écriture permettant de reconnaître leur confirmation ultérieure. Les protéger pendant toute la durée de cette relecture, même lorsque leur sauvegarde finit entre-temps. Appliquer la protection aux valeurs et à la copie serveur. Ajouter le scénario « choix en file avant la 422 », puis une variante multi-rubriques ; les tests actuels choisissent après le lancement du GET et ne couvrent pas ce cas.

**Fréquence / report :** possible dans l'usage normal dès qu'un recruteur poursuit sa saisie pendant une requête lente ensuite refusée. Touche la garantie de sauvegarde réutilisée ensuite ; non reportable comme détail rare sans impact.

### 2. Mineur — Une relecture du CV peut retirer le libellé d'un choix encore présent dans la grille

**Fichiers :** `frontend/src/pages/CompanyInterviewPage.tsx:372` et `:415` ; `frontend/src/companies/EvaluationGrid.tsx:75` et `:230`.

**Défaut confirmé par une sonde d'écran.** Les valeurs de la grille restent désormais indépendantes des relectures CV, mais `saved={p.evaluation}` continue de suivre ces relectures. `choices()` utilise cette projection pour retrouver les valeurs désactivées absentes des options actives. Si le passage relu ne contient plus un identifiant conservé localement, son libellé disparaît.

**Scénario :** charger une évaluation contenant l'étiquette désactivée 99, affichée et sélectionnée. Les options actives ne la proposent pas. Une autre session la retire ; l'invalidation CV renvoie cette nouvelle projection du passage. Le hook garde son choix local 99, mais `saved` ne le contient plus. Après le nouveau rendu, la pastille n'existe plus, alors que l'identifiant reste dans les valeurs de travail.

**Impact :** sélection invisible, compteur incohérent avec les choix visibles et impossibilité de retirer cette valeur depuis sa pastille. Cela contredit le choix validé « valeur désactivée conservée, visible et retirable ». Aucune perte d'écriture en base n'est démontrée par cette sonde.

**Correction minimale :** garder les métadonnées/libellés des valeurs retenues par la grille dans une projection cohérente avec ses valeurs, indépendante d'une réponse CV plus ancienne ou différente. Ne remplacer/retirer ces métadonnées qu'avec la réconciliation appropriée, ou les conserver par identifiant tant que le choix local existe. Ne pas réintroduire une mise à jour aveugle des valeurs depuis les GET du CV. Tester aussi le retrait effectif de la pastille après relecture.

**Fréquence / report :** moins fréquent : valeur désactivée, modification par une autre session et relecture CV. Concerne cependant l'affichage des sélections et les écrans futurs réutilisant la grille ; à corriger avec cette séparation entre données CV et évaluation.

## Points vérifiés sans autre remarque

- **Deux refus rapprochés :** une sonde supplémentaire déclenche deux relectures, reçoit la seconde puis l'ancienne réponse annulée, et confirme la conservation du choix récent et du texte de la seconde réponse. Les instantanés sont des objets distincts passés aux callbacks ; le précédent `rereadFrom` global consommable n'existe plus. Cela ne couvre pas les écritures déjà en file du constat 1.
- **Échec d'une relecture de grille :** la grille reste montée avec les données en cache et un message explicite ; le test livré `evaluation.test.tsx:361` passe. La disparition de l'écran sur erreur est limitée à l'absence de données initiales ou à `unverified` après Terminer/Annuler incertain (`CompanyInterviewPage.tsx:141`).
- **Réessayer T-30 :** la relance réussie retire `unverified`. Le test existant « Terminer sans réponse puis relecture en échec : état non chargé avec Réessayer » passe dans `src/companies`. Le premier chargement sans données garde aussi sa commande Réessayer.
- **Fermeture et démontage :** le callback de fermeture reçoit son instantané ; la file reste arrêtée. Les nouveaux raccords ne changent ni les contrôles serveur ni les permissions. Aucun nouveau défaut serveur n'est allégué.
- **E-07 :** le backend et la limite de couverture acceptée précédemment ne sont pas modifiés par cette correction ; pas de nouvelle vérification de concurrence backend dans ce périmètre.

## Tests locaux exécutés

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **95 tests réussis**, 6 fichiers, 9,31 s, code 0. |
| `npm run build` | Réussi, TypeScript/Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `git diff --check` | Réussi ; avertissements LF/CRLF sur les fichiers déjà modifiés. |

**Sondes hors dépôt :** `%TEMP%\jd31-verif2-probes\verif2.test.tsx`, avec configuration temporaire reprenant celle du projet. Harnais antérieur avec imports vers les composants réels, transport et données fictifs. Les deux sondes CV attendent la mise à jour du cache puis le traitement des notifications avant de vérifier que le niveau 3 reste sélectionné : le commentaire de la grille n'a plus à suivre un GET du CV.

Exécution finale avec filtre `verif` et rapport JSON : **3 tests réussis, 2 en échec, 23 ignorés**, code 1. Réussites : les deux anciens scénarios CV et les deux refus rapprochés. Échecs : pastille désactivée devenue introuvable après le rendu relu, puis niveau 3 confirmé non conservé après traitement du GET. Les cinq tests sélectionnés durent environ 1,31 s selon le rapport JSON ; aucun temps total Vitest n'est affiché par ce mode. Les exécutions individuelles avaient déjà reproduit les deux défauts.

Aucun test backend lancé, conformément au prompt. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Aucun fichier de code ou test du dépôt modifié ; aucun commit ni push.

## Verdict

**À reprendre.** Les relectures du CV ne remplacent plus les valeurs de la grille dans les deux scénarios précédents. Il reste une course majeure pour les choix déjà en attente au lancement d'une relecture après refus, et une incohérence mineure entre valeurs retenues et libellés issus de `saved`. Corriger ces deux points et leurs tests avant fusion.
