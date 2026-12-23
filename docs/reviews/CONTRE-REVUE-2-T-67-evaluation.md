# Contre-revue n° 2 du code T-67 — écran d'évaluation allégé

**Date** 23 décembre 2026 · **Branche** `feature/T-67-evaluation` · **Base** `develop` (`96544d4`)  
**Tâche** JD-54 · **Événement** janvier 2027

Revue du diff de travail et des fichiers non suivis du périmètre. Les points E-01 à E-26 sont acceptés. Les scénarios utilisent des réponses API fictives. [Contre-revue précédente](CONTRE-REVUE-T-67-evaluation.md), [fiche T-67](../tasks/CURRENT_TASK.md), [décisions](../DECISIONS.md), [avancement](../PROGRESS.md).

## Corrections de la première contre-revue

| Constat | État | Preuve |
| --- | --- | --- |
| 1. Annulation incertaine | **Partiel** | Dans Chromium, une réponse de sauvegarde tardive ou rejouée lance une lecture et laisse la grille masquée tant qu’elle est en attente. Le passage annulé reste sans grille après la réponse. Deux sauvegardes acceptées pendant la même lecture ne provoquent qu’une lecture de récupération. La grille montée garde la saisie, mais une réponse plus ancienne peut écraser le cache et une lecture réussie à la reconnexion peut laisser l’écran masqué. Voir les nouveaux constats 1 et 4. |
| 2. Champ actif et navigation sur petit écran | **Partiel** | Quand la fenêtre passe de 375 × 812 à 375 × 382 px après le focus, la navigation du bas est masquée, les onglets sortent du mode fixe et le commentaire reste accessible. L’arrivée d’un refus et du bandeau de resynchronisation pendant la saisie déclenche aussi son replacement. Le passage au champ avec Tab alors que la fenêtre est déjà basse le laisse sous Décision. Voir les nouveaux constats 2, 3 et 5. |
| 3. Recruteur refusé après désactivation de la demande | **Corrigé** | Dans Chromium, la raison reste affichée quand les radios du recruteur ont disparu. « Voir » donne le focus à l’interrupteur. Réactiver la demande efface ce refus et conserve le refus distinct d’un point fort. |
| 4. Échec d’une relecture des choix en cache | **Corrigé** | Dans Chromium, une liste déjà chargée reste disponible après un refus suivi d’un `503`. « Recharger les choix » déclenche une troisième lecture, retire l’étiquette désactivée et fait disparaître le message « Les choix proposés ne sont peut-être plus à jour. » |

## Nouveaux constats

### 1. Moyenne — Une relecture peut effacer du cache un choix déjà confirmé

**Bug confirmé par un test isolé avec les composants de production. À corriger, touche à la fidélité de l’évaluation affichée.** Retenir la réponse d’une sauvegarde de commentaire, choisir « Non adéquat », puis faire échouer l’annulation et sa première relecture. Accepter le commentaire pour lancer la lecture de récupération, puis accepter « Non adéquat » pendant que cette lecture est en vol. Faire arriver sa réponse avec l’ancien état, sans décision. La grille courante garde la décision grâce à la protection des champs en attente. Le cache contient à nouveau une décision vide. Quitter puis rouvrir l’entretien dans la même application, avec la lecture suivante en échec. La grille rouverte affiche une décision vide alors que « Non adéquat » a été confirmé par le serveur. Cela peut conduire à saisir un autre choix sur la foi d’un état périmé.

**Correction minimale.** Reprendre le statut du passage fourni par la lecture et conserver dans le cache la dernière valeur confirmée des rubriques sauvegardées après son lancement. Tester la réouverture avec une lecture en échec après deux sauvegardes acceptées et une réponse de lecture retardée.  
`frontend/src/pages/CompanyInterviewPage.tsx:60, 66, 368` · `frontend/src/companies/useEvaluationAutosave.ts:153, 451`

### 2. Moyenne — Tab peut placer le commentaire actif derrière la carte Décision

**Bug confirmé dans Chromium. À corriger, bloque la saisie visible au clavier.** À 375 × 382 px, faire apparaître à la fois le rappel d’un refus de détail et le bandeau de resynchronisation de la décision. Donner le focus à « Voir : Points forts », puis appuyer sur Tab. Le focus passe bien au commentaire, la navigation du bas disparaît et les onglets deviennent statiques. Le commentaire occupe pourtant `y = 172–250 px`, derrière la carte Décision qui occupe `y = 0–260 px`. Les trois points testés sur le champ atteignent la carte. Avec une réduction de la fenêtre après le focus, le champ est correctement replacé à `y = 272–350 px`.

