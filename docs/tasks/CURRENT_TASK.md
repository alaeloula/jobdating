# Tâche courante – T-33 (JD-30) : tableau de bord entreprise et « Mes passages »

Branche : `feature/T-33-mes-passages` (base `develop`, `8834ac5`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint S4 « Rencontre et évaluation ».

## Références

- CDC V2 : **ENT-01** (tableau de bord), **ENT-07** (Mes passages : RG-ENT-07, RG-ENT-08, critères d'acceptation), RG-STAT-01 et RG-STAT-02 (comptage), ENT-06 (Compléter / Modifier), ENT-09 (export : T-61).
- Maquettes : `entreprise-01-accueil`, `entreprise-07-mes-passages`, `entreprise-09-apres-evenement`, `entreprise-ordi-01-accueil`, `entreprise-ordi-04-mes-passages`.
- DECISIONS : **23/11** (T-14 : l'entreprise voit **uniquement l'événement courant**, sans sélecteur ni historique des années précédentes ; remplace l'« événement sélectionné » d'ENT-01 et RG-ENT-08), 30/11 (T-23 / T-24 : liste et fiches ouvertes après le jour J tant que l'événement reste courant), 03/12 (T-30), 04/12 (T-31, T-32).
- Code : accueil entreprise `CompanyHomePage` (événement, emplacement, programme) ; `PassageService`, `CompanyMeetings` (comptage des rencontres non annulées) ; `MyPassageController` (`/me/passages`) ; écran d'entretien et ses modes (T-32) ; menu entreprise `AppLayout`.

## Ce que dit la référence

- **Tableau de bord** : événement et emplacement ; compteurs passages / apprenants distincts / « À évaluer » (accès direct à « Mes passages ») ; derniers passages ; accès principal pour démarrer un passage (maquette : « Rechercher un apprenant »). Aucune participation → message.
- **Mes passages** : compteurs ; onglets Tous · À évaluer · Évalués ; une ligne par passage (apprenant, filière, heure, suite envisagée, statut) ; « Compléter » / « Modifier » ; passage annulé jamais affiché ; tri du plus récent au plus ancien ; vue « par apprenant » ; filtres ; totaux selon RG-STAT-01 et 02.
- Critères : un entretien démarré apparaît tout de suite en « À évaluer » ; « Compléter » rouvre l'évaluation pré-remplie ; le tableau de bord **et l'écran de recherche** rappellent le nombre de passages « À évaluer ». « 3 passages – 1 apprenant » après trois passages avec le même apprenant.

## Points à trancher (proposés le 07/12)

1. **Événement** : uniquement l'événement courant, **sans sélecteur** (décision du 23/11), bien que la maquette ordinateur montre « Événement ▾ ».
2. **Export** : le bouton « Exporter (Excel) » de la maquette relève d'ENT-09 / **T-61** ; il n'est pas affiché dans T-33.
3. **Filtres** : onglets de statut, **filière**, **campus** et **suite envisagée** (comme la maquette, plus le campus du CDC). La **période** n'est pas proposée : l'événement dure un jour. Pas de pagination (quelques dizaines de passages au plus par entreprise et par jour) ; recherche par nom en plus ?
4. **Vue par apprenant** : une ligne par apprenant distinct (nom, filière, nombre de passages, heure et statut du dernier passage, bouton vers ce dernier passage).
5. **Compteurs** : passages, apprenants distincts, « À évaluer » ; le quatrième compteur « retenu » de la maquette ordinateur (hors CDC) est-il gardé ?
6. **Tableau de bord** : conserve l'accueil actuel (événement, emplacement, programme) et ajoute, selon les maquettes 01 et 09 : grand bouton « Rechercher un apprenant » (= « Nouveau passage » du CDC), bandeau « N entretiens à évaluer avant la fin de la journée · Voir », compteurs « Votre journée », **5 derniers passages** cliquables (ouvrent le passage). Après le jour J : carte « L'événement est terminé » (maquette 09) avec « N passages sont restés « À évaluer » » et « Voir mes passages ».
7. **Menu et recherche** : entrée « **Mes passages** » dans le menu entreprise (ordinateur et barre du bas sur téléphone) avec une **pastille** du nombre « À évaluer » ; rappel de ce nombre sur l'écran « Apprenants » (critère ENT-07).
8. **Après le jour J** : la liste reste consultable ; les boutons deviennent « Voir le passage » / « Voir l'évaluation » (comme la fiche, T-32).
9. **Ligne d'un passage** : rang du passage quand un apprenant est rencontré plusieurs fois (« 2e entretien », maquette ordinateur) ; suite envisagée et opportunités (« Retenu · Stage de pré-embauche »).

## Hors périmètre

- Export (T-61) ; régularisation par l'administrateur (T-43) ; suivi CME (T-44) ; test de bout en bout mobile (T-34).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
