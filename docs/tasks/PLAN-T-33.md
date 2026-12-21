# Plan T-33 (JD-30) — Tableau de bord entreprise et « Mes passages »

Version 1.2 — 07/12/2026 (revue Codex : `docs/reviews/REVIEW-PLAN-T-33.md`, 2 mineurs et 1 suggestion corrigés ; contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-33.md`, « Plan validé », 1 suggestion intégrée ; décisions 1 à 12 validées). Branche `feature/T-33-mes-passages` (base `develop`, `8834ac5`).

Références : `docs/tasks/CURRENT_TASK.md` (points 1 à 9 validés le 07/12) ; CDC **ENT-01**, **ENT-07** (RG-ENT-07, RG-ENT-08), RG-STAT-01, RG-STAT-02, ENT-06 ; maquettes `entreprise-01-accueil`, `entreprise-07-mes-passages`, `entreprise-09-apres-evenement`, `entreprise-ordi-01-accueil`, `entreprise-ordi-04-mes-passages` ; DECISIONS 23/11 (événement courant seul), 30/11, 03/12, 04/12 ; code T-23 (liste des apprenants, état `not_participating`), T-30 à T-32 (passages, évaluation, modes de l'écran, libellés de la fiche).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Événement | Événement **courant** seul, sans sélecteur (DECISIONS 23/11) ; entreprise non inscrite → message, aucune liste | validé 07/12 |
| 2 | Export | Pas de bouton « Exporter » (T-61) | validé 07/12 |
| 3 | Filtres | Onglets de statut ; filière, campus, suite envisagée (dont « Non renseignée ») ; ni période ni pagination. **Recherche par nom : non** (absente du CDC et des maquettes ; l'écran « Apprenants » la fournit) | validé 07/12 |
| 4 | Vue par apprenant | Une ligne par apprenant distinct : nom, filière, campus, **nombre de passages correspondant aux filtres et à l'onglet**, heure et statut du **dernier passage correspondant** (filtres et onglet compris), bouton vers ce passage. Ex. : onglet « À évaluer » → le passage à compléter, même si un passage « Évalué » plus récent existe | validé 07/12 |
| 5 | Compteurs | Passages, apprenants distincts, « À évaluer ». **Compteur « retenu » non retenu** (hors CDC ; la suite se filtre déjà) | validé 07/12 (écart à la maquette ordinateur, à inscrire dans DECISIONS) |
| 6 | Tableau de bord | Accueil actuel conservé (événement, emplacement, programme) + « Rechercher un apprenant », bandeau « N entretiens à évaluer · Voir », compteurs « Votre journée », 5 derniers passages cliquables ; après le jour J, carte « L'événement est terminé » (maquette 09) | validé 07/12 |
| 7 | Menu et recherche | Entrée « Mes passages » (barre latérale et barre du bas) avec pastille « À évaluer » ; rappel sur l'écran « Apprenants » | validé 07/12 |
| 8 | Après le jour J | Liste consultable ; boutons « Voir le passage » / « Voir l'évaluation » (mêmes libellés que la fiche, T-32) | validé 07/12 |
| 9 | Ligne | Rang (« 2e entretien ») si l'apprenant a plusieurs passages ; suite et opportunités (« Retenu · Stage fictif ») ; « — » si non renseignée | validé 07/12 |
| 10 | Rang | Calculé sur **toutes** les rencontres non annulées du couple entreprise / apprenant dans l'événement (ordre `started_at`, `id`), **avant** filtres, onglet et limite des 5 derniers ; identique à `CompanyMeetings::number` (écran du passage) | validé 07/12 |
| 11 | Profil sur téléphone | Barre du bas « Accueil · Apprenants · Mes passages » ; accès au profil par un bouton **« Mon compte »** dans l'en-tête mobile, à côté de la déconnexion | validé 07/12 |
| 12 | Contexte de l'événement | Liste et résumé renvoient l'événement (nom, date, lieu, emplacement) et une **phase** calculée par le serveur : `before`, `day`, `after` (date civile à l'heure du Maroc comparée à celle de l'événement ; même instant que `can_write` dans une réponse). Avant le jour J : ni bandeau « à évaluer », ni carte « L'événement est terminé ». Tableau de bord : si l'événement du résumé diffère de celui de l'accueil, compteurs, derniers passages et carte de phase sont **masqués** jusqu'à une relecture concordante (jamais affichés comme zéro) | validé 07/12 |

Comptage : **mêmes règles partout** (RG-STAT-01 et 02) : passages non annulés de l'entreprise dans l'événement courant ; apprenants distincts parmi ces passages ; « À évaluer » = statut `a_evaluer`. Les compteurs suivent les filtres (filière, campus, suite) ; les nombres des onglets aussi ; l'onglet ne change pas les compteurs. Badge, bandeau, tableau de bord et écran « Apprenants » utilisent le **même résumé serveur** (sans filtres) ; sous filtre, les compteurs de « Mes passages » suivent les mêmes règles sur un périmètre différent. `learners` compte des identifiants distincts ; la jointure des opportunités ne multiplie jamais passages ni totaux.

## 2. Backend

### 2.1 Service `App\Services\Passages\CompanyPassageList`

- Contexte : entreprise du compte (`PassageService::companyOf`), événement courant, participation (`event_companies`) ; sinon `not_participating`.
- Requête de base : `Passage::counted()` (non annulés), `event_id` courant, `company_id` de l'entreprise ; jointures pour filtrer par filière (classe de l'apprenant), campus, suite (`evaluations.outcome`, `none` = pas d'évaluation ou suite vide).
- `list(actor, filters, view)` :
  - **rang** (décision 10) : sous-requête de fenêtre `ROW_NUMBER() OVER (PARTITION BY learner_id ORDER BY started_at, id)` sur **toutes** les rencontres non annulées de l'entreprise dans l'événement ; filtres, onglet et limite appliqués dans la requête externe. Jamais une requête par ligne ;
  - `view=passages` : lignes triées `started_at` desc, `id` desc ; chargement groupé (apprenant, compte, campus, classe → filière, évaluation, opportunités) ;
  - `view=learners` : regroupement par apprenant sur la base filtrée **et** l'onglet (décision 4) : `meetings` = passages correspondants, `last` = dernier passage correspondant (id, heure, statut) ; tri par ce dernier passage desc ;
  - compteurs (`passages`, `learners`, `to_evaluate`) et nombres d'onglets (`all`, `a_evaluer`, `evalue`) calculés sur la base filtrée **sans** l'onglet.
- `summary(actor)` : compteurs sans filtre, `recent` (5 derniers passages, même projection, rang de la décision 10), `can_write` (`PassageService::isOpen`).
- Contexte (décision 12) : `event {id, name, date, location}`, `placement {floor, table_label}`, `phase` (`before` / `day` / `after`, même horloge que `PassageService::isOpen`).
- Lecture seule : aucun verrou, aucune écriture, aucun journal.

### 2.2 Routes et ressources

- `GET /me/passages/summary` déclarée **avant** `GET /me/passages/{id}` (qui garde `whereNumber('id')`).
- `GET /me/passages` (filtres `status`, `filiere_id`, `campus_id`, `outcome` ∈ {retenu, a_l_etude, non_retenu, none}, `view` ∈ {passages, learners}) et `GET /me/passages/summary` ; groupe `role:entreprise` + permission `passages.create` (comme la lecture d'un passage, T-30) ; validation 422 des filtres.
- Réponse : `{ state, event, placement, phase, can_write, counts: {passages, learners, to_evaluate}, tabs: {all, a_evaluer, evalue}, data: [...] }` ; `state = not_participating` → `data: []`, compteurs à 0.
- `MyPassageRowResource` (liste blanche) : `id`, `status`, `started_at`, `ended_at`, `number`, `learner {id, first_name, last_name, filiere, campus}`, `outcome` (valeur et libellé), `opportunities` (libellés). Ni CV, ni e-mail, ni commentaire, ni niveaux, ni étiquettes, ni recruteur.
- Vue par apprenant : `learner`, `meetings`, `last {id, started_at, status}`.

### 2.3 Tests (`tests/Feature/Passages/MyPassagesListTest.php`)

Périmètre (jamais les passages d'une autre entreprise, d'un autre événement, ni annulés) ; « 3 passages – 1 apprenant » ; rang : second passage seul après filtre (`outcome=none`) toujours « 2 », premier passage hors des 5 derniers, heures identiques départagées par l'identifiant, égalité avec `CompanyMeetings::number` ; vue par apprenant : ancien passage « À évaluer » et récent « Évalué » (onglet « À évaluer » → l'ancien), deux suites différentes pour le même apprenant ; plusieurs opportunités sans doublon de passage ; phase avant / jour J / après, bornes 23:59:59 et 00:00:00 (heure du Maroc), phase et `can_write` cohérents ; compteurs, onglets et filtres (filière, campus, chaque suite, `none`) cohérents entre liste, vue par apprenant et résumé ; tri ; rang ; liste blanche exacte ; entreprise non inscrite ; aucun événement courant ; après le jour J (lecture permise, `can_write` faux) ; rôles et permission ; filtres invalides 422 ; **budget de requêtes constant** (1 et 30 passages, plusieurs opportunités par évaluation) pour la liste, la vue par apprenant et le résumé.

## 3. Frontend

### 3.1 Données (`companies/myPassagesApi.ts`)

`useMyPassages(filters)` et `usePassagesSummary()` (TanStack Query) ; clés `['my-passages', …]` et `['my-passages-summary']` invalidées par `invalidateAfterPassage` (démarrage, Terminer, Annuler) **et** dans `onSaved` de l'écran d'entretien (sauvegarde acceptée), en plus de la mise à jour du cache du passage (T-32) ; protections T-32 contre les relectures passives conservées. Résumé en échec ou inconnu : **jamais lu comme zéro** (pastille masquée, bandeau absent, message dans le tableau de bord). Filtres et vue dans l'adresse (`/entreprise/passages?status=a_evaluer&view=learners…`).

### 3.2 Page « Mes passages » (`pages/CompanyPassagesPage.tsx`, route `/entreprise/passages`)

- Titre « Mes passages », sous-titre « Uniquement les passages de votre entreprise · Nom de l'événement » ; compteurs ; onglets « Tous (n) · À évaluer (n) · Évalués (n) » ; filtres en menus (filière, campus, suite) avec « Effacer les filtres » ; bascule « Vue par apprenant ».
- Ordinateur : tableau (Apprenant + campus + rang, Filière, Heure, Suite envisagée, Statut, action) ; téléphone : cartes (maquette 07). Pastilles de statut T-30.
- Action par ligne : libellés de la fiche (T-32), mis en commun (`passageActionLabel(status, canWrite)`) : « Compléter » / « Modifier » le jour J (la maquette 07 dit « Modifier »), « Voir le passage » / « Voir l'évaluation » après ; ouvre `/entreprise/entretien/:id` avec `listUrl` = adresse de la liste (filtres conservés au retour). `listUrlFrom` accepte exactement `/entreprise/apprenants…` et `/entreprise/passages…` (requête conservée) ; les ouvertures depuis les derniers passages et le bandeau du tableau de bord précisent aussi leur adresse de retour.
- Message de retour (« Entretien avec … terminé. », « Évaluation de … enregistrée. », annulation) affiché comme sur « Apprenants ».
- États : chargement (squelettes), erreur avec « Réessayer », entreprise non inscrite, liste vide (« Aucun passage pour l'instant » / « Aucun passage ne correspond à ces filtres »), note de bas de page de la maquette adaptée (sans promettre d'export).

### 3.3 Tableau de bord (`CompanyHomePage`)

Ajouts selon les maquettes 01 / 09 / ordi-01 : carte « Rechercher un apprenant » → `/entreprise/apprenants` ; bandeau « N entretiens à évaluer avant la fin de la journée · Voir » (phase `day`, N > 0) → `/entreprise/passages?status=a_evaluer` ; « Votre journée » (3 compteurs) ; « Derniers passages » (5, cliquables, statut) ; phase `after` : carte « L'événement est terminé » (texte de la maquette 09, « N passages sont restés « À évaluer » », « Voir mes passages »). Erreur du résumé : section remplacée par un message avec « Réessayer », le reste de l'accueil (événement, emplacement, programme) intact.

### 3.4 Menu et écran « Apprenants »

`AppLayout` : « Mes passages » entre « Apprenants » et « Profil entreprise » (icône liste), pastille du nombre « À évaluer » (masquée à 0, accessible : « 2 à évaluer ») ; même entrée dans la barre du bas sur téléphone (3 onglets de la maquette) ; bouton « Mon compte » dans l'en-tête mobile vers `/profil` (décision 11). Écran « Apprenants » : rappel « N passages à évaluer · Voir » au-dessus de la liste.

### 3.5 Tests

`passages.test.tsx` : liste et cartes, onglets et compteurs, filtres dans l'adresse et conservés au retour, vue par apprenant, libellés d'action (jour J / après), aucun POST à l'ouverture, états (chargement, erreur + Réessayer, non inscrit, vide, filtres sans résultat), message de retour ; tableau de bord (bandeau, compteurs, derniers passages, carte après le jour J, erreur du résumé) ; menu (pastille, 0 masqué) ; rappel sur « Apprenants » ; profil atteint réellement à 375 px (nom accessible, focus) ; invalidation après démarrage, Terminer, Annuler et sauvegarde ; écriture réussie puis relecture de la liste / du résumé en échec, reprise par « Réessayer » ; réponse retardée d'un ancien filtre ignorée ; résumé en échec jamais affiché comme zéro ; changement d'événement courant : résumé en retard d'un ancien événement masqué, entreprise non inscrite au nouvel événement. Adaptation des tests T-23 / T-30 touchés (menu, `listUrlFrom`).

Recette : données fictives injectées dans la page (comme T-30 à T-32), 375 px et ordinateur.

## 4. Risques et hypothèses

- Volume : une entreprise reçoit au plus quelques dizaines de passages par jour ; liste sans pagination, budget de requêtes constant testé.
- La décision du 23/11 remplace l'« événement sélectionné » et l'historique d'ENT-01 / ENT-07 côté entreprise (pas d'accès aux années précédentes).
- Barre du bas sur téléphone : « Profil entreprise » passe dans l'en-tête (décision 11) ; à vérifier sur l'aperçu visuel.

## 5. Ordre

1. Backend : service, routes, ressource, tests (dont budget de requêtes).
2. Aperçu visuel (page « Mes passages » ordinateur et téléphone, tableau de bord jour J et après) avant le frontend ; puis frontend et tests.
3. Contrôles (suite rapide, puis complète seule), recette, PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
