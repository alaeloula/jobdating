# Revue du code T-42 — alertes et rappels de suivi

**Date** 23 décembre 2026 · **Branche** `feature/T-42-alertes` · **Base** `develop` (`bbb5a51`)  
**Tâche** JD-34 · **Événement** janvier 2027

Revue du diff de travail et des fichiers non suivis du périmètre. Les règles validées le 23 décembre et les points E-01 à E-28 sont pris en compte. Le contrat des rappels se trouve dans `docs/tasks/PLAN-T-44.md`. [Fiche T-42](../tasks/CURRENT_TASK.md), [décisions](../DECISIONS.md), [CDC V2](../reference/CAHIER_DES_CHARGES_V2.md), [plan T-44, décisions 7 et 17](../tasks/PLAN-T-44.md), [avancement](../PROGRESS.md).

## Constats

### 1. Majeure — Recharger la page après une réponse perdue peut doubler une notification manuelle

**Bug confirmé dans Chromium avec API fictive. À corriger, touche aux messages envoyés.** Cliquer sur « Vérifier et prévenir l’équipe », confirmer et laisser le serveur enregistrer le message. Couper sa réponse, recharger la page puis répéter l’action. Le navigateur envoie deux identifiants différents et le banc enregistre deux messages pour la même intention. Fermer et rouvrir seulement la fenêtre modale conserve le même identifiant. Si la nouvelle prévisualisation tombe à zéro après cette fermeture, le bouton d’envoi disparaît et la tentative précédente ne peut même plus être confirmée.

**Correction minimale.** Conserver la tentative tant que son résultat est incertain, y compris après rechargement, avec un rattachement au compte et au contexte de l’envoi. Offrir une action « Reprendre cet envoi » indépendante de la prévisualisation d’un nouvel envoi. Tester le rechargement après une écriture validée dont la réponse est perdue et le cas où la liste devient vide.  
`frontend/src/pages/AlertsPage.tsx:54, 171, 178` · `frontend/src/alerts/NotifyDialog.tsx:54, 68, 100` · `backend/app/Services/Alerts/AlertChecker.php:75`

### 2. Majeure — Le retour de migration efface les notifications T-42 et laisse les rappels classés comme envoyés

**Bug de réversibilité confirmé sous MySQL 8.0.46 et 8.4.13. À corriger, touche aux données.** Partir d’un schéma T-41 contenant un message et son destinataire. Appliquer T-42, créer un rappel envoyé et une notification ciblée, puis annuler et réappliquer la migration. Le message T-41 est conservé. Les messages T-42, leurs lignes de réception et les vérifications disparaissent. Le jalon garde `notification_outcome = sent` et son horodatage, donc le service ne le reprend pas au nouvel aller. Le retour efface aussi la référence qui évite de retraiter un créneau d’alerte après réinstallation.

**Correction minimale.** Préserver les messages, les lignes de réception et les marqueurs correspondants dans la procédure de retour. Si le retour doit être réservé à un état sans envoi T-42, le refuser explicitement après le premier envoi et prévoir un chemin de restauration qui conserve ensemble messages et marqueurs.  
`backend/database/migrations/2026_12_23_100000_create_alert_tables.php:58–66` · `backend/app/Services/FollowUps/FollowUpReminderNotifier.php:34, 60` · `backend/app/Services/Alerts/AlertChecker.php:128`

### 3. Moyenne — Le retrait de l’accès aux alertes ne retire pas la prévisualisation de leur audience

**Bug de périmètre confirmé par un test Laravel isolé. À corriger, touche aux droits.** Retirer `dashboard.global` à la CME et conserver ses permissions de notification. Les routes de lecture et de prévisualisation des alertes refusent ce compte avec `403`. Le comptage des destinataires d’une liste d’alerte depuis les notifications répond toujours `200` et retourne un nombre. La même autorisation de cible est appelée à l’envoi.

**Correction minimale.** Faire appliquer le même droit de consultation au comptage et à l’envoi pour la seule cible « apprenants d’une liste d’alerte ». Conserver les permissions de notification pour les cibles ordinaires. Tester chaque retrait de droit séparément, avec un compte CME de test.  
`backend/routes/api.php:307, 333` · `backend/app/Services/Notifications/NotificationSender.php:48, 144, 192`

### 4. Moyenne — La confirmation peut porter sur un autre seuil ou événement que l’envoi

