# Revue du code T-67 — écran d'évaluation allégé

**Date** 23 décembre 2026 · **Branche** `feature/T-67-evaluation` · **Base** `develop` (`96544d4`)  
**Tâche** JD-54 · **Événement** janvier 2027

Revue du diff de travail et des fichiers non suivis du périmètre. La fiche validée tranche les écarts avec la maquette et les libellés du CDC. [Fiche T-67](../tasks/CURRENT_TASK.md), [décisions des 21 et 22 décembre](../DECISIONS.md), [CDC V2](../reference/CAHIER_DES_CHARGES_V2.md), [maquette](../maquettes/T-67-evaluation.png), [avancement](../PROGRESS.md).

## Constats

### 1. Majeure — Une annulation non confirmée peut effacer la saisie en attente

**Bug confirmé dans Chromium. À corriger, touche aux données.** Saisir un commentaire, faire échouer son `PATCH`, puis confirmer l’annulation. Répondre `503` à l’annulation et à la première relecture. Cliquer sur « Réessayer » quand la lecture fonctionne à nouveau et renvoie le passage encore actif. Le commentaire revient vide et aucune nouvelle tentative d’écriture ne part. Le double clic n’a envoyé qu’une demande d’annulation dans cet essai.

**Cause et impact.** La branche d’erreur démonte `Body` et sa file de sauvegarde. L’utilisateur perd un texte alors que l’annulation n’a pris aucun effet. Le chemin de récupération existait avant le déplacement de l’action dans le menu.

**Correction minimale.** Garder la grille et sa file montées sous un état de vérification qui bloque les actions. Préserver les modifications locales jusqu’à une lecture concluante, puis réconcilier avec l’état confirmé du passage. Tester l’échec de relecture suivi du retour d’un passage actif avec une écriture en attente.  
`frontend/src/pages/CompanyInterviewPage.tsx:87, 160, 319, 622` · `frontend/src/companies/useEvaluationAutosave.ts:497`

### 2. Majeure — Un nouveau refus peut rester caché dans « Plus de détails »

**Bug confirmé dans Chromium. À corriger, touche aux données.** À 375 px, choisir « Curieux », replier les détails et remonter en haut avant le `422`. Le bloc s’ouvre, mais le refus apparaît à `y = 1 493 px` pour une fenêtre de `812 px`. Choisir ensuite un point à améliorer avec ce premier refus encore présent, replier et faire refuser le nouveau choix. Le bloc reste fermé et le second message n’apparaît qu’à l’ouverture manuelle.

**Cause et impact.** L’ouverture dépend du passage de zéro à au moins une erreur. Quand un refus s’ajoute à un autre, le booléen reste vrai. Après un `422`, l’indicateur peut de nouveau afficher « Enregistré automatiquement ». L’entreprise peut quitter la grille en croyant son choix enregistré.

**Correction minimale.** Réagir à chaque nouveau refus de détail, y compris si un autre subsiste. Annoncer le refus dans la zone visible et donner accès au champ concerné sans ouvrir manuellement le bloc ni déplacer le focus d’une saisie en cours.  
`frontend/src/companies/EvaluationGrid.tsx:82, 206, 229, 243` · `frontend/src/companies/useEvaluationAutosave.ts:261, 289`

### 3. Moyenne — Un retour de migration suivi d’un nouvel aller dégrade les recruteurs partiels

**Bug confirmé sous MySQL 8.0 et 8.4. À corriger, touche aux données.** Créer un recruteur dont seule la fonction est renseignée, annuler la migration, puis la réappliquer. Le retour met `name`, `email` et `phone` à `''` et l’aller les laisse ainsi. Le libellé serveur choisit la chaîne vide et la recherche de doublon sans e-mail ignore ce recruteur. La condition utilisée pour afficher le contact d’entreprise ne s’applique plus à ces chaînes vides.

**Correction minimale.** Au nouvel aller, rétablir `NULL` pour les absences encodées par `down()` et préserver les autres valeurs et les identifiants. Couvrir l’affichage et la déduplication après `up → down → up`, avec un passage lié et un recruteur antérieur à la migration.  
`backend/database/migrations/2026_12_22_200000_make_recruiter_details_optional.php:14, 24` · `backend/app/Models/CompanyRecruiter.php:24` · `backend/app/Services/Evaluations/RecruiterService.php:107` · `backend/app/Services/FollowUps/FollowUpService.php:286`

### 4. Moyenne — Une adresse de recruteur longue déborde de la grille

**Bug confirmé dans Chromium. À corriger, gêne la sélection d’un recruteur.** Activer « Je souhaite revoir cet apprenant » avec un recruteur sans nom dont l’adresse comporte 55 lettres avant `@`, puis un label de domaine de 49 lettres suivi de `.example.test`. Le libellé élargit le document à `971 px` pour une largeur de `375 px`, et à `1 067 px` pour `820 px`. La largeur du document reste à `1 280 px` lors du troisième essai.

