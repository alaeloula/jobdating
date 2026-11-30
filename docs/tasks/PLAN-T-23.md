# Plan T-23 (JD-25) — Liste des apprenants côté entreprise

Version 1.1 — 30/11/2026. Branche `feature/T-23-apprenants-entreprise` (base `develop`, `51ae72d`).

Références : `docs/tasks/CURRENT_TASK.md` (points tranchés le 30/11), CDC ENT-02 (RG-ENT-01 à 05), PC-15, DECISIONS du 23/11 (événement courant seulement) et du **30/11** (liste ouverte après le jour J), maquettes `entreprise-02-recherche-apprenants`, `entreprise-ordi-02-apprenants-fiche`.

Historique : v1.0 → revue Codex `docs/reviews/REVIEW-PLAN-T-23.md` (« Plan validé après corrections mineures », 4 mineurs) ; v1.1 : décision 3 tranchée (écart enregistré dans DECISIONS), décision 8 ajoutée, constats 1 à 4 et remarques intégrés (§ 2.2, 2.4, 2.5, 3, 4).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | « Rencontré × n » et filtres « Rencontré » | Livrés avec T-30 (passages) | 30/11 |
| 2 | Avant le jour J | Liste visible dès que l'entreprise participe à l'événement courant | 30/11 |
| 3 | Après le jour J | **Liste ouverte** tant que l'événement reste courant ; fermée quand un autre événement devient courant ou que le statut est retiré. **Écart avec RG-ENT-01**, enregistré dans `DECISIONS.md` (30/11). Fiche et CV après le jour J : tranchés avec T-24 | 30/11 |
| 4 | Apprenants désactivés ou supprimés | Masqués | 30/11 |
| 5 | Photo | Initiales | 30/11 |
| 6 | Clic sur un apprenant | Rien avant T-24 | 30/11 |
| 7 | Tri | Nom, puis prénom, puis identifiant | 30/11 |
| 8 | Référentiels inactifs dans les filtres | **Inclus**, marqués « (inactive) » (revue, constat 3) | 30/11 |

## 2. Backend

### 2.1 Route

`GET /api/v1/me/event-learners`, dans le groupe existant `auth:sanctum` + `session.valid` (un compte désactivé est refusé dès la requête suivante), puis `role:entreprise` + `permission:learners.view`. Paramètres validés : `search` (≤ 100 caractères), `filiere_id`, `campus_id`, `class_id`, `promotion_id` (entiers), `cv` (`with` seulement), `page` (≥ 1). **Aucun identifiant d'entreprise ni d'événement n'est lu** : tout est déduit du compte connecté (RG-ACC-02) ; tout autre paramètre (`event_id`, `company_id`, `status`…) est ignoré.

Les routes CME existantes (`/learners/search`, `/learners/{id}`…) restent fermées à l'entreprise (groupe `role:administrateur|cme|direction`), même si elle a `learners.view`.

### 2.2 Contrôleur et service

`CompanyLearnerController@index` → `CompanyLearnerDirectory`, construit **uniquement à partir des paramètres validés** :
1. entreprise du compte (`companies.user_id`) ; absente → 403 ;
2. événement courant ; absent, ou entreprise non inscrite à cet événement (`event_companies`) → `200 {state: "not_participating", event: null, data: [], meta: null}` ;
3. sinon `state: "open"` (avant, pendant **et après** le jour J, décision 3) : apprenants **inscrits et non retirés**, comptes **actifs et non supprimés** (`Learner::participatingIn($event->id)`), filtres et recherche de `LearnerFilters` avec le statut **forcé** à `actif` (jamais repris de la requête) ; aucune recherche par CNIE (l'entreprise n'a pas `learners.view_cnie`) ; tri nom, prénom, id ; **50 par page** (plafond 100 de RG-ENT-04 respecté).

### 2.3 Recherche (RG-ENT-05)

