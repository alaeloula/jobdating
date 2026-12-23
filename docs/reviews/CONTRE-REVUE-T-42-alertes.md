# Contre-revue n° 1 du code T-42 — alertes et rappels de suivi

**Date** 23 décembre 2026 · **Branche** `feature/T-42-alertes` · **Base** `develop` (`bbb5a51`) · **HEAD** `bbb5a51`
**Tâche** JD-34 · **Événement** janvier 2027

Diff de travail et fichiers non suivis de T-42, comparés à la [première revue](REVIEW-T-42-alertes.md) et aux [corrections annoncées](../PROGRESS.md). Les décisions du 23 décembre, dont les 30 minutes de rattrapage et le refus avant le premier passage, ainsi que les points E-01 à E-28 restent acquis. [Fiche T-42](../tasks/CURRENT_TASK.md) · [Décisions](../DECISIONS.md) · [Contrat des rappels](../tasks/PLAN-T-44.md)

## Vérification des sept corrections

| Constat initial | Statut | Preuve |
| --- | --- | --- |
| 1. Envoi manuel en double après rechargement | **Partiel** | Dans Chromium, après une réponse perdue, le même compte renvoie le même identifiant sans nouvel aperçu. Le banc compte un message pour deux demandes. La reprise fonctionne encore après une fermeture de la modale, un passage de l’audience à zéro et un `401` suivi d’une reconnexion. Un autre compte n’a pas accès à la tentative. La reprise dépend encore de l’accès au stockage et du chargement de la page (constats 1 et 2). |
| 2. Retour destructeur de la migration | **Corrigé** | `AlertMigrationTest.php:30` conserve le message T-41 sur `up → down → up`. Avec un rappel, une alerte d’équipe ou un envoi ciblé T-42, le `down` lève l’erreur prévue avant le DDL. Le banc MySQL 8.0 et 8.4 vérifie aussi les lignes de réception et la référence au créneau. |
| 3. Ciblage accessible après retrait de `dashboard.global` | **Corrigé** | `AlertAccessTest.php:67` retire le droit à une CME qui peut toujours envoyer des notifications ordinaires. Le comptage et l’envoi vers les apprenants d’une liste d’alerte répondent `403`. Le contrôle commun est dans `NotificationSender.php:192–200`. |
| 4. Événement ou seuil différent de l’aperçu | **Corrigé** | L’aperçu et le `POST` transportent `event_id` et `below`. `AlertCheckTest.php:196` vérifie le refus `409 alert_changed` quand ces valeurs changent et le retour du message préexistant au rejeu. Vitest vérifie les nouveaux nombres et la nouvelle confirmation après un refus. |
| 5. Envoi automatique après la limite | **Partiel** | `AlertCheckTest.php:217` accepte 18 h 30 et refuse dès 18 h 31. Le test à la ligne 239 couvre l’attente du verrou des envois. Le banc vérifie également le créneau unique à 23 h. L’attente du verrou de l’événement intervient encore après la lecture de l’heure (constat 3). |
| 6. Envoi manuel avant le premier passage | **Corrigé** | `AlertCheckTest.php:188` vérifie `409 alert_not_started` pour les deux routes et l’absence de message. Dans `AlertChecker.php:75–93`, le rejeu cherche d’abord un message déjà parti. |
| 7. Lien vers la liste d’une autre édition | **Partiel** | Dans Chromium, le lien transporte `evenement=7`, la liste de l’événement courant est masquée et « Voir l’événement courant » permet de sortir de l’écran. Le bouton d’envoi reste accessible depuis le lien ancien (constat 4). |

## Constats de contre-revue

### 1. Majeure — Stockage refusé, un rechargement peut encore doubler l’envoi

**Confirmé dans Chromium avec API fictive. Rare et touche aux messages, à corriger.** Bloquer `sessionStorage`. Confirmer l’envoi, laisser le banc l’enregistrer et couper la réponse. Recharger puis confirmer le même envoi. Le banc reçoit deux identifiants distincts et enregistre deux messages. `keepAttempt` masque l’échec d’écriture et la requête part. L’identifiant gardé en mémoire disparaît au rechargement.

