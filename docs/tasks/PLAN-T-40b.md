# Plan T-40b (JD-46) : espace apprenant, « Mes passages »

Version **v1.2** (18/12/2026). v1.1 : revue Codex du plan (`docs/reviews/REVIEW-PLAN-T-40b.md`, « Plan à revoir » : 1 majeur, 4 mineurs, 1 suggestion — « revue, constat n »). v1.2 : contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-40b.md`, « Plan validé après corrections mineures » : 3 précisions de tests — « contre-revue, constat n »). Branche `feature/T-40b-mes-passages` (base `develop`, `7c90c55`).
Tâche : `docs/tasks/CURRENT_TASK.md` (9 points validés le 18/12).
Références : CDC APP-00, APP-02, RG-EVA-04, PC-04 (apprenant), PC-12, matrice des droits ; DECISIONS 01/12 (T-40).

## 1. Décisions (validées le 18/12)

1. Tous les passages de l'apprenant, tous événements, du plus récent au plus ancien, regroupés par événement.
2. Passages annulés jamais affichés (ni comptés dans « Rencontrée »).
3. Une ligne : entreprise (nom, logo s'il existe), date et heure (Maroc). Aucun statut ni donnée d'évaluation.
4. Plusieurs passages avec la même entreprise : chacun listé, avec « 2e passage », etc.
5. API `GET /me/learner-passages`, liste blanche, rôle apprenant.
6. « Rencontrée / Pas encore rencontrée » sur les entreprises de l'événement courant (page Entreprises et « Ma journée »), filtre sur la page Entreprises ; calcul serveur dans `GET /me/learner-event`.
7. Onglet « Mes passages » entre « Entreprises » et « Mon CV », dans la **barre du bas**, sur téléphone comme sur ordinateur (précision de l'utilisateur du 18/12, revue, constat 2 : pas de menu latéral).
8. Aucun passage : message et lien vers « Entreprises » ; erreur : « Réessayer » ; pas d'actualisation automatique.
9. Hors périmètre : notifications, statistiques, export ; aucune permission ni dépendance nouvelle.

## 2. Backend

### 2.1 Lecture (`App\Services\Passages\LearnerPassageList`, nouveau)

- Entrée : l'apprenant **du compte connecté** (`Learner::where('user_id', …)`), jamais un identifiant reçu dans la requête (RG-ACC-02, RG-ACC-04). Compte apprenant sans fiche `learners` : liste vide.
- Passages de cet apprenant via **`Passage::counted()`** (non annulés), tous événements, avec l'entreprise et l'événement (chargement groupé, nombre de requêtes constant). **Aucune jointure ni lecture des évaluations, ni de `status` au-delà de l'exclusion des annulés, ni de `ended_at`** (revue, constat 1) : la finalisation ou l'évaluation d'un passage ne change RIEN aux réponses de l'apprenant (présence, heure, ordre, rang, `met`).
- Tri : événement le plus récent d'abord (`events.date` décroissante, puis `events.id` décroissant), puis `started_at` décroissant, puis `passages.id` **décroissant** (revue, constat 5).
- **Rang** du passage avec la même entreprise (« 2e passage ») : calculé sur les passages non annulés de ce couple apprenant / entreprise, **tous événements**, par `started_at` puis `passages.id` **croissants** (deux passages à la même seconde : rang déterministe).
- Entreprise dont le compte est désactivé depuis : le passage reste affiché avec le **nom de la fiche entreprise conservée** (une fiche ayant un passage ne peut pas être supprimée physiquement), sans élargir la liste des entreprises présentes de « Ma journée » (revue, constat 4).
- Périmètre distinct de « Ma journée » : l'historique couvre **tous** les événements, même si l'apprenant a été retiré de l'événement courant (« Ma journée » vide) ou si l'événement est archivé ; aucun événement courant n'empêche pas l'historique.

### 2.2 API

- Route `GET /me/learner-passages` dans le groupe authentifié : `role:apprenant` (aucune nouvelle permission) ; contrôleur `MyLearnerPassageController@index`.
- Réponse (`LearnerPassageResource`, **liste blanche**) : `{ data: [ { event: { id, name, date }, passages: [ { id, started_at, rank, company: { id, name, has_logo } } ] } ] }`. **Absents** : statut, heure de fin, évaluation et tout champ dérivé, recruteur, entretien complémentaire, auteur, annulation.
- **Formats** (revue, constat 5) : `started_at` en ISO 8601 **avec décalage** (`2026-12-15T10:42:00+00:00`), `event.date` en date civile `YYYY-MM-DD`.
- Aucun paramètre d'identifiant n'est lu : `?learner_id=` d'un autre apprenant est ignoré (test).
- `GET /me/learner-event` : chaque entreprise reçoit `met` (booléen) = au moins un passage **`counted()`** de l'apprenant avec cette entreprise **dans l'événement courant**. Calcul **groupé** : une seule lecture des identifiants d'entreprises rencontrées (`whereIn` sur la liste déjà autorisée), jamais une requête par entreprise (revue, constat 6). Aucun autre champ ajouté.
- Logo : route existante `GET /companies/{id}/logo` (déjà ouverte à `companies.view`, que l'apprenant possède) ; inchangée.

### 2.3 Tests (`tests/Feature/Learners/LearnerPassagesTest.php`, nouveau)

- **L'évaluation ne change rien** (revue, constat 1 ; contre-revue, constat 1) : les deux réponses sont lues **à trois moments** — au démarrage du passage, **après une première sauvegarde de l'évaluation alors que le passage reste `a_evaluer`**, puis après finalisation — et comparées à la **même référence** (passage présent et `met: true` dès la première lecture). Même passage d'abord `a_evaluer`, puis finalisé (heure de fin distincte) et entièrement évalué (suite, opportunité « Autre » et texte, niveaux, étiquettes, commentaire, recruteur, entretien complémentaire) → les deux réponses (`/me/learner-passages` et `/me/learner-event`) sont **identiques** avant et après (clés à tous les niveaux et valeurs : présence, `started_at`, ordre, rang, `met: true`). Un second passage dont l'ordre de finalisation diverge de l'heure de début rend le test du tri sensible. L'annulation de la dernière rencontre valable retire sa ligne et fait passer `met` à `false`.
- Clés **exactes** à tous les niveaux.
- Annulés exclus ; deux événements, ordre ; plusieurs passages avec la même entreprise (rangs 1, 2, 3 en comptant les autres événements, un annulé plus ancien exclu du rang) ; **deux passages à la même seconde** (rang par identifiant) ; entreprise au compte désactivé encore affichée.
- **Périmètres** (revue, constat 4) : apprenant retiré de l'événement courant B (parcours autorisé, sans passage dans B) → « Ma journée » vide, passages de l'ancien événement A encore lisibles, A archivé compris ; aucun événement courant → historique intact.
- Isolation : un apprenant ne voit jamais les passages d'un autre (`?learner_id=` ignoré) ; administrateur, CME, Direction, entreprise → 403 ; sans session → 401 ; compte apprenant sans fiche → liste vide.
- `met` (contre-revue, constat 3) : **trois entreprises visibles distinctes**, chacune avec **une seule** cause d'exclusion — (a) passage non annulé d'**un autre apprenant** dans le courant, (b) passage non annulé du bon apprenant dans un **ancien événement**, (c) passage **annulé** du bon apprenant dans le courant — attendues `false`, et un témoin `true` ; chaque prédicat (apprenant, événement courant, non annulé) est retiré séparément dans les mutations.
- Budgets de requêtes constants : historique (10 puis 30 passages) ; **« Ma journée »** (test existant de T-45 étendu avec des `met` vrais et faux à chaque volume).

## 3. Frontend

### 3.1 Page « Mes passages » (`/ma-journee/passages`, `LearnerPassagesPage.tsx`, nouveau)

- Route sous `RequireAuth roles={['apprenant']}` ; onglet « Mes passages » dans la barre du bas de l'apprenant (`AppLayout.tsx`, entre « Entreprises » et « Mon CV » ; même barre sur téléphone et sur ordinateur). Tests : ordre des 4 onglets, un seul onglet actif sur `/ma-journee/passages`, accès direct, retour par la barre ; à 375 px les 4 onglets et la dernière carte restent visibles (noms longs compris).
- Liste par événement : titre (nom, date civile `event.date` affichée telle quelle, sans conversion de fuseau) ; pour chaque passage une carte : avatar (logo, sinon initiales, et initiales si l'image ne se charge pas — `CompanyAvatar`), nom de l'entreprise, « 15/12/2026 à 10:42 » (`started_at` converti dans le fuseau `Africa/Casablanca`, quel que soit celui du navigateur), mention « 2e passage » si `rank > 1`.
- Aucun passage : « Vous n'avez encore rencontré aucune entreprise. » avec un lien vers « Entreprises » ; chargement (squelettes) ; erreur : message et « Réessayer ».
- Données : `useQuery` sur `['learner', 'passages']` avec le signal d'annulation (règle de T-62).

### 3.2 « Rencontrée » sur les entreprises

- Un seul composant `MetBadge` (d'après le booléen `met`), utilisé par **les trois présentations** (revue, constat 3) : cartes (`LearnerCompanyCard`), **lignes de la vue Liste** (`LearnerCompanyRow`, page Entreprises sur ordinateur) et « Ma journée ».
- Page Entreprises : filtre « Rencontre » (Toutes · Rencontrées · Pas encore rencontrées) dans l'adresse (`rencontre=oui|non`), comme les filtres existants (`learner/companyFilters.ts`) ; valeur inconnue → « Toutes » (normalisation existante) ; cumul avec le nom, le secteur et l'étage ; « Effacer les filtres » le remet à « Toutes ».

### 3.3 Tests de l'écran

- Liste groupée, ordre, rang, aucun texte d'évaluation (« À évaluer », « Évalué », « Retenu »…) même si la réponse en contenait par erreur — la page n'affiche que les champs listés.
- **Fuseau** (revue, constat 5) : un `started_at` qui change de jour en passant au Maroc, avec le fuseau du navigateur forcé à un autre (`TZ`) ; titre du groupe (date civile) distinct de l'heure de la rencontre.
- États vide, chargement, erreur + « Réessayer ».
- Pastille dans les **cartes, les lignes et « Ma journée »** (deux valeurs) ; filtre « Rencontre » : lien direct filtré, cumul avec les autres filtres, valeur inconnue, effacement.
- **Changement de compte** (règle de T-62 ; contre-revue, constat 2) : historique et « Ma journée » de A chargés ; connexion de B avec ses deux réponses **retenues** → aucune sentinelle de A visible dès l'ouverture ; la réponse tardive de A est livrée par le faux réseau **même après l'annulation** → toujours aucune donnée de A ; puis les réponses de B sont rendues → ses données et pastilles attendues.
- Onglet du menu ; autres rôles sans l'onglet ni l'écran (`navigation.test.tsx`).
- Mutations ciblées.

## 4. Risques et hypothèses

- **Confidentialité** : la liste blanche côté serveur protège la **projection** ; la **sélection, l'ordre, le rang et l'heure** sont indépendants de l'évaluation et de la finalisation (aucune lecture de ces données) ; tests à trois moments (démarrage, sauvegarde, finalisation) et clés exactes avec un passage entièrement évalué.
- **Hypothèse** : « Rencontrée » ne porte que sur l'événement courant (c'est la seule liste d'entreprises de l'apprenant) ; un passage d'un ancien événement n'allume pas la pastille.
- Volume : quelques passages par apprenant ; aucune pagination.

## 5. Ordre

1. Serveur : service, route, ressource, `met`, tests.
2. Aperçu visuel de « Mes passages » et de la pastille (`show_widget`).
3. Écran, tests, mutations, recette navigateur (données fictives, 375 puis 1280 px), PROGRESS, revue Codex.
