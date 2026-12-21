# Vérification du code T-31 — troisième vérification

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Modifications non commitées.

Vérification courte selon le prompt, `AGENTS.md`, `CLAUDE.md`, la vérification précédente et les dernières corrections de PROGRESS. Aucun fichier de code modifié ; seul ce rapport est ajouté.

## Suivi des deux constats

| Constat précédent | État | Preuve |
| --- | --- | --- |
| Choix déjà en file remplacé après confirmation | **Corrigé sur les rubriques explicitement en file** | `useEvaluationAutosave.ts:80` marque les champs occupés par `-1`, commentaire différé compris. `:171` transmet cet instantané après le traitement du refus et avant la vidange. Le contrôle `:280` conserve ces champs même après leur confirmation. La sonde précédente et les tests livrés « choix déjà en file » à une/plusieurs rubriques réussissent. Réserve pour les champs effacés implicitement : constat 1 ci-dessous. |
| Libellé d'une valeur désactivée perdu après une relecture CV | **Corrigé pour les libellés déjà présents dans le carnet** | `evaluationApi.ts:142` fusionne par identifiant ; `CompanyInterviewPage.tsx:237` conserve le carnet et le transmet à la grille et au récapitulatif. La sonde précédente avec une étiquette désactivée au chargement passe, de même que le test livré qui vérifie aussi son retrait. Le carnet n'est toutefois pas alimenté par les nouvelles sauvegardes : constat 2. |

## Constats résiduels / nouveaux

### 1. Majeur — La protection d'un choix en file ne couvre pas ses effacements automatiques

**Fichiers :** `frontend/src/companies/useEvaluationAutosave.ts:80`, `:280` ; récapitulatif `frontend/src/companies/EvaluationGrid.tsx:90`.

**Défaut confirmé par une sonde d'écran.** `snapshot()` protège les clés présentes dans la file, mais pas les champs dépendants modifiés implicitement par `cascade`. Pour un `outcome` en attente devenu « Non retenu », `opportunity_ids` peut ne pas être une clé de la requête : l'effacement doit justement être réalisé par le serveur. Sa version normale est capturée, puis reste identique jusqu'à l'arrivée du GET. Une fois le PATCH confirmé, cette rubrique n'est plus considérée comme occupée et peut être rétablie par la relecture ancienne.

**Scénario reproductible :**

1. Partir d'une évaluation « Retenu » avec l'opportunité Stage.
2. Envoyer une étiquette, garder son PATCH en vol, puis choisir « Non retenu » : ce choix attend dans la file et vide localement les opportunités.
3. Refuser le premier PATCH en 422, retarder sa relecture, puis confirmer le PATCH « Non retenu ». Le serveur simulé applique l'effacement des opportunités ; le récapitulatif ne contient plus Stage.
4. Libérer la relecture ancienne contenant « Retenu » et Stage. Le verdict local reste correctement « Non retenu », mais **Stage réapparaît dans le récapitulatif**. Le commentaire témoin confirme que le GET a été traité.

**Impact confirmé :** état local incohérent avec l'effacement sauvegardé et avec la décision 7 / RG-EVA-07. Une réintroduction ultérieure via un ensemble complet constitue aussi un risque ; aucune écriture réelle en base de ce type n'a été exécutée ici.

**Correction minimale :** protéger dans le contexte de relecture les dépendances affectées par un choix déjà en attente/en vol, notamment les opportunités pour la suite et le recruteur pour l'interrupteur. Ne pas se limiter aux clés du PATCH. Conserver la protection des valeurs et de la copie serveur jusqu'au traitement de cette réponse. Ajouter ce scénario et sa variante sur l'effacement du recruteur ; ne pas seulement masquer l'opportunité dans le récapitulatif.

**Fréquence / report :** possible dans l'usage normal avec une requête lente ensuite refusée. Affecte les effets automatiques et la logique de sauvegarde réutilisée ensuite ; non reportable comme détail rare sans impact.

### 2. Mineur — Le carnet ne retient pas les libellés des choix ajoutés et sauvegardés pendant l'entretien

**Fichiers :** `frontend/src/pages/CompanyInterviewPage.tsx:237` à `:241` ; réception des sauvegardes dans `frontend/src/companies/useEvaluationAutosave.ts:119`.

**Défaut confirmé par une sonde d'écran.** Le carnet est alimenté par l'évaluation initiale et les changements de `p.evaluation`. Une réponse de sauvegarde acceptée ne le met pas à jour, et les options ne l'alimentent pas non plus. Un nouveau choix peut donc être confirmé sans que son libellé ait jamais été enregistré dans le carnet.