**Cause et correction minimale.** Le changement de focus déclenche les styles compacts sans nécessairement changer la taille de la carte ou de la fenêtre. Le défilement au relâchement de Tab applique des marges fixes. Refaire la vérification après la prise de focus, avec le rectangle réel de la carte, et éviter que le défilement de Tab annule ce placement. Dans un essai distinct qui réduit seulement la hauteur visible émulée à 382 px avec une hauteur de mise en page de 812 px, les styles compacts ne s’activent pas et le bas du champ dépasse. Faire dépendre le mode compact de la surface visible si le clavier réduit uniquement celle-ci. Cet essai de géométrie ne remplace pas un contrôle avec clavier système.  
`frontend/src/companies/EvaluationGrid.tsx:149, 195, 225, 268` · `frontend/src/pages/CompanyInterviewPage.tsx:576` · `frontend/src/layout/AppLayout.tsx:319`

### 3. Mineure — Sur un écran large et bas, le défilement de la page emporte Décision

**Bug confirmé dans Chromium. Rare et sans impact sur les données ni les droits.** À 1 280 × 382 px, ouvrir l’entretien et cliquer dans « Commentaire ». La page défile de 283 px pour montrer le champ. La carte Décision passe de `y = 152–264 px` à `y = −131 à −19 px`. Le commentaire et la navigation restent utilisables, mais il faut remonter pour retrouver la décision.

**Correction minimale.** En fenêtre basse, limiter la colonne de la grille à l’espace visible ou accrocher Décision à la zone qui défile réellement. Vérifier les trois choix après le focus d’un champ situé plus bas.  
`frontend/src/pages/CompanyInterviewPage.tsx:592, 613` · `frontend/src/companies/EvaluationGrid.tsx:225`

### 4. Mineure — Une lecture réussie à la reconnexion laisse l’écran masqué

**Bug confirmé dans Chromium. Rare et sans impact sur les données ni les droits.** Faire échouer l’annulation et sa relecture sans avoir de sauvegarde en attente. Simuler les événements de perte et de retour de connexion. La troisième lecture automatique renvoie le passage annulé avec un `200`. L’écran reste sur « L’entretien n’a pas pu être chargé. ». Un clic sur « Réessayer » envoie une quatrième lecture, puis affiche « Passage annulé ».

**Correction minimale.** Faire passer une lecture de reconnexion réussie par le même retour à l’écran que la lecture déclenchée par « Réessayer ». Garder la distinction entre une réponse de lecture et une simple écriture dans le cache par l’autosauvegarde.  
`frontend/src/pages/CompanyInterviewPage.tsx:57, 60, 182` · `frontend/src/companies/passagesApi.ts:53`

### 5. Mineure — La navigation disparaît aussi dans une fenêtre de bureau étroite

**Bug confirmé dans Chromium. Rare et sans impact sur les données ni les droits.** Sur un profil de bureau à la souris, réduire la fenêtre à 720 × 382 px et donner le focus au commentaire. La navigation disparaît dès le focus, sans réduction supplémentaire de la surface visible, puis revient à la sortie du champ. À 820 × 382 px elle reste visible.

**Correction minimale.** Conditionner le masquage à l’état de saisie mobile qui réduit effectivement la place disponible. Conserver une navigation utilisable dans une fenêtre de bureau étroite.  
`frontend/src/layout/AppLayout.tsx:272, 319`

## Contrôles et résultats

- **Frontend.** `npm.cmd run lint`, `npm.cmd exec -- tsc -b` et `npm.cmd run build` réussis. `npm.cmd exec -- vitest run --maxWorkers=2` réussi, **629 tests dans 33 fichiers**, en **114,77 s**. Vite signale un fichier JavaScript minifié au-delà de 500 kB.
- **Tests sans les corrections.** Dans des copies temporaires, **six retraits de correction sur six** déclenchent les échecs ciblés. Revenir au masquage conditionné par l’erreur de la requête ou retirer la lecture après sauvegarde fait échouer les deux scénarios tardif et rejoué. Retirer séparément la raison du refus, la cible de « Voir » ou l’effacement du refus fait échouer le test recruteur. Retirer l’état `stale` fait échouer le test de relecture des choix. Les **quatre cas de référence** passent sur la copie intacte.
- **Test de reproduction ajouté en copie temporaire.** **1 test réussi** en **16,84 s**. Il reproduit la réouverture avec une décision vide après avoir vérifié que le serveur venait de confirmer « Non adéquat ». Ce scénario est hors du total des 629 tests du dépôt.
- **Chromium.** Réponses API interceptées. Scénarios de double sauvegarde, reconnexion, focus avec Tab, changement de hauteur, arrivée de messages pendant la saisie et lecture des options vérifiés. Inverser les styles compacts dans le navigateur reproduit le recouvrement du commentaire par la navigation après réduction de la fenêtre. Les contrôles de géométrie simulent le clavier. Le clavier système d’un téléphone reste à vérifier.
- **Diff.** `git diff --check develop` réussi. Les constats de cette passe sont côté frontend. Suite Laravel, E2E et tests de charge hors des contrôles exécutés pour cette passe.

## Verdict

**À reprendre.** Une lecture ancienne peut faire réapparaître une décision périmée à la réouverture. À petite hauteur, le focus au clavier peut encore se retrouver sur un champ entièrement masqué.
