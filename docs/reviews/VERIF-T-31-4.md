# Vérification du code T-31 — quatrième vérification

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Modifications non commitées.

Vérification selon le prompt, `AGENTS.md`, `CLAUDE.md`, le rapport précédent et les corrections de PROGRESS. Revue des entrées asynchrones de la grille, regroupée ci-dessous pour éviter de traiter séparément chaque variante du même défaut. Aucun fichier de code modifié ; seul ce rapport est ajouté.

## Suivi des deux constats

| Constat précédent | État | Preuve |
| --- | --- | --- |
| Effacements automatiques d'un choix déjà en file non protégés | **Corrigé pour ce scénario** | `useEvaluationAutosave.ts:90`/`:91` protègent les dépendances lorsque le parent est occupé au lancement du GET. La sonde précédente Non retenu/Stage passe, ainsi que les tests livrés sur opportunités et recruteur. Une protection manque encore lorsque le parent change **après** le départ de la requête, dans les deux chemins GET et PATCH : nouveau constat 1. |
| Libellés des choix ajoutés pendant l'entretien absents du carnet | **Corrigé** | `useEvaluationAutosave.ts:125` appelle `onSaved` ; `CompanyInterviewPage.tsx:274` fusionne la réponse acceptée dans le carnet, également alimenté par les options (`:249`). La sonde précédente « nouveau choix confirmé → options sans cette valeur → relecture en échec » passe. Les métadonnées des recruteurs restent hors de ce carnet : constat 3, distinct des opportunités/étiquettes. |

## Constats regroupés

### 1. Majeur — Les dépendances ne sont pas protégées quand leur parent change après le départ d'un GET ou d'un PATCH

**Fichier :** `frontend/src/companies/useEvaluationAutosave.ts:131`, `:211`, `:288` ; protection limitée au contexte initial `:90`/`:91`.

**Défaut confirmé par quatre sondes du hook réel, avec transport simulé.** La version d'une dépendance n'est incrémentée que si sa valeur locale change effectivement. Si les opportunités sont déjà vides ou le recruteur déjà nul sur cet écran, choisir Non retenu ou couper l'interrupteur ne change pas cette version. Une réponse peut cependant contenir une association que cette session n'avait pas encore vue, par exemple choisie entre-temps depuis une autre session.

La protection ajoutée à `snapshot()` traite le parent **déjà occupé au départ de la relecture**, mais pas un parent modifié ensuite. La fusion des réponses PATCH applique aussi ses gardes champ par champ, sans propager la protection du parent à sa dépendance.

**Scénarios vérifiés :**

| Réponse retardée | Choix local après son départ | Association contenue dans l'ancienne réponse | Résultat obtenu |
| --- | --- | --- | --- |
| GET demandé après refus | Non retenu, puis PATCH confirmé | Stage, non connu du premier chargement | `outcome` reste Non retenu, mais `opportunity_ids` devient `[1]`. |
| PATCH d'une autre rubrique | Non retenu mis en file | Stage | Avant confirmation du PATCH suivant, l'opportunité est réinstallée malgré le verdict local Non retenu. |
| GET demandé après refus | Interrupteur coupé, puis PATCH confirmé | Recruteur 31 | L'interrupteur reste faux, mais `recruiter_id` devient `31` au lieu de `null`. |
| PATCH d'une autre rubrique | Interrupteur coupé mis en file | Recruteur 31 | Le recruteur est réinstallé dans les valeurs locales malgré la demande désactivée. |

Dans les quatre cas, la dépendance était vide/nulle dans la session au départ. Les réponses anciennes simulent l'état d'une autre session avant l'application du nouveau choix local. Les sondes obtiennent `[1]` au lieu de `[]`, ou `31` au lieu de `null` ; ce ne sont pas des échecs du harnais.

**Impact :** valeurs de travail incompatibles avec l'intention récente et, dans les cas GET, avec l'effacement déjà confirmé. Le récapitulatif ou une sélection ultérieure peut utiliser ces associations réinstallées. Aucune écriture réelle en base de cette réintroduction n'a été exécutée ici.

**Correction minimale commune :** appliquer la même règle causale aux réponses **PATCH et GET**, avec le graphe `outcome → opportunity_ids` et `followup_requested → recruiter_id`. Un effacement demandé doit être mémorisé même si la valeur locale était déjà vide/nulle ; protéger la dépendance quand le parent a été modifié depuis le départ de la requête, ou porte encore une intention non confirmée. Conserver la distinction entre état confirmé et intentions locales pour les refus 422. Ne pas limiter la correction au récapitulatif ou au seul `snapshot()`.

