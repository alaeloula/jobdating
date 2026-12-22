# Contre-revue du code T-41 — notifications internes

**Date** 22 décembre 2026 · **Branche** `feature/T-41-notifications` (travail non commité) · **Base** `develop` à `80b9e23`

Le diff et les nouveaux fichiers ont été vérifiés contre la revue initiale, le plan v1.2 et les décisions des 16 et 22 décembre. La distribution directe dans la transaction d’envoi est la règle validée.

## Suivi des huit constats

| Nº | Constat initial | État | Preuve |
| --- | --- | --- | --- |
| 1 | Destinataires modifiés après l’envoi | **Corrigé** | Les destinataires sont insérés avec le message. Le test réinscrit un apprenant et en retire un autre après le POST. Les trois destinataires restent ceux de l’envoi. Voir N1 pour le changement concurrent d’événement avant la remise directe. [Test des destinataires](../../backend/tests/Feature/Notifications/NotificationTest.php#L260) |
| 2 | Brouillon rouvert sous une autre édition | **Partiel** | Dans Chromium, un brouillon ordinaire rouvert sous B impose de resélectionner la cible et affiche B à la confirmation. Une tentative au résultat inconnu peut encore afficher B alors que son corps vise A. Voir N2. [Compose.tsx](../../frontend/src/notifications/Compose.tsx#L24) |
| 3 | Reprise après perte de la réponse ou suppression de l’événement | **Partiel** | Reprise directe après fermeture et deux 503 avec le même corps et le même UUID, sans recompter. Le rejeu après suppression garde la cible historique. Le chemin « Modifier » peut masquer l’action de reprise derrière un refus de recomptage. Voir N2. [Reprise et recomptage](../../frontend/src/notifications/Compose.tsx#L68) · [Migration](../../backend/database/migrations/2026_12_22_100000_create_notifications_tables.php#L27) |
| 4 | Succès affiché avant la remise | **Corrigé** | Le POST répond après écriture des destinataires et renvoie leur nombre réel. Dans Chromium, trois destinataires précomptés et deux remis donnent « Message envoyé à 2 personnes ». Le test de panne vérifie l’annulation de l’envoi. [NotificationController.php](../../backend/app/Http/Controllers/NotificationController.php#L74) · [Test de panne](../../backend/tests/Feature/Notifications/NotificationTest.php#L272) |
| 5 | Le résultat de la liste écrase le compteur | **Corrigé** | Une liste ancienne livrée après un compteur à un n’efface plus le badge dans Chromium. La liste demande une lecture du compteur et ne renseigne plus sa valeur. [api.ts](../../frontend/src/notifications/api.ts#L96) |
| 6 | Perte du focus après marquage ou relance | **Corrigé** | Chromium rend le focus à la carte après marquage et au sélecteur après relance des options. Pendant un marquage lent, le focus déplacé sur « Nouveau message » y reste. La reprise d’un envoi ajoute un défaut de focus à l’ouverture. Voir N4. [NotificationsPage.tsx](../../frontend/src/pages/NotificationsPage.tsx#L186) · [Compose.tsx](../../frontend/src/notifications/Compose.tsx#L196) |
| 7 | La suite ne vérifie pas la durabilité de la mise en file | **Corrigé** | La file a été supprimée. Le test injecte une panne d’audit après l’écriture des destinataires, constate qu’aucun message ni destinataire ne reste et renvoie le même formulaire. [NotificationTest.php](../../backend/tests/Feature/Notifications/NotificationTest.php#L272) |
| 8 | Le contrôle de charge admet des remises incomplètes ou en double | **Partiel** | Le script vérifie les deux statuts, l’identifiant commun, le nombre déclaré et les compteurs de tous les comptes destinataires. Une annonce supplémentaire peut encore satisfaire le contrôle. Voir N5. [charge.mjs](../../loadtest/charge.mjs#L243) |

## Nouveaux constats

### N1. Majeur — Le serveur peut livrer à un événement qui a cessé d’être courant pendant l’envoi

**Bug reproduit sur deux connexions MySQL.** Suspendre un envoi aux apprenants de A juste après la lecture de l’événement courant. Depuis la deuxième connexion, retirer le statut courant de A par le service des événements et valider. Laisser le premier envoi reprendre. Le POST rend 201 et crée trois remises pour A, alors que le retrait est déjà validé au moment de l’insertion des destinataires. La lecture de l’événement n’utilise pas le verrou commun des opérations de désignation et de retrait. [NotificationSender.php, transaction](../../backend/app/Services/Notifications/NotificationSender.php#L54) · [Vérification de l’événement](../../backend/app/Services/Notifications/NotificationSender.php#L140) · [EventService.php, retrait du statut courant](../../backend/app/Services/Events/EventService.php#L153)

**Impact et classement.** Le scénario exige un croisement de requêtes et touche au périmètre de diffusion. À corriger.

**Correctif minimal.** Pour une nouvelle tentative liée à un événement, coordonner la lecture de l’événement courant et la remise avec le verrou commun déjà utilisé par le service des événements, dans le même ordre d’acquisition. Garder la reconnaissance d’une tentative déjà validée après un changement ou une suppression. Rejouer le test dans les deux ordres.

### N2. Majeur — En reprise, la confirmation peut nommer une édition différente de celle envoyée

**Bug reproduit dans Chromium avec une API simulée.** Confirmer un envoi pour A et faire perdre la réponse. Rouvrir lorsque B est courante. Cliquer sur « Modifier », sélectionner les apprenants de B, puis fermer avant d’envoyer la version modifiée. À la réouverture, la tentative conservée vise A, mais la confirmation affiche B, lu dans le brouillon. « Réessayer » transmet bien l’identifiant de A. La variante où B n’a aucun destinataire affiche « Aucun destinataire pour ce choix » et ne propose plus de reprendre A dans le formulaire. Fermer puis rouvrir ramène à la tentative conservée. [Compose.tsx, reprise du brouillon](../../frontend/src/notifications/Compose.tsx#L24) · [Recomptage](../../frontend/src/notifications/Compose.tsx#L68) · [Libellé de confirmation](../../frontend/src/notifications/Compose.tsx#L138) · [api.ts, structure de la tentative](../../frontend/src/notifications/api.ts#L61)

**Impact et classement.** Données et périmètre de diffusion. À corriger. L’utilisateur peut confirmer sur la foi d’une cible affichée qui diffère de la cible réelle. Si le premier envoi avait déjà été accepté, l’unicité empêche un doublon de la tentative initiale.

**Correctif minimal.** Conserver l’identifiant, le libellé de l’édition et le corps dans la tentative à reprendre. Afficher ces données ensemble. Proposer une action de reprise explicite pendant la modification du brouillon, y compris après un recomptage refusé.

### N3. Majeur — « Tout marquer comme lu » peut marquer un message qui n’a jamais été affiché

**Bug reproduit sur deux connexions MySQL.** Deux expéditeurs visent le même compte. Le premier envoi insère sa ligne de notification et reste en attente de validation. Le second obtient un identifiant supérieur et valide. Le destinataire ne voit que le second message. Une fois le premier envoi validé, il clique sur « Tout marquer comme lu » depuis cette liste. Le serveur marque aussi le premier message comme lu, car son identifiant est inférieur à la borne affichée. Les identifiants sont attribués avant la validation et leur ordre peut différer de l’ordre de visibilité. [NotificationSender.php, insertion](../../backend/app/Services/Notifications/NotificationSender.php#L97) · [NotificationInbox.php, borne du marquage](../../backend/app/Services/Notifications/NotificationInbox.php#L56) · [NotificationsPage.tsx, borne envoyée](../../frontend/src/pages/NotificationsPage.tsx#L84)

**Impact et classement.** Rare, mais touche l’état de lecture et peut faire disparaître une alerte non consultée de la cloche. À corriger.

**Correctif minimal.** Utiliser une borne qui représente les remises déjà visibles pour le compte, ou garantir l’ordre de visibilité des identifiants pour ce compte. Le test doit valider les deux transactions dans l’ordre inverse des insertions et vérifier que le message arrivé entre-temps reste non lu.

### N4. Mineur — La fenêtre de reprise s’ouvre sans focus dans le dialogue

**Bug reproduit dans Chromium.** Après un 503, fermer la fenêtre et activer au clavier « Nouveau message ». La fenêtre s’ouvre directement sur la confirmation mémorisée. Le focus reste sur `BODY`. Le champ de titre qui reçoit normalement le focus n’est pas rendu et l’effet de changement d’étape ne se déclenche pas au montage. [Compose.tsx, état initial et focus](../../frontend/src/notifications/Compose.tsx#L24) · [FormOverlay.tsx, focus à l’ouverture](../../frontend/src/agreements/FormOverlay.tsx#L15)

**Impact et classement.** Rare et sans impact sur les données ou les droits. La reprise nécessite de retrouver le dialogue au clavier.

**Correctif minimal.** Placer le focus sur le titre de confirmation à l’ouverture d’une tentative conservée. Tester la réouverture au clavier.

### N5. Mineur — La charge peut compter une annonce en double comme une réussite

**Défaut confirmé par lecture du script.** Si les deux réponses contiennent le même identifiant mais qu’une annonce supplémentaire a aussi été écrite et livrée, le code trouve l’annonce attendue, puis utilise la longueur de l’historique comme total attendu pour les cloches. Deux annonces dans l’historique et deux non lues par compte donnent zéro écart. Une annonce livrée à la mauvaise personne peut aussi être masquée par des totaux globaux. Après plus de vingt annonces, la longueur de la première page cesse de représenter le total. Si la requête « Envoyées » ne renvoie pas la structure prévue, l’accès direct à `data.data` peut arrêter le scénario avant le rapport. Pendant la pointe de 30 s, une temporisation initiale de 0 à 60 s ne garantit pas une lecture par participant. [charge.mjs, temporisation](../../loadtest/charge.mjs#L150) · [Vérification de l’annonce](../../loadtest/charge.mjs#L243) · [Pointe](../../loadtest/charge.mjs#L332)

**Impact et classement.** Contrôle de recette incomplet, à corriger. La mesure peut donner une assurance excessive sur l’unicité et la remise.

**Correctif minimal.** Vérifier exactement une nouvelle annonce identifiée pour l’essai, une seule occurrence dans la boîte de chaque destinataire et aucune chez l’expéditeur. Transformer une réponse de vérification invalide en erreur comptabilisée. Si la pointe doit couvrir tous les écrans, répartir leurs lectures sur ses 30 secondes.

## Distribution directe et couverture des tests

- La transaction couvre le message, les destinataires, leur nombre et l’audit. Le double envoi simultané de la suite passe sur deux connexions MySQL. Après un interblocage simulé après l’insertion des destinataires, la transaction repart et laisse un seul message, un seul destinataire et une seule entrée d’audit. La production autorise trois essais. Le déclenchement d’un vrai interblocage InnoDB n’a pas été mesuré. [NotificationSender.php](../../backend/app/Services/Notifications/NotificationSender.php#L54) · [NotificationConcurrencyTest.php](../../backend/tests/Feature/Notifications/NotificationConcurrencyTest.php#L29)
- Une sonde a maintenu une transaction ouverte après l’`INSERT … SELECT`. Pour la cible testée, une seconde connexion MySQL a attendu sur l’écriture de la dernière connexion, la désactivation, le retrait et la réinscription. Cette sonde démontre la contention pendant une transaction maintenue ouverte. Elle ne mesure pas sa durée en fonctionnement courant.
- Le test de l’événement périmé pose l’ancien identifiant avant le POST. Il passerait si la lecture de l’événement était déplacée hors de la transaction. Le test de suppression réécrit la cible en base, ce qui vérifie la conservation de l’identifiant après suppression. La sonde supplémentaire passe par l’envoi initial à l’événement ensuite supprimé et rejoue le même corps. [NotificationTest.php, événement périmé](../../backend/tests/Feature/Notifications/NotificationTest.php#L289) · [Suppression](../../backend/tests/Feature/Notifications/NotificationTest.php#L348)
- Les tests navigateur de reprise et de changement d’événement vérifient le même corps d’un côté et le nom affiché de l’autre. Ajouter le parcours combiné `503 → Modifier → nouvelle édition → fermer → rouvrir`, avec assertion sur le libellé, l’identifiant de la cible et le focus au même moment. Les simulations `503 → 422 → 409 → succès` et `503 → 409 attempt_conflict` ont permis une correction et un nouvel envoi confirmé. [notifications.test.tsx](../../frontend/src/notifications/notifications.test.tsx#L341)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `php artisan test tests/Feature/Notifications tests/Feature/Authorization tests/Feature/Audit` dans Docker, sur `jobdating_test` | **224 réussis, 653 assertions** en 176,21 s, dont 22 tests Notifications. |
| Sondes PHPUnit temporaires, sur `jobdating_test` après la suite | **5 sondes, 23 assertions, 3 réussites et 2 échecs attendus** reproduisant N1 (201 au lieu de 409, trois remises) et N3 (une notification non affichée marquée comme lue). Rejeu identique après suppression, reprise après interblocage simulé et contrôle des attentes de verrou réussis. Premier passage corrigé puis relancé après ajout de l’origine de session et d’adresses fictives nécessaires à l’annulation des migrations de test. |
| `vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/` | Réussi, aucune erreur. |
| `vendor/bin/pint --test` sur les fichiers PHP T-41 | Réussi, 14 fichiers. |
| `npm run lint` et `npx --no-install tsc -b` | Réussis, codes de sortie 0. |
| `npx --no-install vitest run --maxWorkers=2` | **32 fichiers et 599 tests réussis**, dont 30 notifications. |
| `npm run build` | Réussi. Vite signale un fichier JavaScript de 1 011,05 ko minifié au-dessus de son seuil de 500 ko. |
| Chromium, fichiers compilés et API simulée sans serveur | Scénarios ciblés exécutés à 375, 820 et 1 280 px. Verdicts de reprise, de changement d’édition, de compteur et de focus détaillés ci-dessus. |
| `git diff develop --check` | Réussi. |

Les mesures de charge citées dans PROGRESS sont celles de l’équipe. La contre-revue a examiné le script par lecture. La suite backend complète, les E2E et la charge restent à lancer. Les requêtes navigateur servaient uniquement des données fictives interceptées.

## Verdict

**À reprendre.** Le passage d’un événement à un autre peut encore modifier le périmètre réel ou affiché d’un envoi. La validation de l’édition pendant la distribution, la confirmation de reprise et le marquage des messages concurrents doivent être corrigés avant fusion.
