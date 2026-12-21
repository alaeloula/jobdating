# Revue du code T-66 — conventions de partenariat

Revue indépendante du 21 décembre 2026, tâche JD-53. Branche `feature/T-66-conventions`, base `develop` à `fcd431e`. Périmètre limité au diff et aux nouveaux fichiers de T-66. Les décisions E-01 à E-21 restent acquises. [Tâche validée](../tasks/CURRENT_TASK.md), [plan v1.1](../tasks/PLAN-T-66.md), [décisions des 16 et 21 décembre](../DECISIONS.md), [CDC](../reference/CAHIER_DES_CHARGES_V2.md).

## Constats

### 1. Majeur — Une réponse retardée peut s'afficher sous le mauvais événement ou remplacer une révision plus récente

**Confirmé en Chromium avec réponses fictives. À corriger, données affichées dans le mauvais périmètre ou périmées.** `frontend/src/pages/AgreementsPage.tsx:101,192–202,226–238`, `frontend/src/agreements/api.ts:31–40`.

- Laisser partir l'actualisation de l'événement A, saisir une convention et envoyer l'ajout pour A. Le serveur peut valider l'ajout avant la désignation de B, tandis que sa réponse arrive après le GET qui affiche B. Avec un échec du GET suivant, l'écran présente sous le titre de B la convention de A, sa remarque et le total recalculé. La requête d'ajout contenait bien l'identifiant de A.
- Dans un même événement, retarder la réponse d'un PATCH qui a enregistré la révision 2. Un autre opérateur enregistre la révision 3, visible dans la liste après un GET. À l'arrivée de la réponse du premier PATCH, l'écran remet la révision 2 dans la liste. Un nouvel échec de relecture laisse cette version périmée à l'écran.

Vérifier l'identifiant de l'événement et la révision déjà en cache avant d'y appliquer une réponse. Si l'événement affiché a changé, invalider la lecture sans injecter la réponse dans la liste et identifier l'événement de l'opération dans le message de succès. Conserver une révision déjà relue lorsqu'elle est plus récente.

### 2. Majeur — Le passage à un autre événement efface la saisie refusée

**Confirmé sur API simulée. À corriger, perte de saisie.** `frontend/src/pages/AgreementsPage.tsx:101,122–140,239–254`, `frontend/src/agreements/agreements.test.tsx:367–378`.

Pour A, sélectionner une entreprise, changer la date et saisir une remarque. Une autre personne désigne B avant l'enregistrement. Le serveur refuse correctement la saisie de A avec `409 event_not_current`. La relecture affiche B et recrée le composant qui détenait le brouillon. Le message reste affiché. Le choix de l'entreprise, la date saisie et la remarque sont perdus. Le test actuel vérifie le message et le formulaire vide. Il ne vérifie pas que l'ancienne saisie reste récupérable.

Conserver le brouillon dans la même session avec l'identifiant de A et celui de l'entreprise. Afficher le refus et permettre de retrouver la saisie de A. Le formulaire de B doit rester indépendant.

### 3. Majeur — Les reprises de correction écrasent une saisie existante

**Confirmé sur API simulée. À corriger, perte de saisie et risque de date erronée.** `frontend/src/pages/AgreementsPage.tsx:127–129,163–175,255–261,299–317`, `frontend/src/agreements/agreements.test.tsx:159–172,314–326`.

- Commencer un ajout pour Nova, puis corriger la convention d'Acmé. Une autre personne supprime la convention d'Acmé avant l'envoi. Après le 404, l'écran propose de recréer celle d'Acmé et remplace le brouillon de Nova. Annuler la recréation ne permet plus de reprendre l'ajout de Nova.
- Saisir une date différente pour une entreprise déjà signée et choisir « Modifier la convention ». Le formulaire reprend la remarque saisie et réinitialise silencieusement la date à celle de la convention enregistrée. Le brouillon d'ajout est effacé par la même action.

Garder séparément l'ajout commencé et la recréation issue d'une correction. Lorsqu'un ajout est converti en correction, présenter les deux dates et conserver le choix saisi jusqu'à une décision explicite.