Dans `LearnerFilters` (commun avec la liste CME) : ajout de `CONCAT(users.last_name, ' ', users.first_name)` **dans le même groupe de conditions** que les autres champs de recherche (il ne doit jamais contourner le périmètre ni les filtres). `LIKE` paramétré et échappement de `%`, `_` et `\` conservés. Majuscules et accents : collation `utf8mb4_unicode_ci` ; vérifiée par des tests MySQL (« ELODIE » trouve « Élodie », y compris sur les noms concaténés). Non-régression de la recherche CME (CNIE, compteurs).

### 2.4 Réponse

- `event {id, name, date, location}` et `placement {floor, table_label}` **dans la même réponse** que la liste (revue, constat 1) : l'en-tête de la page vient de cette réponse, jamais d'une autre requête. L'identifiant sert à la cohérence de l'écran, jamais à choisir le périmètre côté serveur.
- `CompanyLearnerResource` (liste blanche) : `id`, `first_name`, `last_name`, `email`, `filiere {id, label}`, `campus {id, label}`, `school_class {id, label}`, `promotion {id, label}`, `has_cv` (booléen). **Jamais** : CNIE, téléphone, statut, version ou chemin du CV, compétences, historique, données d'autres entreprises.
- `meta {current_page, last_page, total}`.
- Chargement groupé **explicite** (revue, constat 2) : `user`, `campus`, `promotion`, `schoolClass.filiere`, plus `withExists('cv')` : nombre de requêtes constant pour la réponse **sérialisée**.

### 2.5 Options des filtres

`GET /referentials/{type}/options?inactives=1` (route déjà ouverte à tout compte connecté) pour filière, campus, classe, promotion ; valeurs inactives marquées « (inactive) » (décision 8, RG-ENT-03).

## 3. Frontend

- Route `/entreprise/apprenants` (`RequireAuth roles=['entreprise']`) ; menu entreprise : Accueil · **Apprenants** (· Mes passages en T-33), **accès au profil conservé** ; navigation basse sur mobile comme la maquette.
- `src/companies/learnersApi.ts` : `useEventLearners(filters, page)` (TanStack Query).
- `CompanyLearnersPage` :
  - en-tête : nom de l'événement · emplacement, **tirés de la réponse de la liste** (constat 1) ;
  - champ « Nom, prénom ou e-mail du badge » : requête après **300 ms** sans frappe ; une réponse d'une ancienne saisie ne remplace jamais la plus récente (clé de requête par filtres et page) ;
  - les lignes précédentes ne restent affichées pendant un chargement que si elles viennent **du même événement** (`event.id`) ; si l'événement de la réponse change, retour en page 1 ; en état `not_participating`, aucune ancienne ligne n'est présentée ;
  - indication « Mise à jour… » pendant le rechargement d'une page déjà affichée ;
  - filtres filière, campus, classe, promotion (listes, libellés accessibles, inactifs marqués) et « CV disponible » (bascule) ; changement de filtre → page 1 ;
  - « N apprenants inscrits correspondent », annoncé aux lecteurs d'écran (`aria-live`) ;
  - mobile (< 768 px) : **cartes** (initiales, prénom nom, filière · campus, e-mail, badge « CV disponible ») ; ordinateur : **tableau** (Apprenant avec **e-mail** sous le nom pour distinguer les homonymes, Filière, Campus, Classe, CV) ; noms et e-mails longs coupés proprement, sans débordement à 375 px ;
  - pagination Précédent / Suivant ;
  - états : chargement ; erreur + « Réessayer » ; aucun résultat (« Aucun résultat ? L'apprenant n'est peut-être pas inscrit à l'événement : orientez-le vers l'équipe CME. ») ; `not_participating` (même message que l'accueil) ;
  - rien de cliquable (décision 6).
- Initiales : première lettre du prénom et du nom, majuscules ; couleur choisie à partir de l'identifiant (palette fixe, contraste AA).

## 4. Tests

**Backend** (`tests/Feature/Companies/CompanyLearnersTest.php`) :
- droits : administrateur, CME, Direction, apprenant → 403 ; invité → 401 ; entreprise sans fiche → 403 ; **compte entreprise désactivé après une première réponse → 401** (`session.valid`) ; l'entreprise reste refusée sur `/learners/search` et `/learners/{id}` ;
- périmètre : non inscrite à l'événement courant, aucun événement courant → `not_participating` ; événement à venir, du jour **et terminé mais encore courant** → `open` (décision 3) ; **changement de courant A → B** : l'entreprise inscrite à A seulement passe à `not_participating`, inscrite à A et B voit les inscrits de B seulement ; **paramètres parasites** `event_id`, `company_id`, `status=desactive` ignorés ;
- apprenant non inscrit, retiré, désactivé, supprimé → absent ; inscrit à un autre événement seulement → absent ;
- recherche : partielle, majuscules, accents (« ELODIE » → « Élodie »), « prénom nom », « nom prénom », e-mail ; **CNIE et téléphone sentinelles** → aucun résultat ; recherche + filière + périmètre combinés (le second `CONCAT` ne contourne rien) ; `%` et `_` traités comme des caractères ;
- chaque filtre (filière exacte, campus, classe, promotion, CV) ; apprenant rattaché à une classe ou un campus **inactif** trouvé par son filtre ; validation (`cv=without` refusé, `page=0`, texte trop long, identifiant non entier) ;
- pagination : 50 par page, `last_page`, tri stable ;
- réponse : `event` et `placement` présents ; aucune clé interdite (CNIE, téléphone, chemin, version, statut), avec données sentinelles ;
- nombre de requêtes constant pour la réponse sérialisée (10 et 60 inscrits) ;
- non-régression CME : recherche par CNIE, compteurs avec et sans CV.

**Frontend** (`src/companies/learners.test.tsx`) : liste, compteur et en-tête issus de la réponse ; recherche après la pause (un seul appel pour une frappe rapide) ; réponse tardive ignorée ; changement d'événement dans la réponse → page 1 sans anciennes lignes ; filtres (inactifs marqués) et retour en page 1 ; « CV disponible » ; « Mise à jour… » ; erreur puis Réessayer ; aucun résultat ; non participante (aucune ancienne ligne) ; cartes en largeur mobile ; e-mail affiché dans les deux présentations ; aucune donnée interdite affichée. **Recette navigateur à 375 px** (débordement, noms longs) : contrôle visuel réel, un test DOM ne la remplace pas.

## 5. Risques et hypothèses

- Décision 3 : écart avec RG-ENT-01, enregistré ; la portée pour la fiche et le CV sera tranchée avec T-24 (ne pas l'étendre implicitement).
- `LearnerFilters` est partagé avec la liste CME : l'ajout « nom prénom » donne un peu plus de correspondances ; non-régression testée.
- Charge (≈ 224 apprenants, une centaine d'entreprises) : requête paginée, index `(event_id, learner_id)` ; les recherches partielles ne sont pas indexées ; mesure en T-51.

## 6. Ordre

1. Backend : route, service, ressource, recherche « nom prénom », tests.
2. Frontend : API, page, menu, tests.
3. Contrôles (suite rapide, puis suite complète seule), recette à 375 px, PROGRESS, prompt de revue Codex.
