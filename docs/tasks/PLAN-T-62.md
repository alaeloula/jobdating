# Plan T-62 (JD-42) : espace Direction en lecture seule et actualisation automatique

Version **v1.3** (17/12/2026). v1.3 : 2e contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-62-2.md`, « Plan à revoir » : 2 majeurs, 3 mineurs, 1 suggestion — « contre-revue 2, constat n ») et décisions 10 et 11 ; pas de 3e contre-revue (décision 11). v1.1 : revue Codex du plan (`docs/reviews/REVIEW-PLAN-T-62.md`, « Plan à revoir » : 4 majeurs, 2 mineurs, 1 suggestion — « revue, constat n »). v1.2 : contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-62.md`, « Plan à revoir » : 2 majeurs, 2 mineurs, 1 suggestion — « contre-revue, constat n »). Branche `feature/T-62-direction` (base `develop`, `e309979`).
Tâche : `docs/tasks/CURRENT_TASK.md` (7 points validés le 17/12).
Références : CDC 3.1 (Direction), 3.2 (matrice), 5.2 (STAT-01), RG-ACC-01 à 04 ; DECISIONS 16/12 « Actualisation automatique ».

## 1. Décisions

Validées le 17/12 :

1. Statistiques ouvertes à la Direction (routes `/stats/*`, export), mêmes permissions qu'aujourd'hui.
2. `/pilotage` (administrateur, CME, Direction) : vue globale de l'événement courant, sans barre de filtres, lien vers `/statistiques`. Pas d'alertes (T-42).
3. Entreprises en lecture seule pour la Direction, sans identifiant de connexion, état du compte ni données d'identifiants.
4. Actualisation automatique toutes les 60 s de Statistiques, Tableau de bord et Suivi des passages : onglet visible, jamais pendant une saisie, chiffres gardés pendant la relecture et après un échec, « Mis à jour à hh:mm ».
5. Lecture seule vérifiée écran par écran ; droits toujours vérifiés par le serveur.
6. Aucun nouvel événement d'audit (exports et CV déjà tracés).
7. Hors périmètre : T-41, T-42, T-66 ; aucune nouvelle permission ni dépendance.

Réponses de l'utilisateur aux questions de la revue (17/12) :

8. **Dernier événement** (repli du tableau de bord) : celui dont la **date est la plus récente, archives comprises** ; à date égale, le plus grand identifiant.
9. **Recruteurs** sur la fiche Direction : **tout le carnet** (nom, fonction, téléphone, e-mail), comme pour l'administrateur et la CME.

Choix de l'utilisateur après la 2e contre-revue (17/12) :

