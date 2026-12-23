# Contre-revue n° 2 du code T-42 — alertes et rappels de suivi

**Date** 23 décembre 2026 · **Branche** `feature/T-42-alertes` · **Base** `develop` (`bbb5a51`) · **HEAD** `bbb5a51`

**Tâche** JD-34 · **Événement** janvier 2027. Revue du diff de travail et des fichiers non suivis de T-42. Les décisions du 23 décembre restent acquises, dont les 30 minutes de rattrapage après la fin et le refus d’envoi avant le premier passage. Les points E-01 à E-28 restent acceptés. [Première contre-revue](CONTRE-REVUE-T-42-alertes.md) · [Corrections annoncées](../PROGRESS.md) · [Fiche T-42](../tasks/CURRENT_TASK.md) · [Décisions](../DECISIONS.md) · [Contrat des rappels](../tasks/PLAN-T-44.md)

## Vérification des cinq corrections

| Constat de la première contre-revue | Statut | Preuve |
| --- | --- | --- |
| 1. Stockage refusé et envoi doublé après rechargement | **Corrigé** | Chromium enregistre zéro `POST` quand l’écriture lève une exception et lorsqu’elle réussit en apparence sans conserver l’entrée. Le dialogue indique la cause. Une réponse de succès incomplète et un échec de lecture après une écriture effective peuvent encore laisser la tentative dans un état incorrect (nouveaux constats 1 et 3). |
| 2. Reprise bloquée quand la page Alertes est en panne | **Corrigé** | Chromium ouvre la modale avec `GET /alerts` en `503`. Le rejeu réussi produit un message pour deux requêtes avec le même identifiant et aucun nouvel aperçu. Avec un refus `409`, la modale affiche la raison et propose « Fermer ». La panne de lecture reste visible sur la page. |
| 3. Envoi tardif après attente du verrou de l’événement | **Corrigé** | `AlertChecker.php:36–42,139–150` prend le verrou des envois puis le verrou partagé sur l’événement avant de lire l’heure et les réglages. Avec une attente observée par InnoDB, le banc constate zéro envoi à 18 h 31 et un envoi normal à 14 h 03 pour le créneau de 14 h, avec le seuil modifié pendant l’attente. |
| 4. Nouvel envoi depuis le lien d’une ancienne alerte | **Partiel** | Chromium masque le bouton sur un ancien lien, permet la reprise puis aucun nouvel aperçu après le `409`, et rétablit le bouton au retour explicite vers l’événement courant. La garde utilise encore l’événement de la dernière lecture réussie. Lors d’une panne de relecture, la modale peut confirmer un envoi pour une édition différente de celle affichée (nouveau constat 2). |
| 5. Tentative locale invalide qui bloque le nouvel envoi | **Corrigé** | Vitest vérifie le rejet d’un UUID invalide, d’un événement à zéro et d’un seuil négatif. Chromium ignore l’entrée JSON valide dont l’UUID est invalide, puis envoie une nouvelle tentative. `alerts/api.ts:208–218` applique ces contrôles avant d’offrir la reprise. |

## Nouveaux constats

### 1. Majeure — Une réponse de succès incomplète peut faire oublier un message déjà envoyé

**Confirmé dans Chromium avec API fictive. Rare et touche aux messages, à corriger.** Enregistrer le premier envoi puis répondre `201` avec un objet JSON sans `data`. Le dialogue efface la tentative avant de lire `data.recipients_count`. La lecture lève une erreur, absorbée comme un incident de transport, alors que la reprise a déjà disparu. Recharger et confirmer à nouveau produit un second identifiant. Le banc compte deux messages pour la même intention d’envoi. La réponse incomplète a été injectée dans le banc. Le contrôleur Laravel testé renvoie la structure attendue.

**Correction minimale.** Valider les champs de la réponse qui confirme l’envoi avant `onSettled()`. Garder l’identifiant et afficher la reprise si le résultat ne peut pas être interprété. Tester un `2xx` incomplet suivi d’un rejeu du même identifiant. `frontend/src/alerts/NotifyDialog.tsx:75–86` · `frontend/src/lib/api.ts:182–196` · `backend/app/Http/Controllers/AlertController.php:44–46`

### 2. Moyenne — Une page conservée de l’édition précédente permet de confirmer pour la suivante

**Confirmé dans Chromium avec API fictive. Rare et touche au contexte du message envoyé, à corriger.** Charger Alertes le jour de l’édition A, puis conserver l’onglet jusqu’au jour de B. Simuler une relecture de `/alerts` en `503` et un aperçu d’envoi disponible pour B. La page affiche toujours le nom et les données d’A avec le bandeau d’actualisation. Le bouton reste actif. L’aperçu affiche le nombre et le seuil sans indiquer l’édition, et le `POST` part pour B. Le banc enregistre un message pour B alors que seul le nom d’A est visible sur la page.

**Correction minimale.** Comparer l’identifiant rendu par l’aperçu avec celui de l’événement affiché avant de permettre un nouvel envoi. En cas d’écart, demander l’actualisation de la page et garder la reprise d’un envoi déjà confirmé accessible. `frontend/src/pages/AlertsPage.tsx:64–73,108–123,143–149,201–209` · `frontend/src/alerts/NotifyDialog.tsx:52–59,97–104,116–124`

