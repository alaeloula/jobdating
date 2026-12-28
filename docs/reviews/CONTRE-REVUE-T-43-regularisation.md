# Contre-revue n° 1 du code T-43 — régularisation d'un passage

**Date** 28 décembre 2026 · **Branche** `feature/T-43-regularisation` · **Base et HEAD** `c69203e`

**Tâche** JD-35 · **Événement** janvier 2027. Revue du diff et des fichiers non suivis de T-43. Le changement de cookie de la PR 49 est hors périmètre. Les décisions validées sont appliquées, dont l’instant technique conservé pour une heure inconnue et le rejeu d’une sauvegarde déjà partie avant une annulation incertaine. Le constat 8 de la première revue est reporté en E-32. [Première revue](REVIEW-T-43-regularisation.md) · [Corrections annoncées](../PROGRESS.md) · [Plan T-43](../tasks/PLAN-T-43.md) · [E-32](../ERREURS_A_CORRIGER.md)

## Vérification des sept corrections

| Constat de la première revue | Statut | Preuve |
| --- | --- | --- |
| 1. Annulation destinée au mauvais apprenant | **Corrigé** | Dans Chromium, une entreprise ouvre la confirmation pour A. À la reconnexion, la lecture affiche B et ferme la confirmation. Zéro POST d’annulation. Le test échoue si on retire cette fermeture. |
| 2. Création en double après une réponse perdue et un rechargement | **Partiel** | Avec le stockage disponible, Chromium rejoue le même UUID et compte un seul passage. Après un succès, une deuxième rencontre identique confirmée utilise un nouvel UUID. Laravel renvoie `409` au rejeu d’une création réaffectée. Le stockage refusé, un succès incomplet, une expiration de session, une autre création ou un changement de compte compromettent encore la reprise. Un effacement refusé peut empêcher une deuxième rencontre légitime. |
| 3. Rejeu d’une sauvegarde qui montre l’évaluation du nouvel apprenant | **Corrigé** | Le contrôle de l’apprenant précède le retour du rejeu. Le test Laravel renvoie `409` pour l’ancienne fiche et détecte le retrait de cette garde. Une grille vide rend `data: null`. Les contrôleurs rendent l’évaluation chargée dans la transaction. |
| 4. Réponse de démarrage après réaffectation et filet des dix secondes | **Partiel** | Laravel garde l’apprenant d’origine dans la réponse à un démarrage relu après une réaffectation et écarte du filet les passages réaffectés. Deux sondes montrent encore un rang calculé après la transaction et des étiquettes lues dans un instantané antérieur. |
| 5. Rejeu qui défait une correction intermédiaire | **Partiel** | La fenêtre garde la date connue à son ouverture. Le banc confirme le `409` prévu lorsque la date change, mais la comparaison à la seconde laisse passer un autre aller-retour dans la même seconde. |
| 6. Grille active après une annulation incertaine et une relecture en panne | **Partiel** | Dans Chromium, les commandes de grille sont désactivées pendant le `503` et réactivées après une lecture réussie. Une rubrique encore en file part pour la première fois pendant ce blocage. |
| 7. Permissions du suivi et de la correction | **Corrigé** | Les liens suivent les permissions de création et d’évaluation. Les boutons de changement d’apprenant et d’annulation sont indépendants. Laravel permet la lecture des inscrits avec l’un des deux droits concernés et conserve les permissions propres aux écritures. Les quatre tests d’accès par rôle attendent désormais la redirection. Ils échouent si les pages de régularisation deviennent accessibles à tout compte connecté. |

## Nouveaux constats

### 1. Majeure — Une création confirmée côté serveur peut encore être dupliquée après rechargement

**Confirmé dans Chromium avec une API fictive. Rare et touche aux données, à corriger.** Avec le même compte et la même saisie, quatre situations font perdre l’UUID du passage déjà créé.

- Si l’administrateur régularise B avant de revenir à la création incertaine d’A, la tentative pour B remplace celle d’A. Le succès de B efface la clé unique. Revenir à A, ressaisir et confirmer la rencontre existante produit quatre POST, trois UUID et trois passages, dont deux pour A.
- Si le stockage refuse `setItem`, le POST part quand même. Perdre la réponse, recharger et confirmer la rencontre existante crée un second passage. Le banc compte trois POST, deux UUID et deux passages.
- Si le serveur enregistre le passage puis rend `201` avec `{}`, le formulaire efface la tentative avant de lire `created.id`. Il affiche ensuite le message de reprise. Le scénario après rechargement produit trois POST, deux UUID et deux passages. Le corps incomplet est injecté par le banc.
- Si la première réponse se perd, puis que le rejeu reçoit `401`, le formulaire efface la tentative. Quand le même compte retrouve une session, la ressaisie suivie de la confirmation produit un doublon. Le banc compte quatre POST, deux UUID et deux passages.