**Correction minimale.** Borner la largeur de l’option et autoriser les coupures dans les libellés longs. Vérifier les trois largeurs avec un recruteur identifié par son e-mail.  
`frontend/src/companies/EvaluationGrid.tsx:532, 566` · `frontend/src/lib/recruiter.ts:9`

### 5. Moyenne — Un champ actif peut passer derrière la zone occupée par le clavier

**Défaut reproduit avec une surface visible réduite dans Chromium. À corriger, fréquent sur le parcours de saisie mobile.** À `375 × 812`, focaliser « Commentaire », puis réduire la hauteur visible à `382 px`. Le champ garde le focus à `y = 359–437 px` et son centre n’est plus accessible. Le résultat est identique avec le bandeau de resynchronisation de la décision.

**Correction minimale.** Quand la surface visible change pendant la saisie, ajuster le défilement et l’espace réservé à la barre d’actions pour que le champ et la décision restent accessibles. Vérifier sur un téléphone avec le clavier système.  
`frontend/src/companies/EvaluationGrid.tsx:112, 150, 174` · `frontend/src/pages/CompanyInterviewPage.tsx:543, 599`

### 6. Moyenne — L’échec de chargement des options ressemble à une liste vide

**Bug antérieur confirmé dans Chromium. À corriger, touche aux choix enregistrables.** Renvoyer `503` sur `GET /me/evaluation-options` avec un passage actif. L’opportunité affiche « Aucune valeur proposée », les listes d’étiquettes sont vides et le sélecteur de recruteur ne montre que les choix déjà connus. L’écran ne signale pas l’échec et ne propose pas de relecture. Une entreprise peut terminer en croyant ces options indisponibles pour l’événement.

**Correction minimale.** Afficher le chargement puis un message et un bouton de relecture si les options échouent. Conserver les valeurs connues et l’accès aux champs indépendants.  
`frontend/src/pages/CompanyInterviewPage.tsx:268, 581` · `frontend/src/companies/EvaluationGrid.tsx:302, 400, 476`

### 7. Mineure — Le nom de remplacement manque dans l’export du suivi et l’audit d’ajout

**Bug confirmé sur une ligne d’export fictive et par lecture du code d’audit. À corriger, touche aux données présentées.** Ajouter un recruteur avec une fonction seule, l’associer à un entretien complémentaire et exporter le suivi. La fiche affiche la fonction comme identifiant. La colonne « Recruteur à contacter » reste vide et la fonction apparaît dans sa propre colonne. L’audit de création présente aussi une valeur `recruteur` vide malgré la fonction renseignée.

**Correction minimale.** Utiliser le libellé de remplacement dans ces deux emplacements et garder les colonnes et champs de coordonnées. Vérifier une ligne avec une fonction seule et une autre avec un e-mail seul dans les deux formats d’export.  
`backend/app/Services/Exports/FollowUpExport.php:119, 128` · `backend/app/Services/Evaluations/RecruiterService.php:77` · `backend/tests/Feature/FollowUps/FollowUpExportTest.php:61`

### 8. Mineure — La confirmation promet une suppression que le serveur ne fait pas

**Bug antérieur confirmé par lecture du code. À corriger, touche à l’information donnée sur la conservation.** Ouvrir « Annuler ce passage ». La confirmation indique que le passage et l’évaluation seront supprimés. Le service enregistre une annulation logique et conserve les données, conformément à RG-PAS-07. Le recruteur peut croire ses commentaires effacés après avoir confirmé.

**Correction minimale.** Dire que le passage sera annulé et exclu des statistiques. En rouvrant un passage en mode « Modifier l’évaluation », son bandeau mentionne aussi une « session », notion retirée par PC-01. Remplacer ce mot par « événement ».  
`frontend/src/pages/CompanyInterviewPage.tsx:612, 754` · `backend/app/Services/Passages/PassageService.php:178`

### 9. Mineure — Les anciennes traces d’évaluation peuvent encore afficher « Retenu »

**Affichage confirmé dans Chromium sur une trace fictive. Rare et sans impact sur les données ni les droits.** Une trace `evaluation.updated` de l’ancienne version peut contenir `outcome: "Retenu"` ou `"Non retenu"`. L’écran d’audit affiche ces libellés. Le code des nouveaux exports restitue aussi les valeurs conservées. L’impact dépend de l’existence de traces antérieures.

**Correction minimale.** Appliquer le nouveau libellé à la présentation du seul champ `outcome` de ces traces si l’exigence « partout » couvre l’historique. Garder la valeur d’origine dans le journal.  
`backend/app/Services/Evaluations/EvaluationService.php:275` · `frontend/src/pages/AuditLogPage.tsx:38, 66` · `backend/app/Services/Exports/AuditLogExport.php:61`

### 10. Mineure — Le focus revient au document après un clic à côté du menu

**Bug confirmé dans Chromium. Rare et sans impact sur les données ni les droits.** Ouvrir « Autres actions » au clavier, puis cliquer sur le titre « Décision ». Le menu disparaît et le focus revient sur `body`. Échap et « Garder le passage » rendent le focus au bouton. Le retour au clavier après le clic à côté repart du document.

