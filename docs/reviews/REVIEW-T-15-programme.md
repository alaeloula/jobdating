# Revue du code T-15 — Programme de l'événement

Date : **01/12/2026**. Branche : `feature/T-15-programme`. Base : `develop`, **c179972**, également HEAD. Implémentation non commitée. Rapport actualisé pour inclure le retrait des coordonnées du formulaire demandé dans le prompt révisé.

## Références et périmètre

Comparaison du diff et des fichiers non suivis avec PLAN-T-15 **v1.1**, CURRENT_TASK, les deux décisions programme du 01/12, la décision « Coordonnées de l'événement masquées », les décisions du 23/11, PROGRESS et la revue du plan. Références fonctionnelles : ADM-08, RG-PRG-01 à 03, APP-00, ENT-01, matrice des droits et maquette `admin-02-evenement-programme.png`, ouverte au premier passage de cette revue. Les décisions 1 à 9 restent acquises.

Backend examiné : migration, modèle EventProgramItem, ProgramService, EventProgramController, MyEventController, relation du modèle Event, actions d'audit, routes et tests ProgramTest/ProgramConcurrencyTest ; vérification des services et tests Events existants. Frontend : ProgramPanel, program.ts, ProgramPage, intégrations Events/LearnerDay/CompanyHome, types API, routage, menus et quatre fichiers de tests concernés.

Aucun fichier de code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Autres exclusions respectées. Les tests utilisent `jobdating_test` et le disque local simulé dans Tests\TestCase. Les reproductions frontend utilisent des données fictives, des réponses HTTP simulées et des fixtures temporaires extérieures au dépôt.

## Constats

Les deux constats ci-dessous restent ouverts à l'actualisation : les conditions d'édition, l'invalidation des caches et l'ouverture des blocs concernés sont inchangées. Le retrait des coordonnées ne les corrige pas et n'ajoute pas de nouveau constat.

### 1. Mineur — Le programme reste éditable côté administrateur après confirmation de l'archivage par le serveur

**Fichiers :** `frontend/src/pages/EventsPage.tsx:29` ; `frontend/src/events/ProgramPanel.tsx:97` ; `frontend/src/events/program.ts:56`.

**Bug confirmé.** Le composant EventProgram décide de l'édition à partir du seul `event.archived` provenant de la liste `['events', 'list']`. Après un 409, la relecture met à jour le programme et son propre `event.archived`, mais `useRefreshProgram` n'invalide pas la liste des événements. L'information récente reçue avec le programme n'est donc pas utilisée pour désactiver l'édition.

**Scénario reproductible :** l'administrateur affiche un événement non courant et non archivé ; un autre administrateur l'archive. Le premier tente d'ajouter un créneau et reçoit `409 / event_archived`. La relecture de `/events/{id}/program` retourne alors `event.archived=true`. Le formulaire et les commandes Modifier/Supprimer restent pourtant actifs, avec un Enregistrer de nouveau disponible. Les nouveaux essais sont à nouveau refusés par le serveur.

**Preuve locale :** EventsPage réelle montée dans jsdom avec QueryClient et fetch simulé. Après POST 409 et fin de la relecture : programme en cache `archived=true`, liste des événements en cache `archived=false`, formulaire présent, bouton de soumission présent, « Modifier Accueil » présent ; **une seule lecture de `/events`**, celle du chargement initial. Aucun contournement du contrôle serveur établi : le défaut porte sur le passage en lecture seule de l'écran.

**Correctif minimal :** prendre en compte l'état archivé le plus récent du programme pour déterminer `editable`, et synchroniser les métadonnées de l'événement après `event_archived`, notamment la liste Events. Afficher clairement le passage en lecture seule sans perdre silencieusement le contexte de l'erreur. Ajouter un test sur EventsPage avec 409 puis relecture réellement archivée. Le test actuel « événement archivé entre-temps » retourne encore `archived=false` dans ses lectures : il vérifie le message et la saisie, pas cette transition.

**Fréquence et suites :** occasionnel en utilisation simultanée ; sans impact sur la confidentialité ou l'intégrité serveur. Correction locale à faire pour respecter la lecture seule annoncée. Un report n'affecterait pas les contrats des tâches suivantes, mais conserverait un écran trompeur ; aucun report n'a été inscrit par le relecteur.

### 2. Mineur — Modification et confirmation de suppression ouvertes hors vue, sans déplacement du focus

**Fichier :** `frontend/src/events/ProgramPanel.tsx:68`, ouverture des actions de ligne ; confirmation ligne **203**, formulaire ligne **227**.

