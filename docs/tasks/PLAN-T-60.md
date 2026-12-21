# Plan T-60 (JD-40) — Service de statistiques unique et filtres

Version 1.5 — 08/12/2026 (décisions 14 à 17 ajoutées à la demande de l'utilisateur ; revue Codex : `docs/reviews/REVIEW-PLAN-T-60.md`, « Plan à revoir » : 2 majeurs, 3 mineurs, traités ; contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-60.md`, « Plan validé après corrections mineures », 1 mineur traité ; décisions 9 à 13 validées). Branche `feature/T-60-statistiques` (base `develop`, `2e1bc95`).

Références : `docs/tasks/CURRENT_TASK.md` (points 1 à 8 validés le 07/12) ; CDC **5.1** (RG-STAT-01 à 10, exemple de référence), **5.2** STAT-01, **5.3** STAT-02, **5.4** STAT-03, **5.6** STAT-04 (RG-FIL-01 à 06), 5.7 (RG-EXP-01 : même calcul pour T-61), **5.8** (droits), **11.4** (tests des statistiques) ; maquettes `stats-01-vue-globale`, `stats-02-par-entreprise`, `stats-03-par-apprenant` ; DECISIONS 16/11, 20/11, 23/11, 03/12, 07/12.

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Écran | Page **« Statistiques »** (`/statistiques`), administrateur et CME, onglets Vue globale · Par entreprise · Par apprenant ; pas d'export (T-61) ; vue « Passages » : T-44 | validé 07/12 |
| 2 | Filtres | Événement (multiple, défaut : courant), entreprise, apprenant, filière, campus, classe, suite envisagée (dont « Non renseignée »), opportunité, statut du passage ; **pas de période** | validé 07/12 |
| 3 | Vue globale | Compteurs du CDC + rappels de la maquette ; répartitions (suites, opportunités, niveaux, points forts / à améliorer, filière, campus) ; 10 premières entreprises et 10 premiers apprenants | validé 07/12 |
| 4 | Alertes | Hors T-60 (T-42) | validé 07/12 |
| 5 | Par entreprise | Toutes les participantes, même sans passage ; ligne Total recalculée ; tri | validé 07/12 |
| 6 | Par apprenant | Tous les inscrits, même sans passage ; raccourcis « Sans passage » / « Retenus au moins une fois » ; pagination ; **volet de détail** (STAT-03) | validé 07/12 |
| 7 | Menu | « Statistiques » pour l'administrateur et la CME (Direction : T-62) | validé 07/12 |
| 8 | Jeu de référence | Données fictives versionnées (exemple 5.1 + cas du 11.4), résultats écrits à la main, comparés automatiquement | validé 07/12 |
| 9 | Portée des filtres (matrice commune à toutes les vues) | **Événements** : inscrits, participantes et passages des événements choisis. **Apprenant, filière, campus, classe** : réduisent la population d'apprenants **et** les passages comptés (pas les entreprises). **Entreprise** : réduit la population d'entreprises **et** les passages comptés (pas les apprenants). **Suite, opportunité, statut** : réduisent seulement les passages comptés. Populations en **identifiants distincts** (jamais d'inscriptions additionnées entre événements). Une ligne sans passage correspondant reste affichée avec 0. Les raccourcis portent sur les **passages filtrés**, avant pagination, avec un libellé explicite (« Sans passage correspondant ») | validé 07/12 |
| 10 | Apprenants pris en compte | **Toutes les inscriptions non retirées** aux événements choisis, **quel que soit l'état du compte** (actif, désactivé, supprimé) : comptées dans « sur N inscrits » et listées, avec la mention « compte désactivé » / « compte supprimé ». Un apprenant inscrit à plusieurs événements compte une fois. Entreprises : participations aux événements choisis, en identifiants distincts. `Learner::participatingIn()` n'est **pas** réutilisé (il exclut les comptes désactivés) | validé 07/12 |
| 11 | Vue croisée apprenant × entreprise | Pas à l'écran : produite par l'**export Excel de T-61** (une colonne par entreprise, une case par rencontre, un onglet par campus), à partir du même service | validé 07/12 |
| 12 | Unités des indicateurs | Chaque champ porte son unité, dans le contrat et le libellé : **passages** par suite (Retenu, À l'étude, Non retenu, Non renseignée) ; **apprenants distincts** retenus et intéressants, avec leurs **passages correspondants** (RG-STAT-06) ; « évalués » et « à évaluer » = **statut du passage** (un passage « À évaluer » peut avoir une suite ; un « Évalué » peut être vide) | validé 07/12 |
| 13 | Frontière avec T-44 | T-44 réutilise les **critères de filtre** (`StatsFilters`) mais garde sa propre sélection (passages annulés inclus, statut de suivi, commentaires CME) ; les statistiques n'incluent jamais les annulés | validé 07/12 |
| 14 | Données de la vue croisée | Calculées **dans T-60** par le service (`cross(filters)` : apprenants de la sélection, raccourci compris ; entreprises participantes ; une case par couple apprenant × entreprise ayant au moins un passage compté, avec le nombre de passages). T-61 ne fait que la mise en forme : une colonne par entreprise, **« Done »** dans chaque case rencontrée, un onglet par campus | validé 07/12 |
| 15 | Volet d'une entreprise | Dans « Par entreprise », un clic sur une entreprise ouvre un volet : apprenants rencontrés (nombre de passages, suite de chaque passage, événement, heure, statut, état du compte), mêmes filtres que la vue ; un clic sur un apprenant ouvre sa fiche (« Par apprenant »). Route `GET /stats/companies/{id}` (`stats.companies` + `evaluations.view`), 404 hors population | validé 07/12 |
| 16 | Recherche du filtre « Apprenant » | Ne propose que les inscrits des événements choisis (courant par défaut) correspondant à la filière, au campus et à la classe choisis ; les apprenants déjà choisis restent affichés même hors de ces critères | validé 07/12 |
| 17 | Vue « Graphiques » | Bascule « Schéma / Graphiques » dans la vue globale, gardée dans l'adresse (`affichage=graphiques`) ; graphiques **dessinés à la main** (SVG et blocs, aucune bibliothèque) : anneau des suites, jauge du taux d'évaluation et barres d'intérêt, niveaux empilés, colonnes par filière / campus / événement, barres des opportunités, points cités et classements ; mêmes données que le schéma, rien de recalculé ; texte lisible et bulle au survol ; animation désactivée si moins d'animations demandé | validé 08/12 |

## 2. Backend

### 2.1 Filtres (`App\Services\Stats\StatsFilters`)

Objet immuable construit depuis la requête **validée** : `event_ids` (défaut : événement courant ; aucun courant et aucun choix → résultat vide, pas d'erreur), `company_ids`, `learner_ids`, `filiere_ids`, `campus_ids`, `class_ids`, `outcomes` (`retenu`, `a_l_etude`, `non_retenu`, `none`), `opportunity_ids`, `statuses` (`a_evaluer`, `evalue`), **`quick`** (`sans_passage`, `retenus`, vue par apprenant). OU entre valeurs d'un filtre, ET entre filtres (RG-FIL-01), portée selon la décision 9. Un identifiant demandé mais inconnu **reste un filtre**, jamais transformé en absence de filtre ni en retour à l'événement courant : **aucun passage correspondant**, et les populations sont conservées ou réduites **selon la matrice de la décision 9** (entreprise inconnue → plus aucune entreprise listée, apprenants inchangés ; apprenant / filière / campus / classe inconnus → plus aucun apprenant listé, entreprises inchangées ; suite / opportunité / statut inconnus → listes et dénominateurs inchangés, lignes à 0 ; événement inconnu → populations vides). Trois cas distincts : filtre absent, sélection explicite inconnue, aucun événement courant. Résumé lisible des filtres, raccourci compris (`summary()`, libellés), pour l'écran (RG-FIL-05) et pour T-61.

### 2.2 Service unique (`App\Services\Stats\StatsService`)

- **Base de passages** : `passages` non annulés (`counted()`), `event_id IN (…)`, jointures `learners` / `classes` / `evaluations` seulement si un filtre les demande ; opportunité par `EXISTS` (aucune multiplication de lignes) ; une évaluation au plus par passage.
- `overview(filters)` :
  - compteurs : passages, apprenants distincts, entreprises distinctes, passages évalués (statut), taux d'évaluation (évalués ÷ passages, `null` si 0 passage), passages à évaluer (statut), apprenants intéressants + passages correspondants, apprenants retenus + passages correspondants ; dénominateurs : inscrits et entreprises participantes (décision 10) ;
  - répartitions : suite envisagée en passages (dont « Non renseignée »), opportunités (passages ; un passage à deux opportunités compte dans chacune, la somme peut dépasser le total), niveaux par critère (moyenne arrondie à 1 décimale, répartition 1 à 4, nombre de valeurs ; `null` sans valeur), points forts et points à améliorer (5 plus cités, nombre de passages), passages par filière, par campus et **par événement** (CDC 5.3 : avec une entreprise filtrée, son nombre de passages par événement) ;
  - classements : 10 premières entreprises et 10 premiers apprenants par passages (départage : nom).
- `byCompany(filters, sort)` : toutes les entreprises participantes (filtre entreprise appliqué) ; **en passages** : total, Retenu, À l'étude, Non retenu, Non renseignée, à évaluer (statut) ; **en apprenants distincts** : rencontrés, retenus, intéressants ; ligne **Total recalculée** sur la base (RG-STAT-10 : les distincts du total ne sont jamais une somme) ; tri par colonne autorisée, départage par identifiant.
- `byLearner(filters, sort)` : sélection complète (raccourci `quick` compris) exposée de deux façons à partir **du même calcul** : `page(n)` (50 par page, pour l'écran) et `all()` / itération par morceaux (pour T-61, toutes les lignes, jamais seulement la page affichée). Colonnes : passages, entreprises distinctes, « retenu par N entreprises » (entreprises distinctes avec au moins un passage Retenu), CV disponible, état du compte ; nombres des raccourcis ; tri stable avec départage par identifiant.
- `cross(filters)` (décision 14) : données de la vue croisée apprenant × entreprise pour l'export de T-61, même sélection que `byLearner` ; somme des cases = passages de la vue globale.
- `learner(learnerId, filters)` : entreprises rencontrées (nombre de passages par entreprise) et, par passage : entreprise, événement, date et heure, statut, suite, opportunités, niveaux, points forts / à améliorer, commentaire, entretien complémentaire ; événements inscrits sans passage. 404 si l'apprenant n'est pas dans la population.
- Lecture seule ; **nombre de requêtes constant** (agrégats SQL, chargements groupés).
- Fuseau : aucune période (décision 2) ; dates affichées à l'heure du Maroc.

### 2.3 Routes et droits

Groupe `role:administrateur|cme` (Direction : T-62) :
- `GET /stats/overview` (`dashboard.global`), `GET /stats/companies` (`stats.companies`), `GET /stats/learners` (`stats.learners`), `GET /stats/learners/{id}` (`stats.learners` + `evaluations.view`) ;
- `GET /stats/options` et `GET /stats/learner-options?search=` (recherche limitée à 20) : **`dashboard.global`** ; événements (tous, non archivés en tête), entreprises participantes, filières / campus / classes / opportunités ; libellés des identifiants déjà choisis renvoyés même s'ils sortent de la recherche.
Validation 422 (tableaux d'entiers positifs, valeurs énumérées, tri autorisé, page). Entreprise et apprenant : 403 (RG-FIL-04 : aucun paramètre n'élargit le périmètre).

### 2.4 Tests (`tests/Feature/Stats/`)

- `StatsReferenceTest` : **jeu de référence** (`tests/Fixtures/StatsReference.php`, fictif) — l'exemple 5.1 (A rencontre X trois fois et Y une fois, B rencontre X une fois → X 4/2/1, Y 1/1/1, A 4/1/2, B 1/1/1, global 5/2/2), passages annulés, deuxième événement (X : 3 passages au premier, 1 au second ; un événement sans passage), inscrits sans passage, évaluations incomplètes (niveaux partiels, suite vide) ; unités (décision 12) : A retenu 3 fois chez X → 3 passages Retenu, 1 apprenant retenu ; A retenu chez X et Y → 1 apprenant retenu au total ; passage « À évaluer » avec une suite ; passage « Évalué » vide ; deux opportunités sur un passage ; **valeurs attendues écrites à la main** pour chaque vue ;
- filtres **seuls, par paires et combinés**, dont apprenant × entreprise × événement (exemple de 5.6) ; « Non renseignée » ; opportunité sans multiplication ;
- RG-STAT-09 (0 et `null`), RG-STAT-10 (total ≠ somme) ; décision 10 : désactivation, suppression et restauration d'un compte avec et sans passage (dénominateur inchangé), passage annulé seul, même apprenant inscrit à deux événements (compté une fois) ;
- raccourcis : portée sur les passages filtrés (Entreprise X choisie → « sans passage chez X »), plusieurs pages, `all()` = toutes les lignes de la sélection ;
- identifiant inconnu, **par famille** (événement, entreprise, apprenant / filière / campus / classe, opportunité) : compteurs, dénominateurs, lignes présentes et détail d'un inscrit (pas de 404 sans passage) conformes à la décision 9 ; filtre absent ≠ sélection inconnue ≠ aucun événement courant ;
- droits (5 rôles, permission retirée, routes d'options comprises), 422, **budget de requêtes constant** (10 et 100 passages) pour chaque vue.
- Pas de période (décision 2) : les bornes de dates de 11.4 sont **sans objet** tant qu'aucun intervalle n'existe.

## 3. Frontend

- `src/stats/statsApi.ts` (TanStack Query, clé = **tous** les paramètres : filtres, raccourci, onglet, tri, page) ; changement de raccourci ou de filtre → page 1 ; filtres dans l'adresse (RG-FIL-03) ; recalcul automatique (RG-FIL-02).
- `src/pages/StatsPage.tsx` : en-tête « Statistiques » (« Les chiffres et l'export utilisent exactement les mêmes filtres. ») ; barre de filtres (choix multiples avec recherche, `src/stats/MultiSelect.tsx`) ; **résumé des filtres actifs** (RG-FIL-05) ; « Réinitialiser » (RG-FIL-06) ; onglets ; cartes et barres de la maquette (« — » pour une moyenne vide) ; tableaux triables ; volet de détail d'un apprenant ; états (chargement, erreur avec Réessayer, aucune donnée, ancien filtre jamais affiché comme nouveau — leçon de T-33) ; 375 px et ordinateur.
- Menu administrateur et CME : « Statistiques ».
- Tests `src/stats/stats.test.tsx` : filtres et adresse (raccourci compris, rechargement), résumé, réinitialisation, onglets, totaux affichés tels que renvoyés, « — », volet ; **enchaînements d'erreur** : succès A → changement B → erreur B → nouvel échec → reprise réussie (aucune donnée de A présentée comme B, adresse et sélection conservées) ; réponse A tardive après B ; options ou recherche d'apprenants en échec alors que l'adresse contient une sélection (aucun filtre retiré, périmètre jamais élargi) ; volet A ouvert puis B dont le détail échoue ; erreur distincte d'un résultat vide.

Aperçu visuel (vue globale, par entreprise, par apprenant avec volet, 375 px) **avant** le frontend.

## 4. Risques et hypothèses

- Volume : ≈ 400 apprenants, 40 entreprises, quelques centaines de passages par événement ; agrégats SQL, pagination de la liste des apprenants.
- Le même service doit servir T-61 : les méthodes renvoient des données brutes (pas de mise en forme d'écran) ; les libellés viennent d'un seul endroit.
- Matrice des filtres (décision 9) et unités (décision 12) : contrat commun à T-61, T-44 (critères) et T-62.

## 5. Ordre

1. Backend : filtres, service, routes, jeu de référence et tests.
2. Aperçu visuel (validation), puis frontend et tests.
3. Contrôles (suite rapide, puis complète seule ; `npm run e2e`), recette (données fictives), PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
