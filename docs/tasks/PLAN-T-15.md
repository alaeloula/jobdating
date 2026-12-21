# Plan T-15 (JD-20) — Programme de l'événement

Version 1.1 — 01/12/2026. Branche `feature/T-15-programme` (base `develop`, `c179972`).

Références : `docs/tasks/CURRENT_TASK.md` (points tranchés le 01/12) ; CDC **ADM-08** (RG-PRG-01 à 03), APP-00, APP-01, ENT-01, matrice des droits, modèle `event_program_items` ; DECISIONS du 23/11 (événement courant seulement pour entreprise et apprenant ; événement archivé en lecture seule) et du **01/12** (salle et intervenants) ; maquette `admin-02-evenement-programme` ; code T-14 (événements, « Ma journée », accueil entreprise).

Historique : v1.0 → revue Codex `docs/reviews/REVIEW-PLAN-T-15.md` (« Plan validé après corrections mineures ») ; v1.1 : décisions 5 à 9 confirmées (DECISIONS du 01/12, programme **indicatif**), contrôle de rôle des lectures (constat 1), mutations sous verrou (constat 2), transitions frontend (constat 3), contenu du journal (constat 4). Code démarré sans contre-revue du plan (accord du 01/12).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Champs | Début, fin, libellé, description, **salle**, **intervenants** (description, salle, intervenants facultatifs) | 01/12 |
| 2 | « Veille de l'événement » | Hors programme | 01/12 |
| 3 | Affichage | Gestion : administrateur (page « Événements ») et CME (page « Programme ») ; consultation : Direction (page « Programme »), apprenant (« Ma journée »), entreprise (accueil) | 01/12 |
| 4 | Saisie du programme réel | Par le responsable technique, depuis l'écran | 01/12 |
| 5 | Heures | Heures seules (`HH:MM`, pas de date) : un événement dure une journée (CDC 8) | 01/12 |
| 6 | Ordre | Par heure de début ; pas de réordonnancement manuel (sans chevauchement, l'ordre horaire est le seul cohérent) | 01/12 |
| 7 | Créneaux contigus | Permis (12:30-12:45 puis 12:45-14:15) ; chevauchement = intervalle commun de durée non nulle | 01/12 |
| 8 | Événement archivé | Programme en **lecture seule** (comme l'événement, décision du 23/11) ; événement terminé non archivé : modifiable | 01/12 |
| 9 | CME et Direction | Page « Programme » sur l'**événement courant** ; l'administrateur gère le programme de n'importe quel événement non archivé depuis « Événements » | 01/12 |

## 2. Backend

### 2.1 Données

Migration `event_program_items` : `id`, `event_id` (clé étrangère, suppression en cascade avec l'événement), `starts_at` et `ends_at` (`TIME`), `label` (≤ 150), `description` (texte ≤ 1 000, facultatif), `room` (≤ 150, facultatif), `speakers` (≤ 255, facultatif), horodatages ; index `(event_id, starts_at)`.

### 2.2 Règles (service `ProgramService`)

- RG-PRG-02 : `ends_at > starts_at` (422, message explicite).
- RG-PRG-01 : aucun autre créneau du même événement avec `autre.début < fin` et `autre.fin > début` (le créneau modifié est exclu) → 422 « Ce créneau chevauche « Libellé » (HH:MM – HH:MM). »
- Concurrence (revue, constat 2) : **POST, PATCH et DELETE** dans une transaction : verrou de la ligne de l'événement en premier (`lockForUpdate`), relecture de son état (archivé ?), puis du créneau rattaché (PATCH, DELETE) ; pour PATCH, les champs envoyés sont fusionnés avec le créneau **relu après le verrou** et RG-PRG-01/02 contrôlées sur le résultat. Ordre des verrous événement → créneau ; reprise des interblocages comme les services existants. Le journal est écrit dans la même transaction.
- Événement archivé → 409 « Événement archivé : programme en lecture seule. »
- RG-PRG-03 : aucun lien avec les passages ni les statistiques.
- Journal d'audit (revue, constat 4) : `program.item_created` (nouvelles valeurs), `program.item_updated` (champs effectivement changés, avant / après), `program.item_deleted` (anciennes valeurs) ; sujet = l'événement ; contexte = identifiant du créneau, nom de l'événement, horaires, libellé, salle, intervenants : lisible après suppression. Libellés ajoutés dans `AuditAction`. Aucune trace si la mutation est refusée.

### 2.3 Routes

- `GET /events/{id}/program` : `program.view` **et** rôle administrateur, CME ou Direction (revue, constat 1 : `program.view` appartient aux cinq rôles) ; tout événement. L'entreprise et l'apprenant n'y accèdent pas (403) : ils reçoivent le programme de l'**événement courant** dans leurs réponses existantes. Hors du groupe `events.manage`.
- `POST /events/{id}/program`, `PATCH /events/{id}/program/{item}`, `DELETE /events/{id}/program/{item}` : `program.manage` (administrateur, CME) ; un créneau d'un autre événement → 404 ; `event_id` jamais lu dans le corps.
- `GET /events/current/program` : même contrôle (administrateur, CME, Direction) : événement courant et son programme, ou `null`.
- `GET /me/learner-event` et `GET /me/company-event` : ajout de `program` (créneaux de l'événement courant, triés) **après** les vérifications d'inscription / de participation ; réponse `null` inchangée ; la projection partagée avec les fiches de connexion (`credentialsContext`) n'est pas modifiée.

### 2.4 Réponse d'un créneau

`{id, starts_at: "HH:MM", ends_at: "HH:MM", label, description, room, speakers}`.

## 3. Frontend

- `src/events/programApi.ts` : lecture, ajout, modification, suppression.
- Composant `ProgramPanel` (maquette admin-02, bloc « Programme de la journée ») : liste triée (début, fin, libellé, salle, intervenants, description) ; en mode gestion : « Ajouter un créneau », « Modifier », « Supprimer » (confirmation), formulaire (heures `type="time"`, libellé, salle, intervenants, description), erreurs de chevauchement et de validation affichées sur le formulaire ; en lecture seule : liste seulement ; mention « Le programme est affiché aux participants. Il n'intervient ni dans les passages ni dans les statistiques. »
- Page « Événements » (administrateur) : `ProgramPanel` de l'événement sélectionné (lecture seule s'il est archivé).
- Nouvelle page « Programme » (`/programme`, menu CME et Direction) : événement courant ; gestion pour la CME, lecture seule pour la Direction ; « Aucun événement courant » sinon.
- « Ma journée » (apprenant) et accueil entreprise : section « Programme de la journée » (lecture seule, mobile d'abord) ; rien si le programme est vide (« Le programme sera bientôt publié »).
- États (revue, constat 3) : chargement, erreur + Réessayer, vide ; double clic sur Enregistrer bloqué ; requêtes identifiées par événement (clé de cache) : changer d'événement remet à zéro formulaire, confirmation et erreurs, et une réponse tardive de A ne s'affiche jamais dans B ; après une mutation, invalidation de toutes les lectures du programme (administration, courant, `/me/...`) ; une mutation réussie suivie d'un rechargement en échec est annoncée comme réussie ; saisie conservée sur 422 / 409 ; branches « aucune donnée » et « dernières informations connues » exclusives (comme T-45).
- Menu « Programme » et route `/programme` : selon le **rôle** (CME, Direction), pas selon `program.view`.
- Textes rendus comme du texte (pas de HTML).

## 4. Tests

**Backend** (`tests/Feature/Events/ProgramTest.php`) :
- droits : **cinq rôles** sur les deux lectures et les trois mutations (gestion administrateur, CME ; consultation Direction ; entreprise et apprenant refusés même inscrits au courant) ; invité 401 ;
- ajout, modification, suppression ; ordre par début ; créneau d'un autre événement → 404 ;
- RG-PRG-02 (fin = début, fin avant début) ; RG-PRG-01 : chevauchement partiel, inclus, englobant, identique → refus avec libellé ; contigus permis ; modification sans se chevaucher soi-même ;
- validation : formats d'heure, longueurs, champs facultatifs vides ;
- événement archivé → 409 sur POST, PATCH **et DELETE** ; terminé non archivé → permis ; suppression d'un événement → programme supprimé en cascade ;
- journal : trois actions, contenu (avant / après, champs changés seulement), lisible après suppression ; aucune trace sur refus ;
- « Ma journée » et accueil entreprise : programme de l'événement courant seulement, trié ; apprenant retiré et entreprise non participante : réponse vide inchangée ;
- concurrence (groupe « lent », deux connexions MySQL) : deux ajouts qui se chevauchent → un seul ; deux PATCH partiels sur le même créneau (début 09:30 / fin 09:15) → résultat valide ; écriture face à un archivage → refusée après l'archivage.

**Frontend** (`src/events/program.test.tsx`) : liste triée ; ajout, modification, suppression avec confirmation ; erreur de chevauchement affichée sur le formulaire, saisie conservée ; double clic ; mutation réussie puis rechargement en échec ; changement d'événement pendant la saisie (formulaire remis à zéro, pas de réponse tardive) ; lecture seule (Direction, archivé) ; menu selon le rôle ; « Ma journée » et accueil entreprise (programme, programme vide, `null` → erreur, succès → erreur → succès) ; états vide, chargement, erreur.

Recette : saisie par le responsable technique des huit créneaux du 28/01/2027 (dont 12:30-12:45 puis 12:45-14:15, contigus) ; vérification sur mobile (375 px) et ordinateur, avec textes longs, mots sans espace et description à sa borne (formulaire, confirmation, erreurs).

## 5. Risques et hypothèses

- Heures sans date : suffisant pour un événement d'une journée (CDC 8) ; un événement sur plusieurs jours demanderait une évolution.
- Le menu CME et Direction gagne une entrée « Programme ».
- Charge négligeable (dizaine de créneaux).

## 6. Ordre

1. Backend : migration, modèle, service, contrôleur, routes, journal, réponses « Ma journée » / accueil entreprise, tests.
2. Frontend : API, `ProgramPanel`, pages, menu, tests.
3. Contrôles (suite rapide, puis complète seule), recette, PROGRESS, prompt de revue Codex.