**Correction minimale.** Rendre le focus au déclencheur quand le clic extérieur n’a pas focalisé un autre contrôle. Vérifier les deux types de clic extérieur et la destination de Tab.  
`frontend/src/pages/CompanyInterviewPage.tsx:823, 833` · `frontend/src/companies/evaluation.test.tsx:247`

## Couverture des tests

- **Refus replié.** Les cas de `evaluation.test.tsx:216` utilisent chacun un seul refus et `toBeVisible()` sous jsdom. Ils passent même si le message est hors de la fenêtre ou si une deuxième erreur reste cachée. Vérifier dans Chromium la position du message et deux refus successifs.
- **Récapitulatif retiré.** Les assertions sur le récapitulatif sont devenues sans objet. `noHiddenOpportunity()` vérifie l’absence de radio cochée après le retour à « À l’étude » sans vérifier que le groupe est revenu. Le test peut réussir dans ce scénario si le groupe reste caché. Vérifier la présence du groupe puis l’absence de sélection à l’intérieur. `frontend/src/companies/evaluation.test.tsx:157`.
- **Persistance des détails.** Le test unitaire contrôle le nombre de requêtes et le repli dans la même page. Dans le parcours E2E adapté, l’étape 3 choisit un niveau avant « Terminer » et l’étape 4 rouvre la grille sans relire ce niveau. Vérifier sa valeur après rechargement à partir de la réponse du serveur. `frontend/src/companies/evaluation.test.tsx:175` · `frontend/e2e/parcours-entreprise.spec.ts:78, 92`.
- **Concurrence sur les recruteurs.** Le test de concurrence du dépôt utilise une adresse e-mail. Le test sans e-mail du dépôt effectue les deux ajouts séquentiellement. Les deux tests peuvent réussir si le cas concurrent sans e-mail régresse. Paramétrer le test à deux connexions pour les deux modes. `backend/tests/Feature/Evaluations/EvaluationConcurrencyTest.php:357` · `backend/tests/Feature/Evaluations/EvaluationTest.php:646`.

## Contrôles et résultats

- **Frontend.** `npm.cmd run lint` et `npm.cmd exec -- tsc -b` réussis. `npm.cmd exec -- vitest run --maxWorkers=2` réussi, **618 tests dans 33 fichiers**. `npm.cmd run build` réussi, avec un avertissement Vite pour des fichiers JavaScript minifiés dépassant 500 kB.
- **Analyse PHP.** PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`) réussi, **0 erreur**. Pint (`--test` sur le diff PHP et la migration non suivie) réussi, **23 fichiers**.
- **Laravel.** `php artisan test tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Exports tests/Feature/Stats` via Docker Compose et `jobdating_test` sous MySQL 8.0. **171 tests réussis, 2 133 assertions**, en 1 265,82 s. Les suites complémentaires `LearnerPassagesTest.php` et `MyPassagesListTest.php` ont réussi (**18 tests, 248 assertions**, en 26,73 s), dont la vérification des réponses complètes côté apprenant après sauvegarde d’une évaluation. Une copie temporaire du test de concurrence adaptée au cas sans e-mail a réussi (**1 test, 4 assertions**, en 18,04 s) avec deux connexions et un seul recruteur enregistré.
- **Migration.** Cycle `up → down → up` dans deux instances MySQL temporaires, **8.0.46 et 8.4.13**, avec uniquement des données fictives. PHPUnit a exécuté **1 test et 9 assertions par version**. Les assertions valident le constat 3 et la conservation de l’identifiant, de la relation et du recruteur complet présent avant l’aller.
- **Chromium et données fictives.** Application compilée, requêtes interceptées localement. À 375, 820 et 1 280 px, une étiquette acceptée pendant le repli donne un seul `PATCH` et revient cochée après rechargement et réouverture des détails. Les décisions restent visibles au défilement avec des libellés courts, y compris après un `422` et une relecture `503`, où les choix restent désactivés pendant la resynchronisation. Menu actionnable aux trois largeurs, retour du focus avec Échap et confirmation requise. Le formulaire de recruteur affiche les erreurs réseau, `422`, `409` et `503` en gardant la saisie. La grille réessaie après un échec réseau. Une réponse `401` renvoie à la connexion depuis la grille, le formulaire et l’annulation. Une annulation refusée par `409` suivie d’une relecture du passage fermé rend la grille non modifiable.
- **Vérification statique.** `git diff --check develop` réussi. Aucun contrôle sur téléphone physique, aucune suite E2E ni test de charge lancé. Les essais navigateur utilisent une surface visible de `382 px` pour simuler l’espace restant avec le clavier.

Le diff conserve les valeurs d’API et de filtre `retenu`, `non_retenu`, `retenus` ainsi que les calculs des agrégats. Le serveur borne les options à l’entreprise, vérifie l’appartenance du recruteur choisi et refuse les écritures après le jour J. La lecture des passages de l’apprenant passe par une projection dédiée.

## Verdict

**À reprendre.** Corriger la perte de saisie, la visibilité des refus, les effets d’un retour de migration et les blocages de l’écran avant la fusion.
