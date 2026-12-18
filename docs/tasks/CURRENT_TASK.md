# Tâche courante – T-40b (JD-46) : espace apprenant, « Mes passages »

Branche prévue : `feature/T-40b-mes-passages` (base `develop`, `7c90c55`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint **S6**. Séparée de T-40 le 01/12.

## Références

- CDC V2 **APP-02 « Consulter mes passages »** : liste de ses passages — entreprise rencontrée, événement, date et heure ; **aucune évaluation, suite envisagée ni commentaire** (PC-12) ; un apprenant n'accède jamais aux passages d'un autre ; **aucune donnée d'évaluation renvoyée par l'API** à un compte apprenant.
- CDC **RG-EVA-04** (évaluation jamais visible par l'apprenant), **PC-04 (apprenant)** et **PC-12** (l'apprenant voit les entreprises qui l'ont rencontré et l'heure de chaque passage ; pas de notification quand il est évalué ; pas de statistiques), **APP-00** (« Mes passages » accessible par le menu), matrice des droits.
- DECISIONS **01/12 « Espace apprenant (T-40) »** : la mention « **Rencontrée / Pas encore rencontrée** » sur la page Entreprises arrive avec « Mes passages » (JD-46).
- Code existant : espace apprenant (T-40) — `LearnerDayPage.tsx`, `LearnerCompaniesPage.tsx`, `learner/LearnerCompanyCard.tsx`, `GET /me/learner-event` (`MyEventController::learner`, `EventParticipationService::learnerView`) ; menu de l'apprenant dans `AppLayout.tsx` (« Mes passages » annoncé pour JD-46) ; passages (`passages`, statuts `a_evaluer`, `evalue`, `annule`).

## Points à trancher (proposés le 18/12) — **validés le 18/12**, tels que proposés

1. **Périmètre** : tous les passages de l'apprenant, **tous événements confondus** (historique, APP-02), du plus récent au plus ancien, regroupés par événement (nom et date de l'événement en titre).
2. **Passages annulés** : **jamais affichés** (un passage annulé ne compte plus, RG-STAT-01).
3. **Contenu d'une ligne** : nom (et logo s'il existe) de l'entreprise, **date et heure** du passage (heure du Maroc). **Aucun statut** (« À évaluer », « Évalué » révéleraient l'existence d'une évaluation), aucune suite, opportunité, niveau, étiquette, commentaire, recruteur ni entretien complémentaire.
4. **Plusieurs passages avec la même entreprise** : chacun est listé (un passage = une rencontre), avec la mention « 2e passage », etc.
5. **API** : nouvelle route `GET /me/learner-passages` (rôle apprenant), réponse en **liste blanche** (identifiant du passage, entreprise : id, nom, logo présent ; événement : id, nom, date ; heure de début) ; jamais d'autre apprenant ; tests qui vérifient les **clés exactes** de la réponse (aucun champ d'évaluation) et les refus des 4 autres rôles.
6. **Page Entreprises et « Ma journée »** : pastille **« Rencontrée »** sur les entreprises de l'événement courant déjà rencontrées (au moins un passage non annulé), « Pas encore rencontrée » sinon (décision du 01/12) ; filtre « Rencontrées / Pas encore rencontrées » sur la page Entreprises. Calcul côté serveur, dans `GET /me/learner-event` (champ `met` par entreprise), sans aucune donnée d'évaluation.
7. **Menu** : onglet **« Mes passages »** dans la barre du bas de l'espace apprenant, entre « Entreprises » et « Mon CV ». **Précision du 18/12** (revue du plan) : l'espace apprenant n'a pas de menu latéral ; la même barre du bas sert sur téléphone et sur ordinateur.
8. **États** : aucun passage → message « Vous n'avez encore rencontré aucune entreprise. » avec un lien vers « Entreprises » ; erreur → « Réessayer ». Pas d'actualisation automatique (hors décision du 16/12).
9. **Hors périmètre** : notifications (T-41), statistiques pour l'apprenant (interdites, PC-12), export ; aucune nouvelle permission (rôle apprenant), aucune nouvelle dépendance.

## Critères d'acceptation

- L'apprenant ouvre « Mes passages » et voit ses passages (entreprise, événement, date et heure), sans aucune donnée d'évaluation, ni à l'écran ni dans la réponse de l'API.
- Un apprenant ne voit jamais les passages d'un autre ; l'administrateur, la CME, la Direction et l'entreprise n'accèdent pas à cette route.
- Les entreprises de l'événement courant affichent « Rencontrée » ou « Pas encore rencontrée ».
- Tests serveur (clés exactes, droits des 5 rôles, annulés exclus, plusieurs passages), tests de l'écran, mutations, recette navigateur sur données fictives (375 px d'abord, puis 1280 px).