**Fréquence / report :** nécessite un état serveur plus récent que le premier chargement et une réponse retardée, cas prévu par l'usage à plusieurs sessions. Affecte la sauvegarde et les effets automatiques réutilisés ensuite ; non reportable comme détail rare sans impact.

### 2. Majeur — Une réponse d'ajout de recruteur peut écraser un choix plus récent après fermeture du formulaire

**Fichier :** `frontend/src/companies/EvaluationGrid.tsx:425`, `:465` et `:471`.

**Défaut confirmé sur l'écran réel avec données simulées.** Le retour de création appelle toujours `onDone(id)`, qui sélectionne et sauvegarde ce recruteur. Il ne vérifie ni que le formulaire existe encore, ni qu'aucune sélection plus récente n'a été faite. Le retour `recruiter_exists` suit le même rappel.

**Scénario reproductible :** lancer la création du recruteur 32 et retarder sa réponse ; cliquer Annuler dans le formulaire ; choisir « Recruteur non précisé » et confirmer sa sauvegarde. Libérer ensuite la réponse 201. Un **second PATCH `{recruiter_id: 32}` est envoyé**, après celui qui a confirmé `null`. La sonde attendait un seul PATCH et en observe deux.

**Impact :** une ancienne opération déclenche une nouvelle écriture sans nouveau choix de l'utilisateur et remplace son choix confirmé. Le serveur peut légitimement accepter cette association à un contact qui vient d'être créé pour l'entreprise.

**Correction minimale :** conditionner la sélection automatique à la validité actuelle de l'intention : formulaire encore pertinent, demande active, grille modifiable et absence de choix plus récent depuis l'envoi. Neutraliser ce rappel au démontage/annulation du formulaire et lorsque l'intention a changé. Le contact créé peut rester disponible sans être automatiquement sélectionné. Couvrir le même protocole pour la réponse de doublon, l'interrupteur coupé et la finalisation ; ces variantes n'ont pas toutes été exécutées ici, mais partagent le rappel non protégé.

**Fréquence / report :** scénario normal avec une création lente et un changement d'avis. Produit une écriture d'évaluation ; non reportable.

### 3. Mineur — Un recruteur créé et sélectionné reste invisible si la relecture des options échoue

**Fichier :** `frontend/src/companies/EvaluationGrid.tsx:361` et `:425`.

**Défaut confirmé sur l'écran réel.** Le formulaire reçoit le contact complet, mais ne transmet que son identifiant. `Followup` invalide les options et sélectionne cet identifiant ; sa liste de radios dépend exclusivement de `options.recruiters`. Contrairement aux opportunités/étiquettes, aucun carnet ou ajout au cache ne conserve le nouveau contact.

**Scénario :** créer le recruteur 32 avec succès, confirmer le PATCH qui le choisit, puis faire échouer en 503 la relecture des options. Le cache contient encore seulement le recruteur 31. L'indicateur annonce les modifications sauvegardées, mais la radio du recruteur 32 est introuvable. La sonde vérifie d'abord que le PATCH pour 32 est parti et confirmé.

**Impact :** choix enregistré mais non représenté dans la liste ; aucune radio visible ne correspond à la sélection. Le choix peut encore être remplacé via une autre radio, donc aucun blocage complet ni perte de données n'est démontré.

**Correction minimale :** transmettre et conserver le contact complet reçu par la création ou le doublon, en l'ajoutant au cache ou à une liste locale par identifiant avant la sélection. La visibilité du choix ne doit pas dépendre du succès du GET suivant. Conserver l'invalidation pour la mise à jour générale.

**Fréquence / report :** panne de relecture immédiatement après un ajout ; moins fréquent, mais concerne une valeur choisie et les écrans réutilisant cette rubrique. À corriger avec le raccord d'ajout de recruteur.

## Inventaire des chemins de réconciliation

Cet inventaire porte sur les entrées actuellement présentes, sans supposer que toute réponse ancienne est limitée au GET du CV.