**Écart confirmé par un test Laravel et par observation du formulaire. À corriger, touche au contenu envoyé.** Ouvrir l’aperçu pour trois apprenants sous le seuil de un passage. Faire passer ce seuil à deux avant de confirmer. Le serveur crée un message « 4 apprenants avec moins de 2 passages » sans redemander de confirmation. Le dialogue affiche le seuil chargé par la page, alors que la prévisualisation renvoie seulement les deux nombres. L’envoi ne transmet que l’identifiant de tentative. Le serveur choisit de nouveau l’événement courant du jour, ce qui crée le même écart si l’ancien dialogue est validé le jour d’une autre édition devenue courante.

**Correction minimale.** Attacher à la prévisualisation l’événement et le seuil qui ont produit les nombres. Sur un premier envoi, refuser un changement de ce contexte avec une nouvelle prévisualisation. Au rejeu, rechercher d’abord la tentative déjà enregistrée.  
`frontend/src/alerts/NotifyDialog.tsx:38, 56, 85` · `frontend/src/alerts/api.ts:182–185` · `backend/app/Services/Alerts/AlertChecker.php:59–65, 75–85`

### 5. Moyenne — Le dernier créneau peut être rattrapé après l’heure de fin

**Bug confirmé par un test Laravel isolé. À corriger, touche aux messages envoyés.** Avec la plage de 8 h à 18 h et une fréquence de deux heures, redémarrer la vérification à 19 h 05 le jour J sans avoir traité le créneau de 18 h. Une notification est envoyée à 19 h 05 et le créneau de 18 h est enregistré comme traité. Le calcul compare l’heure à 20 h, alors que le critère d’acceptation exclut les envois hors plage. Le test du dépôt vérifie 20 h exactement et laisse l’intervalle entre 18 h et 20 h sans assertion.

**Correction minimale.** Borner le rattrapage à la fin de la plage tout en gardant le déclenchement prévu à l’heure de fin. Vérifier l’heure d’exécution après l’acquisition des verrous lorsque la commande a attendu. Tester le dernier créneau, le premier passage planifié après la fin et une reprise tardive.  
`backend/app/Services/Alerts/AlertSchedule.php:32–42` · `backend/app/Services/Alerts/AlertChecker.php:31, 37–43` · `backend/tests/Feature/Alerts/AlertCheckTest.php:71`

### 6. Moyenne — Le bouton peut envoyer l’alerte avant le premier passage

**Bug confirmé par un test Laravel isolé. À corriger, touche aux alertes envoyées le jour J.** Sur un événement fictif où aucun passage valable n’a commencé, l’aperçu affiche cinq apprenants sous le seuil et le déclenchement manuel crée effectivement un message. La vérification automatique applique déjà la règle validée « rien tant qu’aucun passage n’a commencé ». Le bouton lance la même vérification sans cette condition.

**Correction minimale.** Appliquer la condition de démarrage à la prévisualisation et à l’envoi manuel, après la recherche d’une tentative déjà envoyée. Afficher la raison dans le dialogue.  
`backend/app/Services/Alerts/AlertChecker.php:44–45, 59–65, 75–89`

### 7. Moyenne — « Voir la liste » peut ouvrir les apprenants d’une autre édition

**Bug confirmé dans Chromium avec données fictives. À corriger, touche à la liste présentée.** Ouvrir une notification de l’édition A après avoir basculé l’événement courant vers l’édition B. La notification transporte l’identifiant de A. Le lien l’ignore et ouvre la liste `sous_seuil` de B. L’équipe peut agir sur le mauvais groupe d’apprenants en suivant une ancienne alerte.

**Correction minimale.** Conserver l’identifiant de l’édition dans le lien et signaler l’écart si celle-ci n’est plus l’événement courant. Garder la page Alertes limitée à l’événement courant, comme prévu.  
`backend/app/Services/Notifications/NotificationInbox.php:40–41` · `frontend/src/pages/NotificationsPage.tsx:189–193` · `backend/app/Services/Alerts/AlertBoard.php:32`

## Critères d’acceptation non couverts

