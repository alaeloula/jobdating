# Tâche courante – T-62 (JD-42) : espace Direction en lecture seule et actualisation automatique

Branche prévue : `feature/T-62-direction` (base `develop`, `e309979`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint **S6**. Tâche suivante : T-40b.

## Références

- CDC V2 **3.1 « Direction (lecture seule) »** : suivre le JobDating sans intervenir ; consultation du tableau de bord global, des statistiques par entreprise et par apprenant, du programme, des entreprises, des apprenants (fiches et CV validés), des passages, évaluations et commentaires ; **export Excel** avec les mêmes filtres que l'administrateur ; **aucun bouton d'action** ; consultations de CV et exports tracés.
- CDC **3.2** (matrice des droits, colonne Direction), **5.2 STAT-01** (tableau de bord général), RG-ACC-01 à 04.
- DECISIONS **16/12 « Actualisation automatique »** : Statistiques, Tableau de bord et Suivi des passages relus **toutes les 60 s**, seulement si l'onglet est visible, **jamais pendant une saisie**.
- Choix de l'utilisateur du 17/12 : le Tableau de bord (`/pilotage`) affiche la **vue globale des statistiques** ; la page **Entreprises** est ouverte à la Direction **en lecture seule**.
- Code existant :
  - permissions de la Direction déjà prévues (`Role::Direction` : `dashboard.global`, `stats.companies`, `stats.learners`, `evaluations.view`, `exports.create`, `companies.view`, `follow_up.view`, …) ;
  - routes `/stats/*` réservées aux rôles administrateur et CME (`role:administrateur|cme`, commentaire « Direction : T-62 ») ; écran `/statistiques` (`StatsPage.tsx`, `stats/`) masqué pour la Direction ;
  - `/pilotage` : page vide (`HomePage.tsx`) pour l'administrateur, la CME et la Direction ;
  - entreprises : routes de lecture réservées à `companies.manage` ou `companies.profiles_manage` ; écran `CompaniesPage.tsx` (administrateur, CME) ;
  - suivi des passages (T-44) déjà en lecture pour la Direction (`FollowUpsPage.tsx`).

## Points à trancher (proposés le 17/12) — **validés le 17/12**, tels que proposés

1. **Statistiques pour la Direction** : ouvrir les routes `/stats/*` et l'export des statistiques au rôle Direction (mêmes permissions qu'aujourd'hui) ; menu « Statistiques » affiché pour la Direction. Rien ne change pour l'administrateur et la CME.
2. **Tableau de bord `/pilotage`** (administrateur, CME, Direction) : reprend la **vue globale** des statistiques (compteurs, répartitions, classements), filtrée sur **l'événement en cours** (ou le dernier événement s'il n'y en a pas en cours), avec un lien « Voir les statistiques détaillées » qui ouvre `/statistiques` avec ce filtre. Pas de barre de filtres sur le tableau de bord. Les **alertes STAT-06** restent pour T-42.
3. **Entreprises pour la Direction** : liste et fiche en **lecture seule** (`/entreprises`), sans bouton (création, modification, logo, désactivation, mot de passe, import) ; côté serveur, lecture ouverte au rôle Direction avec `companies.view`, sans élargir l'entreprise ni l'apprenant (qui ont aussi `companies.view` pour leur propre périmètre). La Direction ne voit **ni l'identifiant de connexion, ni l'état du compte, ni l'e-mail de connexion** de l'entreprise (gestion des comptes interdite, CDC 3.1) ; elle voit le nom, le logo, les profils recherchés, les filières et les contacts publics de la fiche.
4. **Actualisation automatique (60 s)** sur Statistiques, Tableau de bord et Suivi des passages, pour **tous les rôles** qui ont ces écrans :
   - seulement si l'onglet est **visible** ; au retour sur l'onglet, une relecture immédiate si la dernière date de plus de 60 s ;
   - **jamais pendant une saisie** : pause tant qu'une fenêtre ou un volet de modification est ouvert (statut, commentaire du suivi) ou qu'un champ de recherche a le focus ; reprise ensuite ;
   - jamais de « clignotement » : les chiffres affichés restent jusqu'à la nouvelle réponse ; une relecture en échec garde les chiffres et affiche discrètement « Actualisation impossible, nouvel essai dans 60 s » ;
   - indication discrète « Mis à jour à hh:mm » ;
   - les volets de détail (entreprise, apprenant) se relisent aussi, avec les protections existantes (aucun ancien chiffre présenté comme à jour) ; **précision du 17/12** (après la 2e contre-revue du plan) : la **fiche du suivi ouverte ne se relit pas seule**, seule la liste du suivi se relit.
5. **Lecture seule partout pour la Direction** : vérification écran par écran qu'aucun bouton d'action n'apparaît (Statistiques, Tableau de bord, Entreprises, Apprenants, fiche et CV, Programme, Suivi des passages) ; les droits restent vérifiés par le serveur (tests des 5 rôles).
6. **Journal** : les exports et consultations de CV de la Direction sont déjà tracés (T-21, T-61) ; aucun nouvel événement d'audit.
7. **Hors périmètre** : alertes STAT-06 (T-42), notifications (T-41), conventions de partenariat (T-66), aucune nouvelle permission, aucune nouvelle dépendance (actualisation par TanStack Query, déjà présent).

## Critères d'acceptation

- La Direction se connecte sur `/pilotage` et voit la vue globale de l'événement en cours ; elle ouvre Statistiques (3 onglets, volets, export Excel), Entreprises, Apprenants, Programme et Suivi des passages, **sans aucun bouton d'action**.
- Les routes d'écriture restent refusées à la Direction (403) ; l'entreprise et l'apprenant n'obtiennent rien de plus.
- Les trois écrans se relisent seuls toutes les 60 s quand l'onglet est visible, jamais pendant une saisie, sans effacer les chiffres affichés.
- Tests serveur (droits des 5 rôles, champs masqués) et écran (actualisation : minuterie, onglet caché, saisie en cours, échec), mutations, recette navigateur sur données fictives à 1280 et 375 px.