10. **Suivi des passages** : la **liste** se relit toutes les 60 s ; la **fiche ouverte ne se relit pas seule** (précise le point 4 validé : les volets des statistiques, en lecture, se relisent ; la fiche du suivi, où l'on saisit, non).
11. **Pas de 3e contre-revue du plan** : la v1.3 passe au code ; la revue du code et ses deux contre-revues au plus vérifieront la mise en œuvre.

## 2. Backend

### 2.1 Statistiques (`routes/api.php`)

- Groupe `/stats` : `role:administrateur|cme` → `role:administrateur|cme|direction`. Les permissions par route restent (`dashboard.global`, `stats.companies`, `stats.learners`, `evaluations.view`, `exports.create`). L'entreprise et l'apprenant restent refusés par le rôle.
- `StatsExportController` : aucune modification attendue (il vérifie déjà les permissions de chaque vue) ; confirmé par les tests.
- Commentaires du code mis à jour (« Direction : T-62 » retiré).

### 2.2 Entreprises — revue, constat 6

- Lecture (`GET /companies`, `GET /companies/{id}`) : deux voies, vérifiées par un middleware nommé `companies.read` :
  - **gestion** : permission `companies.manage` **ou** `companies.profiles.manage` (noms exacts de `App\Enums\Permission`) — administrateur et CME, inchangé ;
  - **consultation** : rôle **Direction** **et** permission `companies.view`. L'entreprise et l'apprenant, qui ont `companies.view` pour leur propre périmètre, restent refusés (rôle).
- La **projection** dépend de la voie, donc du rôle : gestion → `CompanyResource` (inchangée) ; consultation → `CompanyReadResource` (liste blanche) : `id`, `name`, `sector`, `description`, `website`, `contact_name`, `contact_email`, `has_logo`, `filieres`, `competences`, `recruiters` (**tout le carnet** : nom, fonction, téléphone, e-mail — décision 9). **Absents** : `username`, `status`, `credentials_version`, `credentials_printed`.
- Paramètres en consultation : `search` sur le **nom seulement** ; `status` → 422 (il porte sur le compte) ; `page` inchangé.
- Logo (`GET /companies/{id}/logo`) : inchangé.
- Écritures (création, modification, profils, logo, désactivation, réactivation, mot de passe, identifiants imprimés, import) : toujours refusées (403).

### 2.3 Tests serveur — revue, constat 6

- `StatsAccessTest` : la Direction passe sur chaque route `/stats/*` et l'export (avant : 403) ; chaque permission retirée → 403 sur ses routes (liste, détail, paramètres, export) avec un jeu fictif réel ; entreprise et apprenant toujours 403 ; résultat identique à celui de l'administrateur pour les mêmes filtres.
- Nouveau `CompaniesDirectionTest` : liste et fiche lisibles par la Direction, **clés exactes** de la réponse (aucun champ du compte) ; recherche sur le nom seulement (l'identifiant de connexion d'une entreprise ne la trouve pas) ; `status` → 422 ; **`companies.view` retiré à la Direction → 403** sur la liste et la fiche ; toutes les écritures → 403 ; entreprise et apprenant → 403 ; administrateur et CME : mêmes clés qu'avant (`CompanyResource`), y compris une CME avec seulement `companies.profiles.manage`.

## 3. Frontend

### 3.1 Session et cache — revue, constat 1 ; contre-revue, constats 1 et 5

- **Changement d'identité** : à chaque connexion réussie (`useLogin`), toutes les données hors `auth` sont purgées (`clearClientSession`, déjà utilisé pour la déconnexion et l'activation), avant d'installer le nouvel utilisateur. Une session expirée puis reprise par un autre compte dans le même onglet ne réutilise donc aucune réponse de l'ancien compte.
- **Numéro de session** (`src/lib/api.ts`) : un compteur `sessionEpoch` est incrémenté par `clearClientSession` (connexion, déconnexion, activation). `apiRequest` retient le numéro au **départ** de la requête ; à l'arrivée d'un 401 ou d'un 403, l'événement global (`unauthorized`, `forbidden`) n'est émis **que si le numéro n'a pas changé**. Une réponse d'une session précédente rejette sa promesse avec une erreur `stale_session`, sans effet global (ni retour à la connexion, ni redirection). Deux connexions successives du **même** compte ont des numéros différents.
- **Téléchargements** (contre-revue 2, constat 1) : le même contrôle s'applique à **tous les producteurs** de l'événement global, pas seulement à `apiRequest` : export (`exports/download.ts`) et lecture des octets du CV (`cv/pdf.ts`) retiennent le numéro au départ et n'appellent `notifyUnauthorized()` (ni n'enregistrent un fichier, ni n'affichent un PDF) que si le numéro est inchangé. Le contrôle vaut pour **toutes** les réponses (2xx, 204 compris : une réponse périmée n'est jamais appliquée) ; la relance après un 419 garde le numéro d'origine.
- **Abandon silencieux** : `stale_session` et une annulation (`AbortError`) sont traités par les écrans comme un abandon — aucun message d'erreur, aucune invalidation ni écriture dans le cache dans les rappels de fin d'opération.
- **Annulation** : `apiRequest` accepte un `signal` (option `signal` de `fetch`) ; les lectures des trois écrans et des entreprises passent le `signal` de TanStack Query, donc la purge annule aussi les requêtes encore en vol.
- **Clés séparées** : les lectures Entreprises portent la projection dans leur clé (`['companies', 'manage' | 'read', …]`), choisie d'après les permissions de l'utilisateur ; type `CompanyRead` côté écran.
- Tests :
  - connexion administrateur, liste chargée, expiration (401), reconnexion Direction avec un GET Direction retenu → aucun champ du compte affiché ni présent dans le cache ; puis réponse Direction affichée ;
  - **séparément** : les deux projections ont des clés distinctes (entrée « gestion » forcée dans le cache avant le montage de la liste en consultation : jamais affichée) ; la purge retire les données de l'ancien compte quel que soit son rôle ;
  - ancienne lecture retenue au-delà de la purge puis 401 (même compte, puis compte Direction) → la nouvelle session reste ouverte ; ancien 403 → aucune redirection ; un vrai 401 de la nouvelle session → retour à la connexion. Le faux réseau **rend sa réponse même après l'annulation** (le test échoue si le numéro de session est retiré) ;
  - ancien export et ancienne lecture de CV en 401 après la purge → la nouvelle session reste ouverte, aucun fichier ni PDF appliqué ; ancienne réponse 200 / 204 → ignorée.