### 4. Majeur — La reprise d'un ajout après perte de réponse peut dupliquer la remarque

**Confirmé sur API simulée. À corriger, modification erronée d'une donnée enregistrée.** `frontend/src/pages/AgreementsPage.tsx:163–175,226–267,310–313`, `frontend/src/agreements/agreements.test.tsx:175–207,295–312`.

L'ajout est enregistré et sa réponse se perd. Au deuxième envoi, le serveur renvoie 409. La relecture retrouve exactement la date et la remarque soumises. « Modifier la convention » concatène alors cette remarque avec celle du brouillon, qui est identique. Si l'opérateur enregistre cette reprise, un PATCH transmet le texte en double et modifie la convention. La contrainte d'unicité conserve une seule ligne.

Après `agreement_exists`, rapprocher l'événement, l'entreprise, la date et la remarque du contenu effectivement envoyé. Si l'état relu correspond, indiquer que la convention est déjà enregistrée. Si les valeurs diffèrent, montrer les deux versions et demander la décision avant d'écrire.

### 5. Mineur — Sur téléphone, le motif du refus est placé derrière le dialogue

**Confirmé en Chromium. Rare, sans perte de données ni changement de droits.** `frontend/src/pages/AgreementsPage.tsx:81–99,246–254`, `frontend/src/agreements/FormOverlay.tsx:15–32`.

Dans le formulaire mobile, provoquer un 409 `event_archived` suivi d'un échec du GET de relecture. Le formulaire reste ouvert avec le brouillon. L'erreur du formulaire est effacée et déplacée, avec « Réessayer » pour la relecture, dans le fond rendu inerte. Le dialogue actif ne présente aucun motif de refus consultable au clavier ou au lecteur d'écran.

Garder le motif et l'action de relecture dans le dialogue lorsqu'il reste ouvert. Annoncer le résultat à l'intérieur du dialogue et y conserver le focus.

### 6. Mineur — Le focus se perd quand le formulaire change de disposition

**Confirmé en Chromium. Rare, sans perte de données ni changement de droits.** `frontend/src/pages/AgreementsPage.tsx:22–29,125–146,382–391`, `frontend/src/agreements/FormOverlay.tsx:24–32`.

Commencer un ajout au clavier à 1 280 px puis passer à 375 px. Le formulaire en mode automatique se referme et le focus va au document. Le rouvrir à 375 px, puis repasser à 1 280 px. Le brouillon est conservé et le focus se retrouve sur le titre de la page.

Maintenir ouvert un formulaire utilisé lors du changement de disposition et rendre le focus au champ équivalent après remontage. Si le formulaire est fermé, donner le focus à son bouton d'ouverture.

### 7. Suggestion — La couverture actuelle ne distingue pas certaines protections

**Écart de couverture établi par lecture, sans comportement défectueux observé sur les droits ou les verrous actuels. Rare et sans impact immédiat.** `backend/tests/Feature/Agreements/PartnershipAgreementTest.php:63–87,168–182`, `backend/tests/Feature/Agreements/PartnershipAgreementConcurrencyTest.php:60–106`, `backend/app/Services/Agreements/PartnershipAgreementService.php:82–98,144–165`.

- Les comptes acceptés ont à la fois le bon rôle et la permission. Les comptes entreprise et apprenant n'ont ni l'un ni l'autre. Les mêmes assertions réussiraient si un seul des deux garde-fous était appliqué. Ajouter un compte de rôle autorisé privé de la permission et un compte de rôle exclu doté de cette seule permission, avec refus attendu sur les quatre routes.
- Les courses actuelles entre deux ajouts ou deux corrections observent une attente. La contrainte unique ou le verrou de la convention peut produire cette attente indépendamment du verrou de l'événement. Ajouter une course d'ajout avec la désignation, l'archivage ou le retrait de l'entreprise qui isole ce verrou et vérifie l'absence d'écriture après le changement. Le test séquentiel de l'événement non courant vérifie le refus ordinaire.

## Points vérifiés sans remarque