**Correction minimale.** Vérifier que la tentative a été enregistrée avant le premier `POST`. Si l’écriture échoue, afficher la raison et laisser l’utilisateur réessayer avant tout envoi. Ajouter un test avec un stockage qui refuse l’écriture. `frontend/src/alerts/api.ts:218–224` · `frontend/src/pages/AlertsPage.tsx:54–57` · `frontend/src/alerts/NotifyDialog.tsx:66–78`

### 2. Moyenne — La reprise reste bloquée si le chargement des alertes échoue

**Confirmé dans Chromium avec API fictive. Touche à la confirmation des messages envoyés, à corriger.** Après un envoi enregistré dont la réponse se perd, recharger avec `GET /alerts` en `503`. « Reprendre cet envoi » s’affiche. Un clic fait disparaître le bouton, sans ouvrir la modale ni lancer de requête. La modale s’ouvre uniquement après une lecture réussie de la page. Un compte habilité reste donc sans moyen de vérifier l’envoi tant que cette lecture échoue.

**Correction minimale.** Monter `NotifyDialog` dès qu’il existe une tentative à reprendre. Laisser le résultat de `/alerts` gouverner l’ouverture d’un nouvel envoi. Tester un `503` sur la page et un `200` de rejeu dans la même navigation. `frontend/src/pages/AlertsPage.tsx:128–135` · `frontend/src/pages/AlertsPage.tsx:195–202`

### 3. Moyenne — Le verrou de l’événement peut faire dépasser la limite de rattrapage

**Confirmé avec deux connexions MySQL locales. Rare et touche aux messages, à corriger.** À 18 h 29, une connexion conserve un verrou exclusif sur l’événement courant. La commande prend le verrou des envois puis attend celui de l’événement, ce que le banc constate dans InnoDB. Avancer l’horloge de test à 18 h 31 et libérer le verrou. Le service écrit un message daté de 18 h 29 dans son texte et enregistre le créneau de 18 h comme `sent`. La limite convenue était 18 h 30.

**Correction minimale.** Relire l’heure et recalculer le créneau après acquisition du verrou sur l’événement. Appliquer les vérifications de jour et d’unicité au créneau ainsi obtenu. Garder l’ordre des verrous envois puis événement. `backend/app/Services/Alerts/AlertChecker.php:37–52` · `backend/app/Services/Alerts/AlertChecker.php:137–151` · `backend/app/Services/Events/EventService.php:76,223`

### 4. Moyenne — Depuis une ancienne alerte, le bouton permet d’envoyer pour l’édition courante

**Confirmé dans Chromium avec API fictive. Touche au contexte du message envoyé, à corriger.** Le jour de l’édition B, suivre « Voir la liste » dans une notification de l’édition A. La page nomme B dans son en-tête et affiche l’avertissement sur A. Elle propose encore « Vérifier et prévenir l’équipe ». Le dialogue donne le nombre et le seuil, sans le nom de l’édition. En confirmant depuis cet écran, la demande part avec l’identifiant de B. Le banc enregistre la notification pour B sans que l’utilisateur ait cliqué sur « Voir l’événement courant ».

**Correction minimale.** Masquer le bouton de nouvel envoi quand `other` est vrai. Garder la reprise d’une tentative existante accessible. Tester le clic sur le lien historique puis le retour explicite vers l’édition courante. `frontend/src/pages/AlertsPage.tsx:65–67,113–117,147–151` · `frontend/src/alerts/NotifyDialog.tsx:103–119`

### 5. Mineure — Une tentative locale invalide peut bloquer le bouton d’envoi

**Comportement confirmé avec un état local injecté. Rare, sans impact sur les données ni les droits, à reporter.** Enregistrer dans `sessionStorage` un JSON lisible dont `id` est une chaîne invalide et les deux autres champs sont des entiers. La page le charge et masque le nouvel envoi. Sur un `422` de validation, le dialogue conserve la tentative et propose indéfiniment de la reprendre. Le banc a injecté cette valeur. La création d’un identifiant invalide par le parcours normal reste hypothétique.

