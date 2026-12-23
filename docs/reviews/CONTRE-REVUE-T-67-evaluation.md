# Contre-revue du code T-67 — écran d'évaluation allégé

**Date** 23 décembre 2026 · **Branche** `feature/T-67-evaluation` · **Base** `develop` (`96544d4`)  
**Tâche** JD-54 · **Événement** janvier 2027

Contre-revue du diff de travail et des fichiers non suivis du périmètre. Les points E-01 à E-25 sont acceptés. [Première revue](REVIEW-T-67-evaluation.md), [fiche T-67](../tasks/CURRENT_TASK.md), [décisions](../DECISIONS.md), [corrections déclarées](../PROGRESS.md).

## Corrections du premier rapport

| Constat | État | Vérification |
| --- | --- | --- |
| 1. Perte de la saisie après une annulation incertaine | **Partiel** | La grille masquée garde le commentaire et la relance avec le même `save_id`. Une relecture explicite confirme l’état actif, fermé ou annulé. Une réponse tardive ou rejouée d’une sauvegarde peut toutefois exposer un état périmé. Voir le nouveau constat 1. |
| 2. Refus caché dans les détails | **Partiel** | Deux refus successifs de détails rouvrent le bloc. « Non enregistré » reste dans Décision, « Voir » cible le détail et la correction retire le rappel correspondant. Le test de focus conserve le champ actif lors de la réception d’un refus. « Voir » peut rester sans cible quand la relecture retire un champ dépendant. Voir le nouveau constat 3. |
| 3. Aller-retour de migration | **Corrigé** | Les chaînes vides redeviennent `NULL`. Le cycle conserve le recruteur complet, l’identifiant et la référence du recruteur partiel. Le test Laravel passe et le cycle isolé `up → down → up` réussit sous MySQL **8.0.46 et 8.4.13**, avec **1 test et 9 assertions par version**. |
| 4. Libellé de recruteur long | **Corrigé** | Le même e-mail que dans la première revue passe sur plusieurs lignes. Dans Chromium, les largeurs visibles et défilables de la grille sont égales à 343, 676 et 605 px pour des fenêtres de 375, 820 et 1 280 px. |
| 5. Champ masqué à l’ouverture du clavier | **Partiel** | À 375 px, la barre d’actions revient dans le flux et le commentaire est replacé sous Décision. La navigation fixe peut encore recouvrir le champ avec le bandeau de resynchronisation. Voir le nouveau constat 2. |
| 6. Échec de chargement pris pour une liste vide | **Partiel** | Le premier chargement distingue l’attente, l’échec et une vraie liste vide. Les choix déjà connus restent utilisables et « Recharger les choix » relance la lecture. Un échec de relecture avec des données en cache masque encore le besoin de recharger. Voir le nouveau constat 4. |
| 7. Nom de remplacement dans l’export et l’audit d’ajout | **Corrigé** | L’export du suivi teste la fonction, le téléphone et l’e-mail en CSV et XLSX. Le journal des ajouts teste les quatre cas à une seule information. |
| 8. Texte de confirmation et de modification | **Corrigé** | La confirmation annonce l’annulation définitive et l’exclusion des statistiques. Le bandeau « Modifier l’évaluation » indique que l’événement demeure le même. `frontend/src/pages/CompanyInterviewPage.tsx:639, 781`. |

## Nouveaux constats

### 1. Majeure — Une confirmation de sauvegarde peut réactiver l’écran d’un passage annulé

**Bug confirmé dans Chromium. À corriger, touche à l’état présenté et aux choix saisis.** Enregistrer un commentaire, retenir la réponse, puis annuler le passage côté serveur. Simuler une erreur sur la réponse de l’annulation et un `503` sur sa première relecture. Quand la réponse `200` de la sauvegarde antérieure arrive avec `replayed: false`, l’écran « non chargé » disparaît. La grille et le menu sont modifiables alors que le passage est annulé. Même résultat en perdant la première réponse de sauvegarde puis en renvoyant `200` avec `replayed: true`. L’écriture suivante reçoit `409 passage_cancelled` et la lecture rétablit « Passage annulé ». Le serveur protège le passage, mais la grille invite à saisir des changements qui seront refusés.

