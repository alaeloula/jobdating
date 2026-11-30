# Tâche courante – T-23 (JD-25) : liste des apprenants côté entreprise

Branche : `feature/T-23-apprenants-entreprise` (base `develop`, `51ae72d`).

Pas de `US-XXX.md` pour cette tâche : ce fichier sert de référence (processus du 14/11).

## Références

- CDC V2 : **ENT-02** (RG-ENT-01 à 05), ENT-04 étape 2, UX-04, PC-04 (entreprise), PC-15, PC-38.
- DECISIONS du 23/11 : l'entreprise voit **uniquement l'événement courant**, sans sélecteur ; si elle n'y participe pas, un message l'explique.
- Maquettes : `entreprise-02-recherche-apprenants.png` (mobile), `entreprise-ordi-02-apprenants-fiche.png` (ordinateur).

## Périmètre proposé

- Écran **« Apprenants »** de l'espace entreprise (menu Accueil · Apprenants · Mes passages ; « Mes passages » arrive avec T-33).
- Seuls les apprenants **inscrits à l'événement courant** (`event_learners`, non retirés), et seulement si l'entreprise **participe** à cet événement. Contrôle **côté serveur** (nouvelle route réservée à l'entreprise, policy).
- **Recherche pendant la frappe** sur le nom, le prénom et l'e-mail (RG-ENT-05) : majuscules et accents ignorés, saisie partielle, « prénom nom » **et « nom prénom »**.
- **Filtres** (RG-ENT-03) : filière, campus, classe, promotion ; « CV disponible ».
- Pour chaque apprenant : **initiales** (pas de photo), prénom et nom, e-mail du badge, filière, campus, classe ; badge **« CV disponible »**.
- Compteur « N apprenants inscrits correspondent » ; pagination **100 au plus** (RG-ENT-04) ; message « Aucun résultat ? L'apprenant n'est peut-être pas inscrit à l'événement : orientez-le vers l'équipe CME. »
- Mobile (cartes, 375 px) et ordinateur (tableau), comme les maquettes.
- Jamais affichés : téléphone, CNIE (PC-15), compétences, évaluations des autres entreprises.

## Hors périmètre

- **Fiche apprenant et CV** (ENT-03) → **T-24**.
- « Démarrer l'entretien », passages → **T-30** ; « Mes passages » → **T-33**.

## Points tranchés le 30/11

1. Badge **« Rencontré × n »** et filtres « Rencontré / Pas encore rencontré » : livrés avec **T-30** (création des passages) ; rien sur « rencontré » en T-23.
2. **Avant le jour J** : liste **visible** dès que l'entreprise participe à l'événement courant. **Après le jour J** : liste **ouverte** tant que l'événement reste courant (**écart avec RG-ENT-01**, `DECISIONS.md` du 30/11) ; fiche et CV après le jour J tranchés avec T-24.
3. Apprenants **désactivés** (et supprimés) : **masqués**.
4. Pas de photo : **initiales**, comme les maquettes.
5. **Rien de cliquable** avant T-24 (la fiche arrive avec T-24).
6. Tri : nom puis prénom.
7. Filtres : référentiels **inactifs inclus**, marqués « (inactive) ».

Plan : `docs/tasks/PLAN-T-23.md` **v1.1** (revue Codex du plan traitée ; contre-revue demandée).

## Points prévus sans question

- « nom prénom » ajouté à la recherche commune (profite aussi à la liste CME).
- Recherche lancée après une courte pause de frappe (≈ 300 ms) ; réponses tardives ignorées.
- Tests : droits des 5 rôles (seule l'entreprise participante y accède), apprenant non inscrit ou retiré absent, entreprise d'un autre événement, filtres (chaque filière exacte), recherche (accents, majuscules, ordre, partielle, e-mail), pagination plafonnée, aucune donnée interdite dans la réponse ; frontend : états de chargement, erreur + Réessayer, aucun résultat, non participante.

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