- Les quatre routes exigent une session, un rôle administrateur, CME ou Direction et la permission `conventions.manage`. La matrice conserve les autres droits de la Direction. Les réponses exposent l'identifiant, le nom et la présence d'un logo pour l'entreprise. L'audit enregistre les opérations et la mention « modifiée » sans le texte de la remarque. `backend/routes/api.php:305–310`, `backend/app/Services/Agreements/PartnershipAgreementService.php:65–77,98,121–140`.
- La base impose une seule convention par événement et entreprise. Les écritures relisent l'événement sous verrou, vérifient son état, et l'ajout vérifie la participation. L'ordre événement puis convention est compatible avec la désignation et le retrait dans les services d'événements. La date est validée côté serveur, à l'heure du Maroc pour la borne haute. Les révisions périmées sont refusées pour la correction et la suppression. `backend/database/migrations/2026_12_21_100000_create_partnership_agreements_table.php:16–30`, `backend/app/Http/Controllers/PartnershipAgreementController.php:22–55`, `backend/app/Services/Agreements/PartnershipAgreementService.php:80–195`, `backend/app/Services/Events/EventParticipationService.php:228–238,383–389`, `backend/app/Services/Events/EventService.php:112–130,153–178,197–217`.
- L'écran couvre le chargement, la liste vide, l'échec initial, la dernière liste en cas d'échec de relecture, le 422, le conflit de révision, la confirmation de suppression et le double clic. En Chromium, un POST qui reçoit 401 mène à la connexion et un POST qui reçoit 403 à l'accueil du rôle. Une réponse favorable retardée jusqu'après déconnexion puis connexion avec un autre compte ne réinjecte ni la ligne ni le brouillon dans le nouvel écran.
- `deploy.sh` applique les migrations, puis le seul seeder des rôles et permissions avec le compte propriétaire. Le seeder n'appelle aucun référentiel. Une sonde sur doubles confirme que son échec laisse le marqueur de maintenance en place et ne démarre aucun service. La reprise passe les migrations, les droits puis la réouverture. La qualification de la mise à jour sur pile simulée est consignée séparément par son auteur. `deploy/deploy.sh:48–69`, `backend/database/seeders/RolesAndPermissionsSeeder.php:20–40`, [qualification T-66](../PROGRESS.md#2026-12-21--t-66-jd-53--conventions-de-partenariat).

## Contrôles locaux

- Backend, `php artisan test tests/Feature/Agreements tests/Feature/Authorization tests/Feature/Events` dans Docker sur MySQL 8.4 et une base de test isolée, une suite à la fois. Premier passage **316 réussites, 7 échecs, 978 assertions**. Les sept échecs provenaient des droits de lecture des verrous MySQL absents au démarrage de l'environnement de revue. Après chargement des droits de `docker/mysql/init/02-lecture-des-verrous.sql` avant le second passage, **323 tests réussis, 999 assertions**, dont les deux tests MySQL d'opérations simultanées sur les conventions. Code final 0.
- PHPStan `analyse --memory-limit=1G --no-progress app/` et Pint `--test` sur les 12 fichiers PHP de T-66 réussis. `bash -n` sur `deploy/deploy.sh` et `git diff --check fcd431e` réussis. Git signale une conversion de fins de ligne sur la fiche de tâche.
- Frontend, Node 24.21.0. `npm run lint`, `npx tsc -b` et `npm run build` réussis. Vite émet un avertissement de taille sur certains fichiers produits. `npx vitest run --maxWorkers=2` donne **556 tests réussis dans 31 fichiers**.
- Quatre sondes Vitest temporaires et sondes Chromium autonomes avec données fictives. Les constats 1 à 6 indiquent la méthode utilisée pour les reproduire. La suite E2E, le reste de la suite backend et le serveur cible sont hors du périmètre des essais.

## Verdict

**À reprendre.** Les corrections prioritaires portent sur l'association des réponses à leur événement et la conservation des saisies lors d'un refus ou d'une relance. Les protections serveur empêchent l'écriture sur un événement devenu non courant et le doublon de convention. L'écran peut encore présenter une convention sous le mauvais événement, effacer une date ou une remarque, ou renvoyer une remarque en double.