**Scénario :** charger une évaluation vide, choisir Curieux et confirmer sa sauvegarde. L'étiquette est ensuite désactivée côté référentiels. Un refus sur une autre rubrique déclenche la relecture des options, qui ne proposent plus Curieux, et celle du passage, qui échoue en 503. La grille reste montée comme prévu, mais **la pastille Curieux disparaît**, car le carnet et l'ancienne projection du passage sont encore vides. Son identifiant reste dans les valeurs du hook.

**Impact :** un choix sauvegardé devient invisible et non retirable par sa pastille, malgré la conservation de la grille en cas d'échec de relecture. Aucun défaut d'écriture en base n'est établi pour cette sonde.

**Correction minimale :** alimenter aussi le carnet depuis les réponses de sauvegarde acceptées ou les métadonnées disponibles au moment du choix. Conserver ces libellés tant que la grille peut retenir les identifiants correspondants, sans dépendre du succès d'un prochain GET du passage. Tester « nouvelle sélection confirmée → options sans cette valeur → relecture en échec », puis son retrait.

**Fréquence / report :** moins fréquent : désactivation d'une valeur puis échec de relecture. Concerne toutefois la visibilité des choix conservés et les prochains écrans réutilisant la grille ; à corriger avec l'alimentation du carnet.

## Points vérifiés sans autre remarque

- **Protection temporaire :** `-1` ne peut pas correspondre à une version locale normale. L'instantané appartient à une relecture et n'est pas stocké comme verrou permanent de la rubrique. Une sonde confirme qu'un niveau protégé lors d'une première relecture reprend ensuite une nouvelle valeur serveur légitime lorsqu'il est libre ; une rubrique refusée reprend aussi l'état relu.
- **Fusion des libellés :** sonde directe sur `mergeLabels` : renommage et état actif remplacés pour un même identifiant, absence de doublon, conservation des entrées absentes d'une relecture, `null` sans effet et absence de mutation du carnet précédent ou de `EMPTY_LABELS`. Cela valide la fusion, pas l'alimentation manquante du constat 2.
- **Mémoire et périmètre :** le carnet contient seulement les trois listes de références, en mémoire du composant. Il est dédupliqué par identifiant et réinitialisé au changement de passage/démontage ; pas de nouveau stockage persistant de commentaires ou de CV. Sa taille dépend des références distinctes vues pendant cet entretien, pas du nombre de sauvegardes.
- **Régressions précédentes :** les deux anciennes sondes de relecture CV, celle de l'étiquette inactive initialement chargée, celle du niveau explicitement en file et celle des deux refus rapprochés réussissent. Les tests livrés de finalisation, fermeture, fenêtre modale et affichage mobile restent verts. Aucune nouvelle recette visuelle ou avec lecteur d'écran exécutée.

## Tests locaux exécutés

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **98 tests réussis**, 6 fichiers, 19,54 s, code 0. |
| `npm run build` | Réussi, TypeScript/Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `git diff --check` | Réussi ; avertissements LF/CRLF sur les fichiers modifiés. |

**Sondes hors dépôt :** `%TEMP%\jd31-verif3-probes\verif3.test.tsx`, configuration temporaire reprenant celle du projet, imports vers les composants réels et transport fictif. Reprise des cinq sondes antérieures, puis vérifications des dépendances, des nouveaux libellés, des relectures légitimes et de `mergeLabels`.

Exécution finale avec filtre `verif`, rapport JSON `final-results.json` : **7 tests réussis, 2 en échec, 23 ignorés**, code 1. Les neuf tests sélectionnés durent environ 1,80 s selon ce rapport ; le mode JSON n'affiche pas le temps total Vitest. Les deux échecs portent sur Stage réapparu après l'effacement confirmé et Curieux devenu introuvable après désactivation/échec de relecture. Ce ne sont pas des erreurs de montage des sondes.

Backend inchangé : aucun test backend lancé, conformément au prompt. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Aucun fichier de code ou test du dépôt modifié, aucun commit ni push.

## Verdict

**À reprendre.** Les scénarios précédents sont corrigés, mais les effets automatiques restent exposés à une ancienne relecture et le carnet ne capture pas toutes les nouvelles sélections sauvegardées. Corriger ces deux raccords et ajouter les tests correspondants avant fusion.
