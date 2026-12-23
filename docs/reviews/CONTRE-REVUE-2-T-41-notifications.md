# Contre-revue n° 2 du code T-41 — notifications internes

**Date** 22 décembre 2026 · **Branche** `feature/T-41-notifications` (travail non commité) · **Base** `develop` à `80b9e23`

Le diff et les fichiers ajoutés ont été comparés à la contre-revue n° 1, au plan v1.3 et aux décisions des 16 et 22 décembre. Les remises sont enregistrées directement et les envois sont sérialisés, conformément aux décisions validées.

## Suivi des constats

| Réf. | État | Preuve |
| --- | --- | --- |
| N1 — Changement concurrent d’événement | **Corrigé** | Les deux tests MySQL imposent l’attente InnoDB. Si le retrait passe d’abord, l’envoi renvoie `event_not_current` et aucun message n’est créé. Si l’envoi passe d’abord, le retrait attend et les trois remises sont validées. [Tests des deux ordres](../../backend/tests/Feature/Notifications/NotificationConcurrencyTest.php#L131) |
| N2 — Édition affichée lors de la reprise | **Corrigé** | Dans Chromium, après `503 → Modifier → B → fermer → rouvrir`, la confirmation de reprise montre A. Les deux POST ont le même corps et le même UUID. Le formulaire propose la reprise même si B est vide. [Compose.tsx](../../frontend/src/notifications/Compose.tsx#L147) · [Action de reprise](../../frontend/src/notifications/Compose.tsx#L222) |
| N3 — Validation inversée et « Tout marquer comme lu » | **Corrigé** | Le second envoi attend le verrou d’envoi sur une autre connexion. Le test de marquage préserve le second message si la borne affichée est celle du premier. Une sonde avec deux expéditeurs distincts a aussi confirmé l’attente et l’absence de remise visible avant validation. [Verrou d’envoi](../../backend/app/Services/Notifications/NotificationSender.php#L49) · [Test de l’ordre de visibilité](../../backend/tests/Feature/Notifications/NotificationConcurrencyTest.php#L115) |
| N4 — Focus à la réouverture | **Corrigé** | Dans Chromium, rouvrir au clavier après un 503 place le focus sur le titre de confirmation. Envoyer demande une action distincte. [Compose.tsx](../../frontend/src/notifications/Compose.tsx#L137) |
| N5 — Annonce en double ou incomplète en charge | **Partiel** | Le script repère une annonce attendue absente, en double ou chez son expéditeur. Une annonce supplémentaire d’un autre titre peut encore passer. Voir C2. [Vérification des messages](../../loadtest/charge.mjs#L247) |
| 2 — Brouillon lié à une édition | **Corrigé** | Le changement d’édition exige une sélection explicite. Après une reprise réussie de A, Chromium retrouve le titre, le texte et la cible B. B reçoit un nouvel UUID et requiert une confirmation. Un refus de A peut encore effacer la cible B du brouillon, voir C3. [Compose.tsx, choix et reprise](../../frontend/src/notifications/Compose.tsx#L61) · [Conservation du brouillon](../../frontend/src/pages/NotificationsPage.tsx#L66) |
| 3 — Sortie de l’incertitude après une réponse perdue | **Partiel** | Le rejeu identique reste reconnu après le retrait ou la suppression de l’événement. Le serveur relit la tentative après le verrou pour les demandes valides. Un 422 de validation du corps d’une version modifiée peut faire disparaître la reprise du message initial. Voir C1. [NotificationSender.php](../../backend/app/Services/Notifications/NotificationSender.php#L49) · [Suppression puis rejeu](../../backend/tests/Feature/Notifications/NotificationTest.php#L348) |
| 8 — Vérification du scénario de charge | **Partiel** | Le double POST doit rendre 200 et 201 avec le même identifiant. Les cloches sont programmées dans la pointe de 30 s. L’inventaire des nouvelles annonces reste incomplet. Voir C2. [charge.mjs, vérification](../../loadtest/charge.mjs#L247) · [Pointe](../../loadtest/charge.mjs#L347) |

## Nouveaux constats

### C1. Majeur — Un 422 sur une modification peut faire oublier un envoi déjà enregistré

**Bug reproduit avec l’API Laravel sur MySQL et dans Chromium avec une API simulée.** Envoyer un message A et perdre le 201 après son enregistrement. Cliquer sur « Modifier », puis remplacer le titre par une espace de largeur nulle (`U+200B`), par exemple lors d’un collage. Le navigateur transmet ce titre, que Laravel vide avant validation. Le POST reçoit 422 avant d’entrer dans le service qui recherche la tentative. Côté écran, le 422 supprime la tentative en attente et le bouton « Reprendre cet envoi ». Fermer puis rouvrir ne le rétablit pas. Dans la sonde MySQL, le corps initial rejoué avec le même UUID donne toujours 200 et le même identifiant. Une modification valide avec cet UUID rend `409 attempt_conflict` et confirme aussi l’existence du premier message. [NotificationController.php, validation avant envoi](../../backend/app/Http/Controllers/NotificationController.php#L65) · [NotificationSender.php, comparaison](../../backend/app/Services/Notifications/NotificationSender.php#L154) · [Compose.tsx, traitement des refus](../../frontend/src/notifications/Compose.tsx#L110)

**Impact et classement.** À corriger avant fusion. Un message enregistré peut rester sans confirmation accessible alors que la saisine montre seulement l’erreur sur la version modifiée. Le même UUID continue de protéger contre un doublon lors d’une nouvelle correction valide.

**Correctif minimal.** Distinguer les refus métier produits après vérification de la tentative des erreurs de validation du corps. Garder « Reprendre cet envoi » sur un 422 de validation. Effacer une tentative au résultat inconnu seulement sur confirmation du serveur ou sur un refus métier qui établit son absence. Conserver un test pour chaque branche, dont le `422` de titre et le `422` sans destinataire.

### C2. Mineur — Une annonce supplémentaire peut laisser le rapport de charge à zéro erreur

**Défaut confirmé par lecture.** Ajouter un dixième message d’un titre différent des neuf titres mémorisés, chez un destinataire ou chez l’expéditeur. La boucle de vérification du journal « Envoyées » et celle des boîtes ne parcourent que les titres attendus. La cloche est comparée au nombre de non lues affichées, qui inclut aussi le message supplémentaire. Les neuf annonces attendues peuvent donc satisfaire toutes les assertions. Sur une boîte paginée, le minimum accepté rend aussi invisibles des écarts hors première page. [charge.mjs, titres attendus](../../loadtest/charge.mjs#L219) · [Vérification des boîtes et des cloches](../../loadtest/charge.mjs#L247)

**Impact et classement.** À corriger avant fusion. Le scénario peut valider une remise surnuméraire alors que le contrôle doit la signaler. Le cas concerne la fiabilité de la recette.

**Correctif minimal.** Relever les identifiants présents avant les envois, puis comparer les nouveaux messages envoyés et reçus aux identifiants de cet essai. Parcourir les pages nécessaires et vérifier l’ensemble par compte, y compris chez chaque expéditeur.

### C3. Mineur — Le refus de la reprise de A efface la cible déjà choisie pour B

**Bug reproduit dans Chromium.** Après un 503 sur A, ouvrir « Modifier » et choisir les apprenants de B devenue courante. Utiliser « Reprendre cet envoi ». Si A avait échoué et que sa reprise reçoit `409 event_not_current`, le code efface la cible du formulaire, donc B. Le titre et le texte modifiés restent présents. [Compose.tsx, nettoyage de la cible](../../frontend/src/notifications/Compose.tsx#L100) · [Refus du POST](../../frontend/src/notifications/Compose.tsx#L116)

**Impact et classement.** Rare et sans impact sur les messages enregistrés ni sur les droits. Il faut resélectionner B alors qu’elle est courante.

**Correctif minimal.** Passer à la gestion du refus l’identifiant d’édition de la demande refusée. Effacer la cible du brouillon seulement si elle se rapporte à cette édition.

### C4. Mineur — Une annonce à tous et la désactivation d’un autre administrateur peuvent s’interbloquer

**Interblocage réel reproduit, suivi d’une reprise réussie.** Laisser une désactivation verrouiller un administrateur B juste avant le contrôle du dernier administrateur actif. L’administrateur A envoie une annonce à tous sur une autre connexion. La création du message verrouille A comme expéditeur et l’insertion des destinataires attend B. La désactivation cherche ensuite à verrouiller les autres administrateurs actifs, dont A. Dans la sonde, MySQL a interrompu la première tentative de désactivation. Laravel l’a relancée. Un seul message, une seule remise pour le compte témoin et une seule trace d’envoi ont été validés. [NotificationSender.php, création puis remise](../../backend/app/Services/Notifications/NotificationSender.php#L54) · [Migration, clé étrangère de l’expéditeur](../../backend/database/migrations/2026_12_22_100000_create_notifications_tables.php#L17) · [StaffAccountService.php, désactivation](../../backend/app/Services/Accounts/StaffAccountService.php#L118) · [Verrou des administrateurs actifs](../../backend/app/Services/Accounts/StaffAccountService.php#L248)

**Impact et classement.** Rare et sans impact constaté sur les données ou les droits. Les deux opérations ont abouti dans la limite des tentatives prévues.

**Correctif minimal.** Fixer ce scénario dans les tests de concurrence. Si les tentatives sont régulièrement épuisées, harmoniser l’ordre des verrous sur les comptes entre désactivation et remise.

## Ordre des verrous et qualité des tests

- Le chemin d’envoi prend la ligne `notification_send_locks`, puis le verrou partagé sur l’édition courante pour une cible événementielle, puis les verrous d’écriture et de lecture nécessaires à la remise. La désignation et le retrait prennent `event_locks` puis les lignes de l’événement. Aucun de ces deux chemins ne redemande le verrou d’envoi. Les deux ordres du retrait sont vérifiés sur InnoDB. La désignation a été examinée par lecture. [NotificationSender.php](../../backend/app/Services/Notifications/NotificationSender.php#L49) · [EventService.php](../../backend/app/Services/Events/EventService.php#L112)
- Les modifications de participation qui verrouillent l’événement sont coordonnées par sa ligne. L’inscription automatique prend `event_locks`, puis peut écrire un compte et une ligne de participation. La connexion écrit la date de dernière connexion sur la ligne utilisateur. Ces écritures peuvent attendre une annonce. La connexion ne reprend aucun des verrous d’envoi ou d’événement. Un cycle avec une inscription automatique n’a pas été établi. Un cycle avec la désactivation d’un administrateur a été reproduit et récupéré, voir C4. [EventParticipationService.php](../../backend/app/Services/Events/EventParticipationService.php#L41) · [LearnerService.php](../../backend/app/Services/Learners/LearnerService.php#L177) · [SessionOpener.php](../../backend/app/Services/Auth/SessionOpener.php#L22)
- Le test d’ordre de visibilité fourni utilise le même expéditeur pour les deux envois. À lui seul, il laisserait passer une sérialisation limitée à l’expéditeur. La sonde complémentaire utilise deux comptes CME distincts et une connexion d’observation. Elle vérifie aussi que « Tout marquer comme lu » préserve le second message avec la borne du premier. Le test frontend du 422 simule uniquement l’absence de destinataires après recherche de la tentative. Ajouter le 422 sur une version invalide d’une tentative déjà enregistrée. [NotificationConcurrencyTest.php](../../backend/tests/Feature/Notifications/NotificationConcurrencyTest.php#L115) · [notifications.test.tsx](../../frontend/src/notifications/notifications.test.tsx#L410)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `php artisan test tests/Feature/Notifications tests/Feature/Authorization tests/Feature/Audit` dans Docker, sur `jobdating_test` | **228 réussis, 669 assertions**, dont 26 tests Notifications et 5 de concurrence. 203,80 s. |
| Sondes PHPUnit temporaires sur `jobdating_test`, après la suite | Trois scénarios concluants. Un envoi présent malgré le 422 de validation, un interblocage réel résolu (deux tentatives de désactivation, une d’envoi) et deux expéditeurs distincts sérialisés. Premier passage de 3 tests et 19 assertions avec un échec de montage, car la lecture de contrôle utilisait la connexion d’écriture. La sonde a été relancée avec une connexion d’observation séparée et a réussi (1 test, 5 assertions). |
| `vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/` | Réussi, aucune erreur. |
| `vendor/bin/pint --test` sur les fichiers PHP T-41 | Réussi, 14 fichiers. |
| `npm run lint` et `npx --no-install tsc -b` | Réussis, codes de sortie 0. |
| `npx --no-install vitest run --maxWorkers=2` | **32 fichiers, 600 tests réussis**, dont 31 Notifications. |
| `npm run build` | Réussi. Vite signale un fichier JavaScript de 1 011,88 ko minifié, au-dessus du seuil de 500 ko. |
| Chromium, fichiers compilés, API interceptée avec données fictives | Trois scénarios ciblés réussis à 375, 820 et 1 280 px. La reprise et le focus fonctionnent sur le parcours nominal. Les scénarios de refus reproduisent C1 et C3. |
| `git diff develop --check` | Réussi. |

La charge a été examinée par lecture. La suite backend complète, les E2E et le scénario de charge n’ont pas été exécutés pendant cette revue. Les mesures consignées dans PROGRESS sont celles de l’équipe.

## Verdict

**À reprendre.** Il reste à conserver la reprise d’un message lors d’un refus de validation sur la version modifiée et à faire échouer la recette en présence de remises supplémentaires. Les corrections de sérialisation, de changement d’édition concurrent et de focus à la réouverture sont vérifiées.