### 3. Mineure — Une lecture refusée après l’écriture laisse une fausse tentative en attente

**Confirmé dans Chromium en injectant un refus ponctuel de lecture. Rare et touche aux messages, à corriger.** L’écriture de la tentative réussit. La relecture immédiate échoue, donc le dialogue annonce à juste titre « rien n’a été envoyé » et le banc ne reçoit aucun `POST`. Au rechargement, le stockage répond normalement. L’entrée laissée dans l’onglet déclenche « Reprendre cet envoi ». Un clic lance le premier `POST`, à partir d’une tentative qui avait échoué avant le réseau. Le banc compte un message, sans doublon.

**Correction minimale.** En cas d’échec de relecture, retirer la tentative créée avant de rendre le refus. Si le retrait échoue aussi, prévoir un état local qui distingue une préparation annulée d’une demande qui a pu partir. Tester une écriture réussie suivie d’une erreur de lecture puis d’un rechargement. `frontend/src/alerts/api.ts:212–235` · `frontend/src/pages/AlertsPage.tsx:54–62` · `frontend/src/alerts/NotifyDialog.tsx:71–76`

### 4. Mineure — Un retrait refusé par le stockage propose encore la reprise après un succès connu

**Confirmé dans Chromium en injectant un refus de `removeItem`. Rare, sans impact sur les données ni les droits, à reporter.** Une reprise reçoit un succès et la page affiche « Message envoyé ». L’effacement local échoue. Au rechargement, le bandeau annonce de nouveau que la réponse n’a pas été reçue. Un nouveau rejeu renvoie le même message. Le banc compte trois demandes avec le même identifiant et un seul message.

**Correction minimale.** Si la suppression échoue, tenter d’enregistrer à la même clé un état confirmé ignoré à la lecture, avec un test d’effacement refusé. Si le stockage refuse aussi cette écriture, conserver l’idempotence du rejeu. `frontend/src/alerts/api.ts:231–236` · `frontend/src/pages/AlertsPage.tsx:60–62,134–141`

## Contrôles lancés

- **Laravel dans Docker Compose.** `php artisan test tests/Feature/Alerts tests/Feature/Notifications tests/Feature/FollowUps/FollowUpReminderTest.php` sur `jobdating_test` avec `APP_ENV=testing`. **80 tests réussis, 677 assertions**, en 401,26 s. La vérification du second verrou, les scénarios de concurrence de la suite et le cycle de migration passent.
- **Banc Laravel temporaire, deux connexions MySQL locales.** **2 tests réussis, 14 assertions**, en 41,61 s. Une modification de l’événement retient son verrou pendant le passage de 18 h 29 à 18 h 31. La commande sort sans créneau ni message. En heure normale, elle attend la modification puis traite le créneau avec le nouveau seuil. En déplaçant la lecture de l’heure avant le verrou de l’événement sur une copie, `AlertCheckTest.php:256` détecte le créneau tardif. **1 test en échec, 3 assertions**, en 16,88 s.
- **Frontend.** `npm run lint`, `tsc -b` et `npm run build` réussis. Vitest avec `--maxWorkers=2`, **673 tests réussis dans 34 fichiers**, en 224,60 s. Vite avertit qu’un fichier JavaScript minifié dépasse 500 kB.
- **PHPStan et Pint.** `vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`, zéro erreur lors de la relance sous `APP_ENV=testing` avec un fichier d’environnement de test vide. Le premier lancement de Larastan a utilisé le bootstrap Laravel par défaut, qui charge l’environnement local en interne. Aucun contenu de ce fichier n’a été affiché. `pint --test` réussi sur **33 fichiers PHP** du périmètre.
- **Chromium, application compilée et API fictive.** Refus d’écriture explicite et silencieux, reprise sous `503` avec retour `200` ou `409`, ancienne alerte, entrée locale invalide et reconnexion après `401`. Essais supplémentaires avec réponse `201` incomplète, ancienne page conservée malgré le `503`, lecture et effacement locaux refusés. Après `401` et reconnexion, trois demandes avec le même identifiant produisent un seul message fictif.
- **Copies temporaires du frontend.** Sept tests ciblés passent sur le témoin. Ignorer le refus de stockage fait échouer un test. Rétablir la dépendance de la modale à `/alerts` en fait échouer deux. Retirer la garde de l’événement ou laisser repartir l’aperçu après le refus d’une reprise fait échouer le test de l’ancienne alerte dans chaque copie. Relâcher la validation de la tentative fait échouer les trois cas de données invalides. Le test du dépôt qui simule une exception lors de l’écriture passe encore si seule la relecture est retirée. Dans une copie qui simule une écriture silencieusement perdue, ce même test passe avec la relecture et échoue quand elle est retirée.
- **Diff.** `git diff --check develop` réussi. Git signale la conversion de fin de ligne de `docs/PROGRESS.md`. La campagne E2E et les tests de charge sont hors périmètre.

## Verdict

**À reprendre.** Conserver l’identifiant tant que la réponse ne confirme pas l’envoi, écarter les tentatives abandonnées avant la requête et vérifier l’édition de l’aperçu avant de proposer un nouvel envoi.