**Cause et correction minimale.** L’enregistrement met à jour le cache et lève l’état incertain sans confirmer le statut du passage. Le serveur accepte aussi le rejeu d’une sauvegarde connue après l’annulation, sans appliquer l’écriture une deuxième fois. Garder l’état incertain jusqu’à une lecture réussie du passage après la demande d’annulation. Une confirmation de sauvegarde peut relancer cette lecture, tout en gardant sa file et la saisie. Tester les deux ordres de réponse avec un passage effectivement annulé.  
`frontend/src/pages/CompanyInterviewPage.tsx:57, 112, 175, 351` · `frontend/src/companies/useEvaluationAutosave.ts:225` · `backend/app/Services/Evaluations/EvaluationService.php:126` · `backend/app/Http/Controllers/MyEvaluationController.php:60`

### 2. Moyenne — La navigation fixe peut recouvrir le commentaire après son repositionnement

**Défaut confirmé dans Chromium avec fenêtre réduite. À corriger, bloque l’accès à un champ actif sur mobile.** À 375 px, provoquer un `422` sur la décision puis un `503` sur la relecture. Focaliser « Commentaire » et ramener la hauteur à 382 px. La barre d’actions est bien dans le flux. Décision se termine à `y = 260 px`, le champ occupe `y = 272–350 px` et la navigation fixe commence à `y = 309 px`. Un clic au centre atteint la navigation. Si un rappel de refus d’un détail s’ajoute, le champ est repoussé à `y = 324–402 px` et devient entièrement inaccessible, tandis que les trois choix restent visibles. Dans l’essai avec le seul rappel de détail, le commentaire est entièrement accessible. La réduction de fenêtre simule la place restante avec le clavier.

**Correction minimale.** Employer les limites réellement occupées au-dessus et au-dessous du champ. Si elles ne laissent pas la hauteur du champ, libérer de la place pendant la saisie en réduisant ou en déplaçant les éléments fixes secondaires. Vérifier le point de clic et les bords du champ avec le bandeau de resynchronisation, puis sur un téléphone avec son clavier système.  
`frontend/src/companies/EvaluationGrid.tsx:146, 190, 224` · `frontend/src/pages/CompanyInterviewPage.tsx:626` · `frontend/src/layout/AppLayout.tsx:255`

### 3. Moyenne — « Voir » ne mène nulle part après le refus d’un recruteur

**Bug confirmé dans Chromium. À corriger, touche à un choix refusé.** Deux sessions ont le même entretien ouvert. La première désactive « Je souhaite revoir cet apprenant ». Dans la seconde, choisir un recruteur depuis l’ancienne copie. Le serveur peut répondre `422 recruiter_id` et la relecture rend l’interrupteur inactif. La liste des recruteurs et l’explication du refus disparaissent ensemble. Le rappel « Non enregistré » reste visible, mais « Voir : Recruteur à recontacter » garde le focus sur lui-même. Le bouton ne mène ni à l’interrupteur ni à la raison du refus.

**Correction minimale.** Rattacher l’erreur à la rubrique parente lorsque le contrôle dépendant n’est plus présent. « Voir » peut alors placer le focus sur l’interrupteur et afficher la raison du refus. Couvrir une relecture concurrente qui désactive la demande.  
`backend/app/Services/Evaluations/EvaluationService.php:183` · `frontend/src/companies/EvaluationGrid.tsx:119, 181, 618, 635`

### 4. Moyenne — Les options périmées paraissent encore valides après un échec de relecture

**Bug confirmé dans Chromium. À corriger, touche aux choix enregistrables.** Charger une étiquette disponible, puis la faire désactiver de l’autre côté. Cliquer sur l’ancienne étiquette. Simuler `422 strength_ids` puis `503` sur la relecture des options. La liste garde l’étiquette cliquable et « Recharger les choix » n’apparaît pas. Un deuxième clic produit un deuxième envoi. Le message de validation est affiché, mais l’écran n’offre pas de relire les choix.