**Bug d'interaction confirmé.** Le formulaire et la confirmation sont rendus après toute la liste. Les actions changent leur état React sans déplacer le focus ni faire défiler vers le bloc ouvert. Avec les huit créneaux de la recette, cliquer sur la première ligne peut donc sembler ne rien faire : le nouveau bloc est sous la zone visible. Le rôle `alertdialog` ne fournit pas à lui seul la gestion du focus.

**Scénario reproductible :** à 375 px, afficher huit créneaux, puis cliquer « Modifier » ou « Supprimer » sur le premier. Le focus reste sur le bouton de cette ligne ; le formulaire ou la confirmation se trouve après les huit créneaux. Au clavier, il faut parcourir les commandes des lignes suivantes pour l'atteindre. Le besoin n'est pas limité aux valeurs extrêmes des textes.

**Preuve locale :** ProgramEditor réel dans jsdom, bouton déclencheur focalisé puis cliqué : focus toujours sur ce bouton, hors du formulaire et hors de la confirmation. Mesures Edge du HTML issu de ces états, CSS du build local, huit créneaux avec textes ordinaires : formulaire et confirmation commencent à **1 355 px**, pour une zone visible de **807 px**, défilement initial **0**. Avec les textes aux bornes autorisées, la confirmation se trouve à **7 275 px**. Le cadre reste à **375/375 px** : il s'agit d'accès au bloc ouvert, pas d'un débordement horizontal. PROGRESS signalait déjà la confirmation sous la liste ; cette revue en confirme l'effet sur l'interaction.

**Correctif minimal :** amener le focus vers un titre ou un contrôle adapté du bloc ouvert et le rendre visible, puis restituer le focus au déclencheur à l'annulation, ou à une cible cohérente après suppression. Une confirmation dans une fenêtre accessible ou directement près de la ligne est aussi possible. Ajouter des assertions de focus pour Modifier/Supprimer/Annuler et une recette mobile avec une liste complète ; le test existant prouve la présence de la confirmation, sans prouver qu'elle devient accessible immédiatement.

**Fréquence et suites :** cas nominal avec plusieurs créneaux, particulièrement visible sur mobile ; pas rare. Aucun impact sur les données ni les contrats futurs, mais gêne directe dans la gestion du programme. Correction conseillée avant fusion.

## Points vérifiés sans remarque

- **Validation et règles :** heures strictes `date_format:H:i`, bornes testées 00:00/23:59, secondes et 24:00 refusées ; longueurs serveur pour les quatre textes ; champs facultatifs vides normalisés. Un PATCH fusionne ses valeurs avec le créneau relu avant de vérifier fin > début. Le chevauchement utilise les deux inégalités strictes, dans le même événement, en excluant le créneau modifié ; contigus permis. Déplacer les horaires modifie bien l'ordre de lecture.
- **Concurrence :** pour les trois mutations, transaction et verrou événement d'abord, relecture de l'archivage, puis verrou du créneau rattaché. Les contrôles de plage et de chevauchement suivent ces verrous ; aucun ancien état de créneau n'est réutilisé depuis le contrôleur. Trois tentatives et traduction des erreurs 1213/1205 en 409, selon les services existants. Les tests à deux connexions vérifient une attente de verrou InnoDB, pas seulement une durée écoulée.
- **Droits :** lectures administratives protégées par rôle administrateur/CME/Direction et `program.view`, hors du groupe `events.manage` ; écritures par rôle administrateur/CME et `program.manage`. Entreprise et apprenant refusés même inscrits. Créneau d'un autre événement introuvable ; `event_id` du corps n'entre pas dans les valeurs modifiables. Direction sans commande d'écriture ; menu et route `/programme` réservés aux rôles prévus.
- **Données participantes :** programme ajouté par MyEventController après les vérifications existantes de participation/inscription, avec l'identifiant de l'événement effectivement autorisé. Les réponses `null` restent `null`. Projection explicite des sept champs publics, sans contact, recruteur, identifiant de connexion, CV ou évaluation. Le contexte partagé des fiches de connexion n'est pas enrichi par erreur.
- **Archivage et suppression serveur :** archivage interdit les trois écritures ; terminé non archivé reste modifiable. La cascade efface le programme lors d'une suppression d'événement autorisée, sans changer les conditions de suppression existantes. Aucun lien avec passages multiples, évaluations, statistiques ou exports.
- **Audit :** trois actions et libellés en catégorie Événements ; sujet événement avec libellé conservé et identifiant de créneau. Création avec nouvelles valeurs, suppression avec anciennes valeurs, modification limitée aux changements effectifs ; aucune trace de succès sur refus ou modification sans effet. L'échec du journal annule l'écriture du créneau dans la même transaction.
- **État frontend :** cache identifié par événement ; composants remontés par identifiant pour effacer brouillon, confirmation et messages au changement de contexte. Une ancienne lecture n'est pas présentée dans le nouvel événement. Le verrou de soumission bloque le double clic. Les saisies restent sur refus ; succès d'écriture distingué de l'échec de relecture, qui conserve l'annonce de réussite et ajoute un avertissement.
- **Erreurs de lecture :** erreur complète sans données et avertissement avec données sont exclusifs, également après `null`. L'accueil entreprise reçoit cette distinction. Retour réussi à `null` supprime l'ancien programme ; vide et aucun événement restent distincts. Les textes sont rendus comme du texte, sans interprétation HTML.
- **Coordonnées masquées :** conformément à la nouvelle décision du 01/12, latitude et longitude sont absentes de l'état et du corps envoyé par EventForm (`EventsPage.tsx:59`), plutôt qu'envoyées à `null`. Le nouveau test part de coordonnées fictives non nulles et vérifie leur absence du formulaire et du PATCH. Côté serveur, les règles n'imposent pas leur présence lorsque les deux sont omises ; `EventService::assertCoordinates` conserve alors les valeurs relues, et `fill($data)` ne change que les attributs reçus. Les coordonnées existantes ne sont donc pas effacées par cette modification. Cette conclusion sur la conservation repose sur la lecture du service ; le test frontend simule l'API et ne prouve pas à lui seul une persistance en base. Recherche dans `frontend/src`, `backend/app` et `backend/resources` : aucun autre écran, carte ou vue ne consomme ces coordonnées ; restent le type API, la projection administrative, le modèle, la validation et le journal. Aucun changement de ces contrats ou de la base n'est nécessaire.
- **Mobile :** lecture participante avec huit créneaux, salle de 150 caractères, intervenants de 255 caractères et description de 1 000 caractères sans espace : cadre **375 px**, défilement **375 px** dans Edge. Même absence de débordement horizontal sur les états de confirmation et de modification mesurés. Ces contrôles ne constituent pas un audit exhaustif d'accessibilité.

