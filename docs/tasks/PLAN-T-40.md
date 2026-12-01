# Plan T-40 (JD-32) — Espace apprenant : « Ma journée », entreprises présentes, état du CV

Version 1.1 — 01/12/2026. Branche `feature/T-40-espace-apprenant` (base `develop`, `921d105`).

Références : `docs/tasks/CURRENT_TASK.md` (points tranchés le 01/12) ; CDC APP-00, APP-01, APP-03 ; DECISIONS du 23/11 et du 01/12 (T-45, T-15, **T-40**) ; maquettes `apprenant-01-ma-journee`, `apprenant-02-entreprises` ; code T-14 / T-45 / T-15 (`GET /me/learner-event`), T-21 (`GET /me/cv`, `MyCvPage`).

Historique : v1.0 → revue Codex `docs/reviews/REVIEW-PLAN-T-40.md` (« Plan validé après corrections mineures ») ; v1.1 : décisions 5 à 8 confirmées, valeurs manquantes et normalisation des filtres (constat 1), filtres inconnus dans l'adresse (constat 2), deux requêtes indépendantes dans « Ma journée » (constat 3). Code démarré sans contre-revue du plan (accord du 01/12).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Informations d'une entreprise | Nom (initiales), secteur s'il est renseigné, emplacement (étage, table), suggestion et raison ; ni description ni site web ; pas de fenêtre de détail | 01/12 |
| 2 | Filtres | Recherche par nom, secteur, étage | 01/12 |
| 3 | Résumé dans « Ma journée » | 3 premières entreprises (suggérées d'abord) + « Tout voir (N) » vers « Entreprises » | 01/12 |
| 4 | Rencontrée / Mes passages | Hors périmètre : JD-46, après T-30 | 01/12 |
| 5 | Source des données | **Aucune route nouvelle** : la page « Entreprises » relit `GET /me/learner-event` (même cache que « Ma journée ») ; l'état du CV relit `GET /me/cv` (même cache que « Mon CV ») | 01/12 |
| 6 | Recherche et filtres | Côté navigateur (quelques dizaines d'entreprises au plus), insensibles aux accents et aux majuscules ; état dans l'adresse (`?q=&secteur=&etage=`), conservé au retour | 01/12 |
| 7 | Valeurs des filtres | Déduites de la liste **complète** reçue (avant filtrage) : secteurs présents (+ « Secteur non renseigné » si un secteur manque), étages présents (+ « Étage non renseigné » si un étage manque, table seule comprise) ; triés | 01/12 |
| 8 | État du CV sans événement courant | Affiché quand même dans « Ma journée » (l'état du CV ne dépend pas de l'événement) | 01/12 |

## 2. Backend

Aucun changement de route, de migration ni de permission. Le périmètre reste celui de `learnerView` (apprenant inscrit, non retiré, compte actif ; entreprises du courant, comptes actifs) et de `/me/cv` (son CV seulement).

Tests de non-régression existants : `EventTest` (« Ma journée »), `LearnerSuggestionsTest`, `ProgramTest`, tests CV T-21. Ajout si absent : un apprenant non inscrit au courant ne reçoit aucune entreprise (critère d'acceptation d'APP-01) — déjà couvert par `test_apprenant_retire_ou_non_inscrit_recoit_un_etat_vide` ; à vérifier, pas de doublon.

## 3. Frontend

### 3.1 Menu apprenant

« Ma journée », **« Entreprises »** (`/ma-journee/entreprises`, icône liste), « Mon CV » — maquette : « Mes passages » viendra avec JD-46.

### 3.2 Page « Entreprises » (`LearnerCompaniesPage`)

- Titre « Entreprises présentes (N) » et « dont X suggérée(s) pour vous ».
- Champ « Rechercher une entreprise » ; menus « Secteur » et « Étage » ; « Effacer les filtres » si un filtre est actif ; compteur « X résultat(s) ».
- Cartes : initiales, nom, secteur ou « Secteur non renseigné », pastille emplacement (« Étage 1 · B12 ») ; carte suggérée : bordure et badge rouges, raison (composant partagé avec « Ma journée », extrait de `LearnerDayPage`).
- Ordre du serveur conservé (suggérées d'abord) après filtrage.
- États : chargement ; erreur complète + Réessayer ; « dernières informations connues » avec données (exclusifs, comme T-45) ; aucun événement (`null`) ; événement sans entreprise ; aucun résultat pour les filtres (« Aucune entreprise ne correspond » + « Effacer les filtres »).
- Mobile d'abord (375 px) : noms et emplacements longs bornés à la carte (T-45, constat 2).

### 3.2 bis Normalisation et adresse (revue du plan, constats 1 et 2)

- Une seule normalisation pour les options, la comparaison et la lecture de l'adresse : sans accents, minuscules, espaces des bords retirés et espaces internes réduits à un ; affichage avec le libellé d'origine (premier rencontré).
- Valeurs techniques distinctes : `s:<valeur normalisée>` / `f:<valeur normalisée>` pour un vrai libellé, `aucun` pour une valeur manquante (un étage réellement nommé « non renseigné » reste `f:non renseigne`, sans collision).
- Adresse `?q=&secteur=&etage=` : vérifiée seulement après une lecture **réussie avec un événement** ; une valeur de filtre absente des options est retirée (remplacement de l'entrée d'historique), la recherche et les autres filtres valides sont gardés ; rien n'est effacé pendant un chargement, une erreur ou sans événement. L'adresse ne fournit jamais d'identifiant d'événement.

### 3.3 « Ma journée »

Ordre : événement ; **état du CV** ; programme ; entreprises.
- État du CV (`/me/cv`, même cache que « Mon CV ») : chargement propre (« Vérification de votre CV… ») ; « CV disponible pour les entreprises · ajouté le JJ/MM/AAAA » (vert, date à l'heure du Maroc) ou, seulement sur une réponse réussie `null`, « CV manquant : contactez l'équipe CME » (ambre) ; lien « Mon CV ». En erreur, **l'erreur du bloc remplace l'ancien état** (jamais un faux « manquant » ni une ancienne disponibilité présentée comme vérifiée) avec son propre Réessayer. Les deux requêtes (événement, CV) sont indépendantes : chacune a son chargement, son erreur et sa reprise, sans bloquer l'autre (revue du plan, constat 3).
- Entreprises : « Entreprises présentes » + lien « Tout voir (N) » ; 3 premières cartes (suggérées d'abord) ; « Les entreprises seront bientôt annoncées » si aucune.
- Sans événement courant : message actuel + état du CV.

## 4. Tests

**Frontend** (`src/learner/learnerSpace.test.tsx`) :
- menu apprenant (Ma journée, Entreprises, Mon CV) ;
- « Ma journée » : 3 premières dans l'ordre du serveur, suggérées d'abord ; « Tout voir (N) » mène à « Entreprises » ; moins de 3 entreprises ; aucune ; CV disponible (date) / manquant ; erreur du bloc CV seule (le reste visible) puis Réessayer ; sans événement : état du CV visible ;
- « Ma journée », deux requêtes : événement en erreur / CV réussi ; CV en erreur / événement réussi ; réponse retardée de l'une sans bloquer l'autre ; CV disponible → erreur → succès `null` (« manquant ») ; `null` → erreur → disponible ; deux reprises ciblées ;
- « Entreprises » : liste complète (plus de 3), badge et raison ; recherche sans accents, majuscules ni espaces en trop ; filtre secteur (dont « Secteur non renseigné ») ; filtre étage (« Étage non renseigné » : étage et table nuls, table seule ; étage sans table ; variantes d'accents / casse / espaces ; libellé réel ressemblant à l'option spéciale) ; combinaison ; aucun résultat + Effacer ; filtres dans l'adresse conservés au retour ; lien direct avec réponse retardée ; valeur inconnue retirée sans perdre la recherche ; erreur complète / dernières informations / `null` → erreur (une seule alerte) ; route réservée à l'apprenant, onglet « Ma journée » non actif sur « Entreprises » ;
- tests existants T-45 et T-15 adaptés (« Ma journée » ne montre plus toute la liste).

**Backend** : suite rapide puis complète (aucun changement attendu).

Recette navigateur : apprenant de démonstration, 375 px et ordinateur ; filtres, retour arrière, textes longs.

## 5. Risques et hypothèses

- Sans secteur saisi, le filtre secteur n'a qu'une valeur (« Secteur non renseigné ») : il reste affiché, utile dès que la CME renseigne les secteurs.
- Les étages sont des textes libres (`floor`) : normalisés comme décrit au § 3.2 bis.
- Le texte de « Mon CV » (« Aucun CV validé pour l'instant ») diffère du libellé d'APP-00 (« CV manquant : contactez l'équipe CME ») : APP-00 appliqué dans « Ma journée » ; « Mon CV » inchangé (signalé).

## 6. Ordre

1. Composants partagés (carte entreprise, raison), page « Entreprises », menu, route.
2. « Ma journée » : bloc CV, résumé des entreprises.
3. Tests, contrôles, recette, PROGRESS, prompt de revue Codex.