### 3.2 Actualisation automatique (`src/lib/autoRefresh.ts`, nouveau) — revue, constats 3, 6 et 7

- **Une minuterie par écran** (`useAutoRefresh({ refresh, enabled })`) qui relit **seulement les lectures principales** de l'écran (pas les listes d'options) : `refresh` est une fonction fournie par l'écran (par exemple `refetch` de la vue et du volet ouvert) ; les options gardent leur `staleTime` actuel.
- **Contrôle unique** pour l'échéance et le retour sur l'onglet (`refetchOnWindowFocus` reste désactivé dans `App.tsx`, comme aujourd'hui ; `refetchOnReconnect` **et `retry`** désactivés pour ces lectures — contre-revue, constat 3 : aucune nouvelle tentative interne ne part hors du contrôle ; après un échec, l'essai suivant est l'échéance suivante, soumise aux mêmes conditions) :
  - échéance (60 s après la dernière lecture réussie ou tentée) : relecture si l'onglet est visible, aucune saisie en cours et aucune lecture déjà en vol (pas de lecture annulée puis relancée) ;
  - onglet caché : aucune relecture ; au retour (`visibilitychange`), relecture immédiate si la dernière lecture date de plus de 60 s, sinon la minuterie reprend pour le temps restant ;
  - saisie en cours à l'échéance : relecture **reportée** et faite dès la fin de la saisie, puis minuterie remise à zéro ;
  - `enabled` faux (droit manquant, page démontée) : aucune minuterie.
- **Saisie en cours** (`src/lib/editing.ts`, nouveau) : vraie si le focus est dans un champ de saisie (`input` hors cases et boutons radio, `textarea`, `select`, `[contenteditable]`) **ou** si un composant a déclaré une édition par `useEditingFlag(active)`.
- **Arrêt** : un 401 ou un 403 arrête la minuterie (aucune nouvelle échéance après la redirection) ; il est lu sur le **résultat** de la relecture (`refetch` résout sans lever d'exception : `result.error` est examiné). Une erreur `stale_session` (§ 3.1) est ignorée. Une panne (réseau, 5xx) garde les chiffres et le bandeau d'échec existant, complété par « nouvel essai automatique à la prochaine actualisation ».
- `UpdatedAt` : « Mis à jour à hh:mm » (fuseau `Africa/Casablanca`, d'après `dataUpdatedAt` de la lecture principale **affichée**), `aria-live="off"`.
- Les relectures automatiques n'écrivent rien, n'ouvrent ni ne ferment aucun volet et ne déplacent pas le focus.
- **Charge** (revue, constat 7) : nombre de requêtes HTTP par échéance mesuré dans les tests de chaque écran : Statistiques — 1 (vue) + 1 si un volet est ouvert ; Tableau de bord — 1 (requête par défaut) ; en repli, + 1 (liste des événements) + 1 (vue de l'événement de repli), § 3.4 ; Suivi — 1 (liste).

### 3.3 Statistiques (`StatsPage.tsx`)

- Route `/statistiques` : `RequireAuth roles={['administrateur', 'cme', 'direction']}` ; menu « Statistiques » pour la Direction (`AppLayout`).
- `useAutoRefresh` : vue active + volet ouvert ; `UpdatedAt` dans l'en-tête de la vue ; `enabled` seulement avec la permission de la vue.
- Lecture seule : aucun bouton d'écriture ; menu d'export déjà conditionné par les permissions.

### 3.4 Tableau de bord (`/pilotage`, `DashboardPage.tsx` nouveau) — revue, constats 5 et 6

- Remplace `HomePage` pour l'administrateur, la CME et la Direction. Requêtes et minuterie **seulement avec `dashboard.global`** ; sans ce droit, l'accueil affiche un message simple, sans requête (pas de boucle 403 → accueil).
- Extraction de `OverviewContent` et `Loaded` de `StatsPage.tsx` vers `src/stats/OverviewContent.tsx`, réutilisés sans changement d'affichage.
- **Requête par défaut** `overviewUrl(EMPTY_STATE)` (événement courant, règle serveur), **toujours relue** à chaque échéance, même pendant un repli (pour voir apparaître un nouvel événement courant).
- **Repli** déclenché par `event_ids` **vide** dans la réponse par défaut (un courant sans passage a des compteurs à zéro **et** un identifiant : pas de repli). Événement choisi : date la plus récente, archives comprises, puis plus grand identifiant (décision 8), lu dans `GET /stats/options`. Seconde requête `event_ids=[id]`.
- **Découverte d'un nouvel événement de repli** (contre-revue, constat 4) : à chaque échéance où la requête par défaut confirme l'absence d'événement courant, la liste des événements (`/stats/options`) est **relue** aussi, puis la vue de l'événement retenu ; un événement plus récent créé entre-temps est donc pris. Une réponse de repli issue d'un cycle **antérieur** à l'apparition d'un événement courant est ignorée (chaque cycle porte un numéro ; seule la réponse du dernier cycle s'affiche).
- **Cycle en plusieurs étapes** (contre-revue 2, constat 5) : le contrôle commun (onglet visible, aucune saisie, droit présent) est vérifié **avant chaque requête** du cycle qui dépend d'une réponse (liste des événements, vue de repli). Cycle interrompu (onglet masqué, saisie) : il reprend **une seule fois** au retour, depuis la requête par défaut.
- **Affichage cohérent** : le libellé de l'événement, les chiffres, l'heure « Mis à jour à » et le lien « Voir les statistiques détaillées » viennent **de la même réponse affichée** ; pendant une bascule (repli ↔ courant), l'ancienne réponse reste affichée avec son propre libellé jusqu'à la nouvelle. Mention « Aucun événement courant : dernier événement affiché (date) » en repli ; aucun événement du tout : état vide explicite.
- Affichage « Schéma » par défaut (pas de bascule).

### 3.5 Entreprises (`CompaniesPage.tsx`) — revue, constat 4

- Route `/entreprises` ouverte à la Direction ; menu « Entreprises participantes » pour la Direction avec `companies.view`.
- **Mode consultation** : aucun bouton d'écriture, filtre « État » masqué, recherche « Rechercher par nom », colonnes du compte masquées, mention « Lecture seule ».
- **Fiche** : le nom de chaque entreprise est un bouton « Voir la fiche » qui ouvre un volet en lecture (`CompanyReadSheet`, alimenté par `GET /companies/{id}` en consultation) : logo, secteur, description, site, contact public, filières, compétences, carnet des recruteurs ; aucune commande ; focus géré comme les autres volets (Échap, retour du focus).

### 3.6 Suivi des passages (`FollowUpsPage.tsx`) — revue, constat 2 ; contre-revue 2, constats 2 à 4

- `useAutoRefresh` : **la liste seulement** (décision 10) ; `UpdatedAt` sur la liste.
- **Fiche ouverte : pas de relecture automatique.** Elle est lue à son ouverture et par les relectures existantes (après un enregistrement, après un 409, « Réessayer ») ; elle affiche sa propre heure « Lu à hh:mm ». Fermer puis rouvrir la fiche la relit. Les formulaires du statut et des commentaires ne sont donc jamais touchés par l'actualisation automatique.
- **Saisie** : tant qu'une édition est déclarée (dès son ouverture, avant la première frappe : statut modifié non enregistré, nouveau commentaire non vide, mode « Corriger » ou « Supprimer » ouvert, envoi en attente) ou qu'un champ a le focus, la **liste** n'est pas relue non plus (DECISIONS 16/12 : jamais pendant une saisie).
- Le cas d'un 404 de la fiche pendant une saisie, déjà possible aujourd'hui par une relecture demandée, est reporté en **E-17**.

### 3.7 Lecture seule de la Direction (contrôle)

- Tests d'écran par page : aucun bouton d'écriture pour la Direction (Statistiques, Tableau de bord, Entreprises et fiche, Apprenants, Programme, Suivi).

### 3.8 Tests de l'écran

- `autoRefresh` (minuteries simulées, configuration de production `refetchOnWindowFocus: false`) : relecture à 60 s ; onglet caché ; retours à moins et à plus de 60 s ; saisie (focus, puis drapeau avec un champ ayant perdu le focus) puis relecture à la fin ; pas de relance d'une lecture en vol ; 401 / 403 → arrêt ; panne → bandeau, chiffres gardés, nouvel essai ; démontage avec réponse retenue → aucune mise à jour ; nombre de requêtes par échéance (§ 3.2).
- Session : changement de compte après expiration (§ 3.1).
- Statistiques : accès et menu Direction ; « Mis à jour à ».
- Tableau de bord : courant à zéro (pas de repli) ; repli sur le dernier événement archivé plus récent qu'un non archivé ; apparition d'un courant pendant le repli ; aucun événement ; sans `dashboard.global` → aucune requête ; libellé et chiffres toujours de la même réponse.
- Entreprises : vue Direction sans boutons ni colonnes du compte ; fiche en lecture ; recherche par nom.
- Suivi : la liste se relit à 60 s, fiche ouverte ou non ; **aucune** requête de la fiche à l'échéance (fiche ouverte sans édition) ; liste non relue pendant une édition déclarée (correction ouverte sans frappe, statut modifié) ni pendant un focus dans un champ, puis relue à la fin ; « Lu à hh:mm » sur la fiche.
- Tentatives (contre-revue, constat 3) : relecture périodique en 503, début de saisie, puis retour de visibilité → aucun GET avant l'échéance suivante sans saisie ; 401 / 403 lus sur le résultat de `refetch`.
- Tableau de bord (contre-revue, constat 4) : événement créé sans être courant pendant un repli → pris à l'échéance suivante ; réponse de repli tardive d'un ancien cycle après l'apparition d'un courant → ignorée ; onglet masqué pendant la requête par défaut, puis pendant la liste des événements → aucune requête suivante avant le retour, une seule reprise au retour (contre-revue 2, constat 5).
- Navigation : menus des 5 rôles (`navigation.test.tsx`).
- Mutations ciblées (minuterie, visibilité, saisie, `retry`, absence de relecture de la fiche, numéro de session (requêtes et téléchargements), purge à la connexion, clé de projection, voie Direction du middleware, ressource sans champs du compte, repli et relecture des événements du tableau de bord).

## 4. Risques et hypothèses

- **Charge** : environ 7 écrans CME / Direction × 1 à 3 requêtes par minute (3 seulement pour le tableau de bord en repli) ; la vue globale reste la requête la plus lourde (budget de requêtes SQL constant testé par T-60).
- **Champ de saisie oublié** dans les déclarations : la règle du focus couvre les champs ; chaque formulaire du suivi est déclaré et testé.
- **Hypothèse** : « événement courant » = celui marqué courant par l'administrateur (règle T-60) ; le repli ne concerne que le tableau de bord.
- `CompanyReadResource` : liste blanche ; toute nouvelle colonne devra être ajoutée explicitement.
- La purge à la connexion vide aussi les données d'un même utilisateur qui se reconnecte : coût d'un rechargement, accepté.

## 5. Ordre

1. Serveur : routes statistiques, middleware `companies.read`, ressource, tests.
2. Aperçu visuel du Tableau de bord, de la page Entreprises en consultation et de sa fiche (`show_widget`) avant le code d'écran.
3. Écran : numéro de session, signal et purge à la connexion, clés, `autoRefresh` et `editing`, extraction de la vue globale, Tableau de bord, Statistiques, Entreprises, Suivi.
4. Tests, mutations, recette navigateur (données fictives, 1280 et 375 px), PROGRESS, revue Codex du code.