## Tests et validation

**Exécutés lors de cette actualisation :**

- `npm test -- src/events src/layout/navigation.test.tsx` : **4 fichiers, 54 tests réussis**, code de sortie **0**, dont le nouveau scénario de coordonnées non envoyées.
- Lecture du delta EventsPage/events.test, de la décision ajoutée, du chemin de mise à jour serveur et recherche des usages des coordonnées. Relecture des mécanismes des deux constats : inchangés.

**Exécutés au premier passage de cette revue, non relancés à l'actualisation :**

- Avant lancement backend, `docker ps --no-trunc` : uniquement MySQL et Mailpit actifs, aucune autre commande `php artisan test`. Une seule suite lancée : `docker compose run --rm -T php php artisan test tests/Feature/Events` : **133 tests réussis, 665 assertions**, durée **366,00 s**, code de sortie **0**. Inclut les **45 tests ProgramTest**, les **4 tests ProgramConcurrencyTest** et les régressions Events/T-45.
- `npm test -- src/events src/layout/navigation.test.tsx` : **4 fichiers, 53 tests réussis**, code de sortie **0**.
- Reproductions jsdom des deux constats avec les composants et hooks réels, QueryClient et réponses HTTP fictives ; aucune modification des sources ou ajout de test dans le dépôt.
- Mesures Edge sans interface, profil temporaire isolé, CSS du build local et HTML issu des composants rendus dans les états décrits. Aucun compte de démonstration ni appel de l'API métier ; aucune donnée réelle injectée.

**Communiqués dans PROGRESS, non rejoués ici :** Pint et PHPStan sans erreur ; frontend lint, **207 tests** et build réussis après le retrait des coordonnées ; suite backend rapide `--exclude-group=lent` : **712 tests, 3 799 assertions** ; quatre tests ProgramConcurrencyTest réussis séparément. Les vérifications rouges annoncées et la recette sur comptes de démonstration sont également communiquées, pas répétées par le relecteur.

La suite backend complète avec tous les groupes est annoncée **à lancer seule avant la PR** dans PROGRESS ; elle n'est pas couverte par la suite Events de cette revue. L'audit est fondé sur le diff local non commité ; aucune fusion n'a été effectuée. Les tests ciblés existants passent malgré les deux défauts d'écran reproduits ; les scénarios de non-régression à ajouter sont indiqués dans les constats.

## Verdict

**À fusionner après corrections mineures.** Aucun défaut majeur ni fuite établi dans le calcul, les droits et le périmètre serveur. Corriger la transition en lecture seule après archivage côté administrateur et l'accès immédiat aux blocs de modification/suppression. Exécuter aussi la suite backend complète requise avant la PR.