**Correction minimale.** Vérifier la persistance avant le premier POST. Chaque demande en attente doit garder son UUID lorsque l’administrateur traite une autre rencontre. Conserver aussi la tentative si le succès ne contient pas les champs nécessaires ou si une session expirée empêche de vérifier l’issue d’un envoi précédent. Reprendre sous le même compte. Tester les quatre séquences en comptant les passages et les UUID. `frontend/src/corrections/api.ts:86–87,116–140` · `frontend/src/pages/PassageCreatePage.tsx:109–129`

### 2. Moyenne — La reprise mélange deux comptes administrateur d’un même onglet

**Confirmé dans Chromium avec une API fictive. Rare et touche aux données, à corriger.** A crée un passage et perd la réponse. L’onglet charge ensuite l’application sous le compte B. B ressaisit la même rencontre et reprend l’UUID de A. Comme Laravel lie l’UUID au compte qui envoie la requête, B reçoit une demande de confirmation de rencontre existante. Le banc compte trois POST portant le même UUID et deux passages après confirmation. Les deux comptes ont le droit de créer.

**Correction minimale.** Lier la tentative locale à l’identifiant du compte. Présenter la reprise uniquement à son propriétaire et afficher clairement une nouvelle création si un autre administrateur saisit la même rencontre. Tester deux comptes dans le même onglet avec une tentative incertaine pendante. `frontend/src/corrections/api.ts:107–129` · `frontend/src/pages/PassageCreatePage.tsx:109–116` · `backend/app/Services/Passages/PassageCorrectionService.php:68–78`

### 3. Moyenne — Un effacement refusé peut faire disparaître une deuxième rencontre légitime

**Confirmé dans Chromium avec une API fictive. Rare et touche aux données, à corriger.** Le premier passage est confirmé, mais le stockage refuse `removeItem`. Revenir au formulaire et saisir une deuxième rencontre de même contenu rejoue l’UUID du premier passage. L’écran ouvre l’ancien passage et annonce « Passage créé ». Le banc compte deux POST, un UUID et un seul passage pour les deux rencontres voulues.

**Correction minimale.** Après un succès vérifié, tenter d’écraser la clé avec un état terminé si l’effacement échoue. Donner un moyen explicite de repartir sur une nouvelle tentative distincte quand l’identifiant précédent est déjà soldé. Tester la seconde rencontre avec effacement refusé. `frontend/src/corrections/api.ts:116–130` · `frontend/src/pages/PassageCreatePage.tsx:109–120`

### 4. Moyenne — Un aller-retour dans la même seconde laisse rejouer une ancienne correction

**Confirmé dans Laravel sur MySQL avec horloge figée. Rare et touche aux données, à corriger.** Un passage a déjà été affecté à A. A → B réussit et sa réponse se perd. Un autre administrateur fait B → A dans la même seconde. Les trois états ont la même valeur de `learner_changed_at`. Le rejeu A → B rend `200`, change le titulaire et ajoute une ligne d’audit. Le test du dépôt part d’une valeur initiale nulle, qui suffit à détecter le premier aller-retour.

**Correction minimale.** Comparer une révision d’affectation incrémentée à chaque changement sous le verrou du passage. Garder `learner_changed_at` pour la date. Tester l’aller-retour à partir d’un passage déjà réaffecté, avec les opérations dans la même seconde. `backend/app/Services/Passages/PassageCorrectionService.php:195–214` · `backend/database/migrations/2026_12_28_100000_add_admin_correction_to_passages.php:23–24` · `backend/tests/Feature/Passages/PassageCorrectionTest.php:499–515`

### 5. Moyenne — Une première sauvegarde peut partir pendant le blocage de la grille

**Confirmé dans Chromium avec une API fictive. Rare et touche aux données, à corriger.** Retenir la réponse d’une première sauvegarde, puis mettre un second choix en file. L’annulation perd sa réponse et la relecture renvoie `503`. La grille est désactivée. Rendre alors le succès de la première sauvegarde fait partir le second choix avec un nouvel UUID, avant toute relecture réussie. Il s’agit du premier envoi de cette rubrique. Le banc accepte le PATCH en simulant une annulation qui n’a pas été enregistrée.

**Correction minimale.** Suspendre l’amorçage de nouvelles requêtes de la file pendant l’annulation et sa vérification. Garder la saisie et reprendre après une lecture réussie du même apprenant. Conserver la faculté de rejouer une requête déjà partie. Tester les deux UUID de part et d’autre du blocage. `frontend/src/pages/PassageCorrectionPage.tsx:228–251,263–268,320–325` · `frontend/src/companies/useEvaluationAutosave.ts:205–226,228–252`

### 6. Moyenne — Les réponses de l’entreprise peuvent mêler deux états de l’évaluation

**Confirmé dans Laravel sur MySQL. Rare et touche aux données d’évaluation rendues, à corriger.** Deux chemins produisent une réponse incohérente.

