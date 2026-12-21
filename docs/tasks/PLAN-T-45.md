# Plan T-45 (JD-45) — Suggestions d'entreprises aux apprenants (« Suggérée pour vous »)

Version 1.1 — 01/12/2026. Branche `feature/T-45-suggestions-entreprises` (base `develop`, `d2ac441`).

Références : `docs/tasks/CURRENT_TASK.md` (points tranchés le 01/12) ; `docs/DECISIONS.md` du 16/11 (« Profils recherchés d'une entreprise », « Compétences », « Référentiels, précisions »), du 19/11 (RG-ENTR-08 remplace PC-14) et du **01/12** (filière désactivée, présentation) ; CDC APP-00, APP-01 ; maquette `apprenant-01-ma-journee` ; code T-11 (profils recherchés), T-12 (compétences des apprenants), T-14 (« Ma journée »).

Historique : v1.0 → revue Codex `docs/reviews/REVIEW-PLAN-T-45.md` (« Plan validé après corrections mineures ») ; v1.1 : décision 5 confirmée, départage du tri (constat 1), matrice des désactivations (constat 2), budget de requêtes (constat 3). Code démarré sans contre-revue du plan (accord du 01/12).

Signalé : le texte des règles « V2 » RG-ENTR-08, RG-APP-01 et RG-APP-02 n'est pas dans le CDC du dépôt ; la règle appliquée est celle de DECISIONS.

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Où | Liste des entreprises de **« Ma journée »** ; la page « Entreprises » (T-40) reprendra le badge | 01/12 |
| 2 | Ordre | **Suggérées en premier**, puis les autres ; dans chaque groupe : nom sans accents ni majuscules, puis **identifiant** (départage stable) ; le frontend garde l'ordre du serveur | 01/12 |
| 3 | Présentation | Badge **« Suggérée pour vous » en rouge** et **raison** : filière et / ou compétences de l'apprenant qui correspondent | 01/12 |
| 4 | Valeurs désactivées | Une **compétence** ou une **filière** désactivée ne compte plus ; les associations restent (DECISIONS 16/11 et 01/12) | 01/12 |
| 5 | Données montrées | Uniquement l'**intersection** (ce que l'apprenant a ET que l'entreprise recherche), par identifiants puis libellés ; jamais le reste du profil recherché ; entreprise non suggérée : `{filiere: null, competences: []}` | 01/12 |

## 2. Règle

Une entreprise présente dans « Ma journée » (donc participante à l'événement courant, compte actif — filtre existant de T-14) est **suggérée** à l'apprenant connecté si :
- la **filière de sa classe** est active **et** figure dans les filières recherchées de l'entreprise ; **ou**
- au moins **une de ses compétences actives** figure dans les compétences recherchées de l'entreprise.
Une entreprise sans profil recherché n'est jamais suggérée. Aucune autre source (secteur, historique, passages).

## 3. Backend

### 3.1 Calcul

Nouveau service `CompanySuggestions::for(Learner $learner, array $companyIds): array<int, array{filiere: ?string, competences: list<string>}>` :
- filière : celle de la classe de l'apprenant, seulement si **active** ; une requête sur `company_filiere` (entreprises de la liste, cette filière) ;
- compétences : celles de l'apprenant **actives** (`learner_competence` + `competences.active`) ; une requête sur `company_competence` (entreprises de la liste, ces compétences) ;
- résultat : seulement les entreprises qui correspondent, avec le libellé de la filière correspondante et les libellés des compétences correspondantes (triés). Chaque critère désactivé disparaît **seul** : l'autre branche du « OU » reste (revue, constat 2).
- budget (revue, constat 3) : **quatre requêtes au plus, constantes** — filière active de la classe (jointure), compétences actives de l'apprenant (jointure), puis les deux correspondances limitées aux entreprises de la liste ; mesuré sur la réponse HTTP réelle, sans relations préchargées artificiellement.

### 3.2 Réponse de « Ma journée » (`GET /me/learner-event`)

`EventParticipationService::learnerView` ajoute à chaque entreprise :
- `suggested` (booléen) ;
- `reasons` : `{ filiere: string|null, competences: string[] }` (vide si non suggérée).
Ordre : suggérées puis autres, chacune par nom (comparaison insensible aux accents et aux majuscules).
Inchangé : périmètre (apprenant inscrit, non retiré, compte actif ; entreprises du courant, comptes actifs), champs existants, aucun contact, identifiant de connexion ni donnée d'évaluation.

### 3.3 Hors périmètre

Aucune route nouvelle, aucune migration, aucune nouvelle permission.

## 4. Frontend

- `src/events/api.ts` : type `LearnerDay` complété (`suggested`, `reasons`).
- `LearnerDayPage` :
  - titre « Entreprises présentes (N) » et, s'il y en a, « dont X suggérée(s) pour vous » ;
  - pour une entreprise suggérée : **badge rouge** « Suggérée pour vous » (texte et contraste AA, pas seulement la couleur) et **raison** : « Votre filière : JAVA » / « Vos compétences : Docker, Python » ;
  - présentation homogène avec la refonte de l'espace entreprise (cartes, initiales) ; mobile d'abord (maquette `apprenant-01`).

## 5. Tests

**Backend** (`tests/Feature/Events/LearnerSuggestionsTest.php` ; adaptation de `EventTest::test_ma_journee_sans_fuite` aux nouveaux champs) :
- suggestion par filière, par compétence, par les deux (raisons exactes) ; aucune correspondance ; entreprise sans profil ;
- désactivations croisées (revue, constat 2) : filière désactivée + compétence active commune → suggérée par la compétence seule ; compétence désactivée + filière active commune → suggérée par la filière seule ; compétences mêlées (commune active, commune désactivée, non recherchée) → seule la première en raison ; aucun critère actif restant → présente, `suggested=false`, raisons vides, associations conservées ; filière lue dans la classe actuelle après un changement de classe ;
- compétence d'un autre apprenant, filière recherchée différente → non suggérée ;
- entreprise désactivée, d'un autre événement → absente (comportement T-14 conservé) ;
- ordre : suggérées d'abord, puis alphabétique sans accents ni majuscules (« École » avant « Fintech ») ; deux noms équivalents départagés par l'identifiant, quel que soit l'ordre d'insertion ;
- confidentialité : valeurs recherchées par l'entreprise mais non portées par l'apprenant **absentes** de la réponse (sentinelles) ;
- nombre de requêtes constant et ≤ budget sur la réponse HTTP (2 et 20 entreprises, mêmes compétences, après échauffement) ;
- non-régression « Ma journée » : rôles, apprenant retiré ou non inscrit, entreprise désactivée, changement de courant ; sentinelles sur **tout** le JSON.

**Frontend** (`src/events/suggestions.test.tsx`) : ordre du serveur conservé, badge et raisons, compteur « dont X suggérées », aucune suggérée (liste complète, ni badge ni compteur), événement sans entreprise, erreur puis Réessayer, aucun événement.

Recette navigateur : apprenant de démonstration (compétence « .NET » déjà renseignée) avec une entreprise de démonstration aux profils recherchés correspondants, à 375 px et sur ordinateur, avec noms longs et plusieurs raisons (aucun débordement).

## 6. Risques et hypothèses

- Règles V2 citées mais absentes du CDC du dépôt (signalé).
- La filière vient de la classe de l'apprenant ; une classe sans filière active ne suggère que par les compétences.
- Charge : quatre requêtes au plus pour le calcul des suggestions (§ 3.1) par chargement de « Ma journée » ; mesure globale en T-51.

## 7. Ordre

1. Backend : service, réponse, tests.
2. Frontend : type, page, tests.
3. Contrôles (suite rapide, puis complète seule), recette navigateur, PROGRESS, prompt de revue Codex.
