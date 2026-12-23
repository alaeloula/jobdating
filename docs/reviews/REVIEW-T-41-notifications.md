# Revue du code T-41 — notifications internes

**Date** 22 décembre 2026 · **Branche** `feature/T-41-notifications` (changements non commités) · **Base** `develop` à `80b9e23`

Le diff avec `develop` et les nouveaux fichiers T-41 ont été comparés à la fiche de tâche, au plan v1.1, aux décisions du 16 et du 22 décembre, à l’entrée T-41 de PROGRESS et au CDC § 3.2, NOTIF-01, RG-NOT-01 à 03 et PC-12. L’événement est prévu en janvier 2027.

## Constats

1. **Majeur — Le message peut atteindre des personnes ajoutées après son envoi. Bug reproduit sur MySQL.**  
   [NotificationSender.php, enregistrement de l’envoi](../../backend/app/Services/Notifications/NotificationSender.php#L59) · [NotificationSender.php, remise](../../backend/app/Services/Notifications/NotificationSender.php#L98) · [Migration, lien vers l’événement](../../backend/database/migrations/2026_12_22_100000_create_notifications_tables.php#L27)  
   Mettre la tâche en attente, envoyer aux trois apprenants inscrits, réinscrire un apprenant retiré, puis exécuter la tâche. Quatre comptes reçoivent le message. Le service conserve le nombre initial dans l’audit et reconstruit la liste au moment de la remise. Un rejeu après une remise partielle peut ainsi ajouter des personnes. Si l’administrateur retire le statut courant d’un événement supprimable et le supprime avant la remise, l’envoi passe à « envoyé » avec zéro destinataire. Ce cas a également été reproduit.  
   **Impact et classement.** Données et périmètre de diffusion, à corriger. Un participant peut recevoir un message qui ne lui était pas destiné. Une disparition de la cible peut passer pour un envoi réussi.  
   **Correctif minimal.** Mémoriser les identifiants éligibles dans la transaction d’envoi et faire rejouer la tâche sur cette liste. Écarter les comptes devenus inéligibles avant la remise sans étendre la liste. Exposer un état explicite si la cible est perdue ou si aucune remise n’est possible. Tester l’ajout, le retrait et la désactivation avant la remise ainsi que le rejeu après une remise partielle.

2. **Majeur — Un brouillon rouvert peut être envoyé à une autre édition. Bug reproduit dans Chromium.**  
   [Compose.tsx, construction de la cible](../../frontend/src/notifications/Compose.tsx#L55) · [Compose.tsx, confirmation](../../frontend/src/notifications/Compose.tsx#L122) · [NotificationsPage.tsx, état du brouillon](../../frontend/src/pages/NotificationsPage.tsx#L27) · [api.ts, relecture des options](../../frontend/src/notifications/api.ts#L133)  
   Choisir les apprenants inscrits à l’édition A, saisir le texte et fermer le formulaire. Passer à l’édition B, rouvrir le brouillon et attendre les nouvelles options. La cible reste sélectionnée. La confirmation ne donne pas le nom de l’édition et le POST vise B. Le serveur accepte puisque B est devenue courante.  
   **Impact et classement.** Données et périmètre de diffusion, à corriger. Une consigne écrite pour A peut atteindre tous les inscrits à B.  
   **Correctif minimal.** Garder l’identifiant de l’édition dans le brouillon dès le choix de la cible. Si les options changent, demander une nouvelle sélection en conservant le texte. Afficher le nom de l’édition sur la confirmation.

3. **Majeur — Une réponse perdue peut rester sans issue dès que la cible change. Deux bugs reproduits.**  
   [Compose.tsx, recomptage](../../frontend/src/notifications/Compose.tsx#L63) · [Compose.tsx, traitement de l’envoi](../../frontend/src/notifications/Compose.tsx#L91) · [NotificationSender.php, comparaison de la tentative](../../backend/app/Services/Notifications/NotificationSender.php#L173) · [Migration, lien vers l’événement](../../backend/database/migrations/2026_12_22_100000_create_notifications_tables.php#L27)  
   Après la perte simulée de la réponse au POST, fermer puis rouvrir le formulaire lorsque la cible ne compte plus de destinataires. Dans Chromium, le recomptage bloque la reprise avant le POST qui pourrait retrouver la tentative. Côté API, après un envoi accepté pour un événement ensuite supprimé, renvoyer le corps strictement identique avec le même identifiant. Le test MySQL reçoit un 409 `attempt_conflict` au lieu du 200 avec l’identifiant initial, car la clé étrangère a remis `event_id` à `NULL`.  
   **Impact et classement.** Données, à corriger. L’expéditeur peut rester dans le doute sur le premier envoi et recommencer avec une nouvelle tentative. Aucun doublon automatique n’a été observé.  
   **Correctif minimal.** Garder la charge utile et l’identifiant de la tentative au résultat inconnu jusqu’à sa résolution, y compris après fermeture du formulaire. Permettre de vérifier ou de rejouer cette tentative sans recomptage préalable. Comparer les tentatives à partir de la cible d’origine, conservée indépendamment de la clé étrangère.

4. **Majeur — L’entreprise voit « Message envoyé » même si la remise échoue ensuite. Bug confirmé par le flux du code.**  
   [NotificationController.php, réponse d’enregistrement](../../backend/app/Http/Controllers/NotificationController.php#L74) · [DeliverNotification.php, échec définitif](../../backend/app/Jobs/DeliverNotification.php#L33) · [NotificationsPage.tsx, confirmation](../../frontend/src/pages/NotificationsPage.tsx#L64) · [routes/api.php, accès à l’historique](../../backend/routes/api.php#L324)  
   Faire accepter le message d’une entreprise puis laisser échouer la tâche à chacune de ses tentatives. L’écran a déjà annoncé l’envoi. L’entreprise ne peut pas consulter l’état de sa propre remise, et l’historique de l’administration et de la CME exclut ces messages. Pour un envoi CME ou administration, la confirmation annonce en outre le nombre issu du recomptage préalable, alors que le résultat de la tâche est encore inconnu.  
   **Impact et classement.** Données, à corriger. Une demande à la CME peut passer inaperçue alors que l’entreprise la croit distribuée.  
   **Correctif minimal.** Afficher « Envoi en cours » après acceptation et utiliser l’identifiant renvoyé pour permettre à l’expéditeur de voir l’état de son propre envoi et le nombre effectivement remis. Garder le périmètre convenu de l’historique partagé.

5. **Mineur — Une réponse de l’historique peut effacer un compteur plus récent. Bug reproduit dans Chromium.**  
   [api.ts, écriture du compteur depuis la liste](../../frontend/src/notifications/api.ts#L83) · [AppLayout.tsx, badge](../../frontend/src/layout/AppLayout.tsx#L134)  
   Ouvrir les notifications pendant une arrivée. Retarder la réponse de la liste qui contient l’ancien total de zéro et laisser la requête du compteur rendre une non lue. Quand la liste ancienne arrive, elle écrase le total et le badge disparaît jusqu’à une nouvelle lecture. Une page d’historique chargée plus tard écrit également dans ce cache.  
   **Impact et classement.** Rare et sans impact sur les données ou les droits. Le signal visuel est erroné pendant le croisement des réponses, ce qui peut retarder la découverte du message.  
   **Correctif minimal.** Donner à la requête du compteur la responsabilité de son cache. Après un marquage, conserver l’invalidation ciblée. Tester l’ordre inverse des deux réponses avec des valeurs différentes.

6. **Mineur — Le focus tombe sur la page après un marquage ou une relance réussie. Bug reproduit dans Chromium.**  
   [NotificationsPage.tsx, actions de lecture](../../frontend/src/pages/NotificationsPage.tsx#L90) · [NotificationsPage.tsx, bouton d’une carte](../../frontend/src/pages/NotificationsPage.tsx#L167) · [Compose.tsx, relance des options](../../frontend/src/notifications/Compose.tsx#L177)  
   Activer « Marquer comme lue » avec Entrée. Le bouton disparaît et `document.activeElement` revient à `BODY`. Même résultat après « Réessayer » au clavier si le chargement des options réussit dans la fenêtre d’envoi.  
   **Impact et classement.** Le marquage individuel au clavier est un parcours courant, à corriger. Le cas de relance est rare et sans impact sur les données ou les droits. Le lecteur d’écran peut perdre le point de reprise.  
   **Correctif minimal.** Rendre le focus à la carte après le marquage et au sélecteur après le retour des options. Vérifier aussi le bouton global quand la dernière notification est marquée comme lue.

7. **Mineur — Les tests de reprise laisseraient passer une régression de la mise en file. Lacune confirmée par lecture.**  
   [NotificationTest.php, reprise simulée](../../backend/tests/Feature/Notifications/NotificationTest.php#L260) · [NotificationConcurrencyTest.php, transaction externe](../../backend/tests/Feature/Notifications/NotificationConcurrencyTest.php#L42) · [phpunit.xml, file synchrone](../../backend/phpunit.xml#L33)  
   Si la tâche passe après la validation de la transaction, le faux de file vérifie encore qu’elle a été demandée. L’essai de concurrence utilise la file synchrone et une transaction externe. Les appels directs à `handle()` et `failed()` n’exercent pas les cinq tentatives du processus de traitement. Le contrôle complémentaire avec la file en base confirme l’atomicité du code actuel.  
   **Impact et classement.** Rare et sans impact constaté sur le code livré. Une régression pourrait laisser un message sans tâche après un arrêt.  
   **Correctif minimal.** Conserver un test avec la file en base qui vérifie que la tâche et le message apparaissent dans la même transaction et disparaissent tous deux sur annulation. Tester le passage en échec et le rejeu avec le mécanisme de file.

8. **Mineur — Le scénario de charge peut afficher zéro erreur malgré une annonce absente ou en double. Défaut confirmé par lecture.**  
   [charge.mjs, comptage des erreurs](../../loadtest/charge.mjs#L69) · [charge.mjs, double envoi et vérification](../../loadtest/charge.mjs#L229) · [charge.mjs, pointe et rapport](../../loadtest/charge.mjs#L318)  
   Le scénario ne compare pas les deux réponses d’envoi. La vérification affiche les états et totaux de la première page et ne vérifie qu’une cloche. Une remise manquante, un 4xx sur l’envoi ou deux envois distincts peuvent laisser le compteur d’erreurs à zéro. Pendant la pointe, seuls les membres de l’équipe déclenchent la cloche. Dans le scénario d’arrivée, le dernier appel peut terminer après l’impression du rapport.  
   **Impact et classement.** Risque pour la recette de janvier, à corriger. Ces mesures peuvent sous-estimer la charge de pointe ou donner une assurance excessive sur la remise. Aucun échec de charge n’a été mesuré pendant cette revue.  
   **Correctif minimal.** Attendre les lectures prises en compte par le rapport. Vérifier le même identifiant sur les deux réponses et l’état final de cet envoi dans un délai borné. Déclarer un écart de remise comme une erreur et inclure les cloches des participants dans la pointe.

## Points vérifiés sans remarque

- Les quatre routes de lecture et de marquage exigent une session. Liste, compteur et marquage sont filtrés par identifiant du compte. Le marquage individuel d’une notification d’un autre compte renvoie 404. La borne de « Tout marquer comme lu » laisse non lu un message arrivé ensuite. L’historique paginé par identifiant reste stable lors d’une arrivée ordinaire.
- Le précomptage et l’envoi exigent la permission d’envoi et un rôle administrateur, CME ou entreprise. Une entreprise ne peut précompter ni envoyer vers une autre cible que la CME. Direction et apprenant ne peuvent pas envoyer. Options et historique partagé sont réservés à l’administration et à la CME, avec exclusion des envois d’entreprise dans l’historique. Le visiteur est refusé sur les huit routes.
- À état constant, les cibles écartent l’expéditeur, les comptes désactivés ou supprimés, les apprenants retirés et les inscrits à une autre édition pour une cible événementielle. Les comptes invités qui n’ont pas encore été activés reçoivent leur message. La cible « apprenants inscrits » exclut les entreprises. Une sélection périmée est refusée quand le serveur constate que l’édition n’est plus courante. Une fois l’envoi accepté, la désignation d’une autre édition ne déplace pas à elle seule une tâche qui garde l’identifiant initial. L’historique reçu est conservé après la suppression de l’événement.
- L’unicité des tentatives et des destinataires tient dans les tests séquentiels, le test à deux connexions et le rejeu simulé. Modifier un envoi après une réponse perdue provoque un conflit qui exige une nouvelle confirmation dans le cas nominal. La saisie du titre, du message, du type et de la cible est contrôlée côté serveur.
- L’audit conserve l’auteur et les métadonnées utiles, sans titre ni corps. Les notifications montrent « Administration », « Équipe CME » ou le nom de l’entreprise. Le test PC-12 enregistre puis termine un entretien évalué sans créer de notification.
- La cloche utilise une requête indexée par compte et état de lecture, avec une échéance de 60 s par écran visible. Les tests couvrent les cinq rôles, le seuil « 99+ », l’absence de chiffre en cas d’échec et le report pendant une saisie. L’écran d’entretien ne reçoit aucune fenêtre liée à la cloche. La purge de cache et le contrôle de session protègent le changement de compte dans le parcours de connexion et déconnexion, vérifié par lecture du flux partagé.
- L’écran distingue chargement, vide, panne et reprise, en conservant les pages déjà chargées. Dans Chromium, un précomptage en 401 renvoie vers la connexion et un 403 vers l’accueil du rôle. Après un 409 d’événement ou un 422 de validation, corriger la cible efface l’erreur et permet un nouvel envoi. À l’ouverture du formulaire, le champ de titre prend le focus. La confirmation place le focus sur son en-tête et Échap rend le focus au bouton d’ouverture. La fermeture conserve le texte.

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Notifications tests/Feature/Authorization tests/Feature/Audit`, avec paramètres de test explicites, sur `jobdating_test` | **223 réussis, 649 assertions**, dont les 21 tests Notifications. 150,44 s. |
| Contrôles PHPUnit temporaires hors dépôt, sur la même base de test après la suite précédente | **4 contrôles, 1 réussi et 3 échecs qui reproduisent les constats.** L’annulation de la transaction avec la file en base a réussi. L’inscription tardive entraîne 4 remises au lieu de 3. La suppression avant la remise donne l’état `sent` avec 0 remise. Le rejeu identique après suppression renvoie 409 au lieu de 200. |
| `vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/` | Réussi, aucune erreur. |
| `vendor/bin/pint --test` sur les fichiers PHP modifiés et ajoutés | Réussi, 15 fichiers. |
| `npm run lint` et `npx --no-install tsc -b` | Réussis, codes de sortie 0. |
| `npx --no-install vitest run --maxWorkers=2` | **32 fichiers, 593 tests réussis**, dont 24 notifications. |
| `npm run build` | Réussi. Vite signale un fichier JavaScript de 1 009,74 ko minifié, au-dessus du seuil d’avertissement de 500 ko. |
| Chromium sans serveur, fichiers compilés et requêtes interceptées, données fictives | Aucun débordement horizontal observé à 375, 820 et 1 280 px. Contrôles de clavier, reprise après 409 et 422, redirections 401 et 403. Reproductions des constats 2, 3, 5 et 6. |
| `git diff develop --check` | Réussi. |

La suite backend complète, les E2E et la charge n’ont pas été lancés. Le navigateur a utilisé une API simulée. Aucun lecteur d’écran dédié ni entretien réel n’a été testé pendant cette revue. Les chiffres de charge dans PROGRESS proviennent des essais déjà consignés par l’équipe.

## Verdict

**À reprendre.** Le périmètre de diffusion doit rester celui validé à l’envoi. Il faut également protéger l’édition choisie dans le brouillon et fiabiliser la reprise et l’affichage de l’état de remise avant fusion.