- **Rejeu de démarrage.** Pendant une sauvegarde qui change le commentaire et ajoute un point fort, l’entreprise rejoue son démarrage. La vérification de l’inscription ouvre un instantané avant l’attente du verrou du passage, observée dans InnoDB. Après validation de l’autre transaction, la lecture verrouillante retrouve le nouveau commentaire, tandis que le chargement ordinaire des étiquettes prend l’ancien instantané. La réponse rend le nouveau commentaire avec une liste de points forts vide. La base contient bien le point fort. `backend/app/Services/Passages/PassageService.php:88–102,125–134,307–314` · `backend/app/Http/Resources/EvaluationResource.php:27–39`
- **Lecture du détail.** Le banc injecte une réaffectation de A vers B après la lecture de la ligne du passage, puis sauvegarde un commentaire pour B. Le `GET /me/passages/{id}` rend encore l’identité de A avec le commentaire de B, chargé au moment où la ressource compose la réponse. `backend/app/Services/Passages/PassageService.php:219–227` · `backend/app/Http/Controllers/MyPassageController.php:39–42` · `backend/app/Http/Resources/PassageResource.php:24–42`

**Correction minimale.** Construire l’identité et l’évaluation à partir du même état. Pour le rejeu, éviter l’instantané ouvert avant l’attente ou lire aussi les associations dans l’état courant, en vérifiant l’ordre des verrous. Pour le détail, lire le passage et son évaluation dans un même instantané. Tester les deux ordres reproduits.

### 7. Mineure — Une réponse gardée sous verrou peut afficher « Passage n° 0 »

**Confirmé dans Laravel par injection d’une réaffectation entre le retour du service et la sérialisation. Rare et sans impact sur les données ni les droits, à reporter.** Le rejeu garde la fiche de A. Une correction déplace son unique rencontre vers B après le retour du service. La ressource recompte les rencontres pour A hors de la transaction et rend `number: 0` avec la fiche d’A.

**Correction minimale.** Capturer aussi le rang avec le passage dont on rend la réponse, puis réutiliser le rang chargé dans la ressource. Étendre le test de réponse après réaffectation au numéro du passage. `backend/app/Http/Controllers/MyPassageController.php:29–36,70–72` · `backend/app/Http/Resources/PassageResource.php:30–42` · `backend/app/Services/Passages/CompanyMeetings.php:49–60`

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. Vitest avec `--maxWorkers=2` donne **719 tests réussis dans 35 fichiers**, en **208,63 s**. Vite signale un fichier JavaScript minifié supérieur à 500 kB.
- **Chromium avec application compilée et API fictive.** Vérification de la reconnexion pendant la confirmation, du rechargement après perte de réponse, d’une deuxième rencontre normale et des nouvelles reproductions 1, 2, 3 et 5. Les ressources de l’application compilée sont servies par interception dans Chromium.
- **PHPStan et Pint.** PHPStan sur `app/` avec `--memory-limit=1G --no-progress` donne zéro erreur. Pint `--test` passe sur **27 fichiers PHP** du périmètre.
- **Banc Laravel.** **3 tests réussis, 21 assertions, 12,85 s** avec données fictives sur MySQL 8.0. Il reproduit l’aller-retour à la même seconde, le rang relu après le verrou et les étiquettes anciennes après attente observée. La sonde du détail MySQL reproduit l’association de l’ancienne identité avec le nouveau commentaire, avec **1 test réussi, 5 assertions, 4,24 s**.
- **Mutations frontend.** **10 variantes temporaires détectées**, soit 15 tests ciblés en échec attendu. Elles retirent la fermeture de la confirmation, la reprise et l’effacement de l’UUID, la capture de l’affectation à l’ouverture, le blocage de la grille ou les gardes d’accès et de permissions.
- **Laravel ciblé.** La commande demandée avec `tests/Feature/Passages tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Stats` donne **237 tests réussis, 2 208 assertions, 266,16 s**, groupe lent inclus, sur MySQL 8.0 dédié. Le premier lancement donnait les mêmes assertions, avec **237 avertissements en 339,68 s** dus à l’absence d’un fichier d’environnement dans la copie de test. Un fichier vide créé uniquement dans le conteneur a supprimé ces avertissements à la relance. Les scénarios de concurrence passent. Le démarrage prend le verrou de l’évaluation après celui du passage, dans le même ordre que la sauvegarde d’évaluation.
- **Mutations Laravel.** **6 variantes temporaires détectées**, avec un échec attendu par variante. Elles retirent le contrôle de l’apprenant dans le rejeu de création ou de sauvegarde, le filtre du filet des dix secondes, la protection contre une relecture du passage après la transaction, la comparaison de la date de changement ou le droit alternatif de lire les inscrits.
- **Diff et données.** `git diff --check` réussi, avec avertissements de conversion de fins de ligne. Les suites Laravel ont tourné successivement dans une copie de travail isolée sur `jobdating_test`. Aucun `.env.testing` dans `backend/`. Campagne E2E et tests de charge hors périmètre.

## Verdict

**À reprendre.** Fiabiliser la reprise des créations et empêcher l’envoi de nouvelles sauvegardes pendant une vérification en panne. La révision d’affectation et la projection de démarrage doivent aussi résister aux opérations concurrentes.