**Correction minimale.** Signaler l’échec de relecture même avec une liste en cache et conserver l’action de relecture. Couvrir la transition liste reçue, choix refusé, relecture en échec, puis relecture réussie avec une liste mise à jour.  
`frontend/src/pages/CompanyInterviewPage.tsx:364, 608` · `frontend/src/companies/EvaluationGrid.tsx:263, 361`

### 5. Mineure — La file relance encore des écritures après confirmation de l’annulation

**Bug confirmé dans Chromium. Rare et sans impact sur les données ni les droits.** Saisir un commentaire dont le `PATCH` répond `503`, puis confirmer une annulation dont la première relecture échoue. Réessayer la lecture et recevoir le statut « annulé ». Le menu et la grille disparaissent, mais le compteur de `PATCH` passe de 1 à 3 dans les 2,6 secondes suivantes si la route d’écriture répond encore `503`. Le serveur refuse une nouvelle écriture lorsqu’il traite la demande sur un passage annulé.

**Correction minimale.** Arrêter les relances et vider les écritures impossibles quand une lecture confirme l’annulation ou la fermeture du passage. Garder la file durant la seule période d’incertitude. Tester le compteur de requêtes après la lecture terminale.  
`frontend/src/pages/CompanyInterviewPage.tsx:62, 282, 341, 577` · `frontend/src/companies/useEvaluationAutosave.ts:252, 304, 506`

## Contrôles et résultats

- **Laravel.** `php artisan test tests/Feature/Evaluations tests/Feature/FollowUps` via Docker Compose, avec `APP_ENV=testing` et `DB_DATABASE=jobdating_test` forcés. **93 tests réussis, 799 assertions**, en 845,49 s. Les assertions couvrent notamment le passage étranger, le recruteur d’une autre entreprise, les rôles écartés de l’écriture et la fermeture après le jour J. Les deux cas d’ajout simultané, avec et sans e-mail, ont réussi.
- **PHPStan et Pint.** Analyse de `app/` réussie, **0 erreur**. Pint `--test` réussi sur **26 fichiers PHP** modifiés ou ajoutés.
- **Frontend.** Lint, vérification TypeScript et build réussis. Vitest, **625 tests dans 33 fichiers**, en 179,33 s. Vite signale un fichier JavaScript minifié au-delà du seuil de 500 kB.
- **Tests sans les corrections.** Côté frontend, le démontage de la grille masquée fait échouer l’assertion sur le commentaire. Dans des copies temporaires, supprimer l’ouverture automatique sur un nouveau refus et remplacer l’état des listes par « prêt » font échouer les deux tests ciblés. Supprimer seulement l’appel `onVerified()` laisse passer le test de reprise sur sauvegarde acceptée. La mise à jour du cache suffit aussi dans ce scénario. Le contrôle sur la copie sans mutation passe, **4 sur 4**. Côté Laravel, en retirant la normalisation de la migration et les deux noms de remplacement, **3 tests sur 3 échouent aux assertions attendues**, avec 20 assertions exécutées en 37,67 s.
- **Chromium.** Application compilée avec réponses API fictives interceptées. Grille et menu vérifiés à 375, 820 et 1 280 px. Confirmation de départ active pendant le masquage. « Rester » conserve l’écran. Une fin de session `401` mène à la connexion. Une lecture réussie révèle le passage annulé ou fermé sans laisser de moyen de l’éditer. Les réponses de sauvegarde retardée et rejouée ont été testées séparément. Lors du passage simulé de 820 à 375 px puis du zoom à 1,3, le champ reste visible. Le zoom ne déclenche pas de défilement supplémentaire. Le clavier système reste à vérifier sur un téléphone. Aucune suite E2E ni aucun test de charge lancé.
- **Diff.** `git diff --check develop` réussi.

## Verdict

**À reprendre.** Une sauvegarde confirmée doit laisser l’écran en vérification tant que le résultat de l’annulation est incertain. Le champ actif et le chemin de récupération des choix refusés doivent rester accessibles.
