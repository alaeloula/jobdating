# Tâche courante – T-15 (JD-20) : programme de l'événement

Branche : `feature/T-15-programme` (base `develop`, `c179972`).

Pas de `US-XXX.md` pour cette tâche : ce fichier sert de référence (processus du 14/11). Le programme a été partagé par le responsable technique le 01/12 (capture du tableau « Déroulé et planning de la journée (28 janvier 2027) ») : il sert d'exemple et de recette, il n'est **pas** saisi par le code.

## Références

- CDC V2 : **ADM-08** (RG-PRG-01 à 03), APP-00 (« Ma journée » : programme de la journée), APP-01, ENT-01, matrice des droits (gérer : administrateur et CME ; consulter : tous, entreprise et apprenant pour leurs événements), modèle `event_program_items` (id, event_id, début, fin, libellé, description).
- DECISIONS du 23/11 : entreprise et apprenant voient uniquement l'événement courant.
- Permissions existantes : `program.manage` (administrateur, CME), `program.view` (tous les rôles).
- Maquette : `admin-02-evenement-programme.png` (bloc « Programme de la journée » : début, fin, libellé, Modifier, Supprimer, « Ajouter un créneau »).

## Périmètre

- **Gestion** : administrateur dans la page « Événements », CME dans une page « Programme » (événement courant) : ajouter, modifier, supprimer un créneau : heure de début, heure de fin, libellé, description, **salle**, **intervenants** ; ordre par heure de début (pas de chevauchement, donc pas de réordonnancement manuel).
- **Règles** : RG-PRG-01 (aucun chevauchement, message explicite ; deux créneaux qui se touchent sont permis), RG-PRG-02 (fin après début), RG-PRG-03 (aucun lien avec les passages ni les statistiques).
- **Consultation** : apprenant (« Ma journée »), entreprise (accueil), Direction (page « Programme », lecture seule), administrateur et CME ; entreprise et apprenant : événement courant seulement.
- Journal d'audit des ajouts, modifications et suppressions.

## Hors périmètre

- La ligne « Veille de l'événement — Organisation des salles » (logistique interne, sans horaire).
- La saisie du programme du 28/01/2027 : faite par le responsable technique depuis l'écran (recette).

## Points tranchés le 01/12

1. Champs : ceux du CDC **plus salle et intervenants** (facultatifs) — `DECISIONS.md` du 01/12.
2. « Veille de l'événement » : **hors programme**.
3. Affichage : gestion administrateur / CME ; « Ma journée » (apprenant) ; accueil entreprise ; consultation Direction.
4. Saisie du programme réel : par le responsable technique, depuis l'écran.
5. Après la revue du plan : programme **indicatif** ; heures sans date ; ordre par heure de début (modifier les horaires pour réordonner) ; créneaux contigus permis ; archivé en lecture seule ; page « Programme » pour CME et Direction — `DECISIONS.md` du 01/12.

**Remarque** : l'événement courant de la base locale est daté du 25/12/2026, le programme partagé du 28/01/2027 : la date de l'événement relève de l'administration (T-14), pas de T-15.

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