**Correction minimale.** Vérifier l’UUID et les bornes minimales d’`event_id` et de `below` lors de la lecture. Traiter une entrée invalide comme illisible, avec un test qui utilise un JSON valide et un identifiant invalide. Garder la tentative en cas d’erreur de transport ou de session. `frontend/src/alerts/api.ts:209–215` · `frontend/src/alerts/NotifyDialog.tsx:76–81` · `backend/app/Http/Controllers/AlertController.php:39–44`

## Contrôles lancés

- **Laravel dans Docker Compose.** `php artisan test tests/Feature/Alerts tests/Feature/Notifications tests/Feature/FollowUps/FollowUpReminderTest.php`, sur `jobdating_test` avec `APP_ENV=testing`. **79 tests réussis, 673 assertions**, en 323,97 s. Les tests de concurrence de cette suite et le cycle de migration passent.
- **Banc Laravel temporaire.** **2 tests réussis, 10 assertions**, en 36,10 s. Le premier constate l’envoi tardif décrit au constat 3. Le second vérifie `start_hour = end_hour = 23` avec une fréquence de 1 heure. Aucun créneau à 22 h 59, créneau de 23 h traité à 23 h et rattrapable à 23 h 30, expiré à 23 h 31.
- **Migration sur deux instances MySQL locales temporaires.** **1 test réussi, 9 assertions par version**, sur 8.0.46 et 8.4.13. Le cycle conserve le message T-41 et sa réception, puis le refus conserve les messages, réceptions et le créneau après des envois T-42. Sous 8.4.13, en retirant la garde de la migration sur une copie du fichier, **1 test échoue, 6 assertions**. Le retour s’exécute alors que le test attend le refus.
- **PHPStan et Pint.** `vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`, zéro erreur. `pint --test` réussi sur **33 fichiers PHP** du diff, dont les nouveaux fichiers.
- **Frontend.** `npm run lint`, `tsc -b` et `npm run build` réussis. Vitest avec `--maxWorkers=2`, **666 tests réussis dans 34 fichiers**, en 160,05 s. Vite avertit qu’un fichier JavaScript minifié dépasse 500 kB.
- **Chromium, application compilée et API fictive.** Rechargement et fermeture du dialogue après réponse perdue, aperçu tombé à zéro, changement de compte, `401` à la reprise, deux onglets, stockage refusé, page en `503`, entrée locale invalide et lien historique. Dans le scénario à deux onglets, le second onglet ouvert indépendamment n’affiche pas la reprise du premier. Dans le premier, deux requêtes avec le même identifiant produisent un message fictif.
- **Copies temporaires du frontend.** **5 tests réussis** sur les copies témoins. Sans persistance, deux tests de rechargement échouent. Sans clé par compte, le test d’isolation échoue. En relançant l’aperçu pendant une reprise, les deux tests de rechargement échouent également. Sans la détection de l’autre événement ou sans `evenement` dans le lien, le test ciblé échoue dans chaque copie.
- **Copies temporaires du backend.** Retraits cumulés du contrôle `dashboard.global`, du contrôle de contexte, de la règle de démarrage et de la borne de rattrapage, avec lecture de l’heure déplacée avant le verrou des envois. **5 tests en échec, 9 assertions**. Quatre échouent sur les résultats attendus (`403`, deux `409`, absence d’envoi tardif). Le dernier atteint le chemin d’envoi et lève une erreur dans le mock partiel avant l’assertion. Un banc sans mock du service isole ensuite le seul déplacement de la lecture de l’heure. **1 test, 2 assertions** par version, réussi sur le code courant, en échec sur la copie qui enregistre un créneau et un message à 18 h 45.
- **Diff.** `git diff --check develop` réussi. Git signale la conversion de fin de ligne de `docs/PROGRESS.md`. Contrôles limités aux suites et aux bancs ci-dessus. La campagne E2E et les tests de charge sont hors périmètre.

## Verdict

**À reprendre.** Sécuriser la persistance et l’accès à la reprise de l’envoi, calculer l’heure après le verrou de l’événement, puis fermer l’action de nouvel envoi depuis une alerte d’une ancienne édition.