| Chemin | Traitement actuel et conclusion |
| --- | --- |
| Chargement initial / autre passage | Initialisation du hook ; clé de composant par passage. Pas de réutilisation des valeurs d'un autre passage identifiée. |
| Saisie immédiate / commentaire différé | Versions locales, file par rubrique et délai de commentaire. La rubrique elle-même est protégée ; la causalité de ses dépendances reste à corriger selon le constat 1. |
| Réponse PATCH 200, y compris `replayed` | Même fusion par versions et champs en attente ; alimente aussi le carnet via `onSaved`. La dépendance d'un parent modifié après envoi peut être réinstallée : constat 1. |
| Nouvelle tentative réseau / 5xx / `event_busy` | Même contenu et même UUID en vol, sans fusion des choix suivants dans cette requête. Son retour emprunte le même chemin PATCH, donc la même réserve du constat 1. |
| Refus 422 | Rétablissement de la rubrique refusée si aucune saisie plus récente, remise en file des rubriques valides et relecture avec son instantané. Les sondes antérieures couvrent ces cas ; un champ redevenu libre reprend bien une valeur serveur légitime. |
| GET demandé après refus ou fermeture | Contexte propre à chaque rappel ; protège les champs occupés au lancement et leurs dépendances. Ne protège pas toutes les dépendances modifiées ensuite : constat 1. |
| GET passif / invalidation CV | Ne réconcilie plus les valeurs du hook. Met à jour les données du passage et les métadonnées conservées. Les deux anciennes sondes CV passent. |
| Réponses des options | Alimentent les listes proposées et le carnet de références ; ne choisissent pas directement une valeur. La présélection du dernier recruteur a lieu au clic sur l'interrupteur, pas à l'arrivée tardive des options. Le nouveau contact peut manquer dans le cache : constat 3. |
| Fusion `SavedLabels` | Union par identifiant, sans suppression des anciennes références ; alimentée par passage, options et sauvegardes. Les identifiants choisis restent représentables dans les scénarios précédents. Les textes/états actifs suivent les sources reçues, sans protocole de version des référentiels. |
| POST recruteur / réponse de doublon | Déclenche une sélection et donc un PATCH hors de la fusion précédente : rappel d'intention non protégé et contact complet non conservé, constats 2 et 3. |
| Terminer / Annuler / fermeture serveur | Transition et relecture du statut, lecture seule ou départ après succès. Les tests livrés restent verts ; la création de recruteur encore en cours doit aussi respecter cette transition (constat 2). |

Les corrections doivent donc porter sur **la fusion commune des intentions et dépendances**, puis sur **le retour d'ajout de recruteur**, plutôt que sur chaque exemple de valeur ou chaque GET séparément. L'inventaire distingue les défauts reproduits des variantes de même chemin encore à tester.

## Autres points vérifiés

Les neuf sondes antérieures réussissent : relectures CV avec/sans refus préalable, libellé inactif initial conservé, choix explicitement en file, relectures croisées, effacement dont le parent était déjà en file au départ du GET, nouveau libellé conservé après échec de relecture, retour légitime d'une rubrique libre/refusée et fusion des libellés sans doublon ni mutation. La pile modale et la finalisation sont également couvertes par les tests frontend livrés.

Le carnet des références reste en mémoire du composant, limité aux identifiants distincts rencontrés ; aucune nouvelle persistance de commentaires ou de CV. Les protections serveur et E-07 ne sont pas modifiées par cette correction frontend. Aucun nouveau défaut backend n'est allégué.

## Tests locaux exécutés

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **101 tests réussis**, 6 fichiers, 14,98 s, code 0. |
| `npm run build` | Réussi, TypeScript/Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `git diff --check` | Réussi ; avertissements LF/CRLF sur les fichiers modifiés. |

**Sondes hors dépôt :** `%TEMP%\jd31-verif4-probes\verif4.test.tsx`, configuration temporaire reprenant celle du projet, imports vers les fichiers réels, React/JSDOM et transport simulé. Les quatre variantes du constat 1 utilisent le hook réel ; les constats 2 et 3 utilisent l'écran réel.

Exécution avec filtre `verif` et rapport JSON : **9 tests réussis, 6 en échec, 23 ignorés**, code 1. Environ 3,99 s pour les quinze tests sélectionnés selon le rapport JSON, sans temps total Vitest affiché par ce mode. Les six échecs se regroupent en trois constats : quatre variantes opportunités/recruteur × GET/PATCH, un PATCH supplémentaire après une création retardée, une radio de nouveau recruteur absente après échec des options. Aucun fichier de test du dépôt modifié.

Backend inchangé : aucun test backend lancé conformément au prompt. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Pas de recette visuelle ni avec lecteur d'écran. Aucun fichier de code modifié, aucun commit ni push.

## Verdict

**À reprendre.** Les deux scénarios précédents sont corrigés. La revue d'ensemble reproduit encore deux défauts majeurs — protection causale incomplète des dépendances et sélection tardive d'un recruteur — et un défaut mineur de visibilité de ce recruteur. Corriger les trois raccords identifiés et valider l'ensemble de la matrice avant fusion.