- **Envoi manuel.** Le double clic et la fermeture de la modale sont couverts. Ajouter le rechargement après une réponse perdue, la reprise si la liste est vide et la modification du seuil entre confirmation et envoi. Le verrou sérialise les demandes des deux membres de l’équipe. Le banc de cette revue ne vérifie pas deux confirmations indépendantes en parallèle.
- **Droits et confidentialité.** Les tests couvrent les cinq rôles, le retrait de `alerts.notify`, le refus des listes d’évaluation et les clés exactes de la réponse reçue par l’apprenant. Ajouter le retrait de `dashboard.global` pour la cible d’alerte. Les destinataires sont relus à l’envoi. Les comptes désactivés et supprimés peuvent rester dans les statistiques, avec leur état, et sont exclus de la distribution.
- **Rappels et verrous.** Les tests passent pour le rattrapage, le dernier jalon, le nombre revenu à zéro, l’absence de CME puis la reprise et l’échec d’un événement sans interrompre les autres. L’acquisition du verrou des notifications précède celle de l’événement. Dans une copie temporaire, retirer la comparaison de date dans le service laisse passer le test de concurrence du report. Le scénario retire aussi le jalon de la base. Ajouter un cas où une ancienne ligne subsiste jusqu’à sa lecture. Dans le même banc, retirer le contrôle des listes autorisées dans `NotificationSender` laisse passer le test HTTP, car le contrôleur bloque déjà ces cibles. Tester le service séparément pour vérifier cette seconde barrière. **2 tests réussis, 32 assertions** malgré ces retraits, en 30,17 s.
- **Liens et migration.** Le lien du rappel conserve l’événement et « En cours ». Ajouter un test du clic depuis une alerte d’une édition antérieure et un cycle de retour après des envois suivis de jalons marqués. Pour une base existante, l’attribution des nouvelles permissions passe par le seeder. Les tests de matrice et de réexécution du seeder ont réussi.
- **Affichage et charge.** Chromium a vérifié 375, 820 et 1 280 px avec des données fictives, le focus sur la 51e ligne, la Direction en lecture seule et une adresse inconnue. Les tests Vitest couvrent les relectures à 60 s et leur suspension pendant une saisie. La simulation de 300 apprenants mesure un poste. Les performances avec plusieurs postes simultanés et la restitution par un lecteur d’écran dédié restent à vérifier.

## Contrôles et résultats

- **Laravel.** Via Docker Compose, sur `jobdating_test` avec `APP_ENV=testing`, `php artisan test tests/Feature/Alerts tests/Feature/Notifications tests/Feature/FollowUps/FollowUpReminderTest.php tests/Feature/Authorization`. **256 tests réussis, 799 assertions**, en 348,86 s. Banc Laravel temporaire supplémentaire **5 tests, 17 assertions**, en 20,43 s. Sur 300 apprenants et 151 lignes « sans passage », le bloc prend **5 requêtes et 4,9 ms**, la page **8 requêtes et 9,9 ms** sur ce passage local.
- **Migration.** Cycle `up → down → up` avec une notification T-41 existante, des messages T-42 et des références de réception dans deux instances MySQL temporaires **8.0.46 et 8.4.13**. **1 test, 9 assertions par version**. Le cycle aboutit et reproduit la perte documentée au constat 2.
- **PHPStan et Pint.** Analyse de `app/` réussie, **0 erreur**. Pint `--test` sur **32 fichiers PHP** modifiés ou ajoutés, réussi.
- **Frontend.** `npm.cmd run lint`, `npm.cmd exec -- tsc -b`, `npm.cmd run build` réussis. Vitest avec `--maxWorkers=2`, **660 tests dans 34 fichiers**, en 190,13 s. Vite avertit qu’un fichier JavaScript minifié dépasse 500 kB.
- **Chromium.** Réponses API fictives interceptées, avec essais de réponse perdue, fermeture et rechargement, aperçu à zéro, changement d’édition dans un lien, échec réseau au premier chargement et réessai, et retour à la connexion après `401`. Les statistiques du tableau de bord restent affichées quand le bloc Alertes reçoit `403` ou `503`. Le réessai après `503` rétablit le bloc. Les scénarios `409` et `422` sont couverts par les suites ciblées. E2E et tests de charge hors des contrôles lancés.
- **Diff.** `git diff --check develop` réussi.

## Verdict

**À reprendre.** Préserver la reprise d’un envoi après rechargement, aligner les droits de ciblage sur les droits des alertes et corriger la réversibilité de la migration avant fusion.
