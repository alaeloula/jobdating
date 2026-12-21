# Contre-revue du code T-23 — Liste des apprenants côté entreprise

Date : 30/11/2026. Branche : `feature/T-23-apprenants-entreprise`. Base : `develop`, commit `51ae72d`, également HEAD. Modifications non commitées.

## Périmètre

Contre-revue limitée des trois constats de `REVIEW-T-23-apprenants-entreprise.md`, des corrections frontend annoncées dans PROGRESS et des effets de bord demandés. Références : plan T-23 v1.1, décisions 1 à 8 et CURRENT_TASK ; AGENTS.md et CLAUDE.md appliqués. Aucune décision métier remise en cause.

Aucun code applicatif ni test du dépôt modifié, aucun commit ni push. Seul ce rapport est ajouté. Les contrôles supplémentaires sont placés dans un répertoire temporaire extérieur au dépôt.

## Constats rejoués

| Constat initial | État | Vérification et résultat |
|---|---|---|
| 1 — Ancienne pagination réactivée après une erreur au changement d'événement | **Corrigé** | `frontend/src/pages/CompanyLearnersPage.tsx:32` n'accepte le contexte que si la réponse est réussie, sans relecture ni données de remplacement. À `:37`, le passage à B fixe durablement la page 1. Le test « revue constat 1 » rejoué observe exactement `['', '?page=2', '']`, puis `['', '?page=2', '', '']` après « Réessayer ». Pas de retour automatique en page 2 ni de lignes de A après l'erreur de relecture de B. |
| 2 — Page devenue vide sans possibilité de retour | **Corrigé** | `CompanyLearnersPage.tsx:40` ramène la page hors limites à la dernière page valide. À `:183`, « Aucun résultat » dépend du total nul ; à `:185`, la navigation reste prévue si la page courante dépasse 1. Le scénario 51 → 49 inscrits est rejoué : retour automatique en page 1, lignes à nouveau affichées, absence du faux message « Aucun résultat ». |
| 3 — Indication absente lors d'une relecture de la même clé | **Corrigé** | `CompanyLearnersPage.tsx:52` utilise une requête en cours avec une liste affichable, sans exiger `isPlaceholderData`. Le test « revue constat 3 » invalide la même requête : « Mise à jour… » apparaît, les lignes restent visibles, puis l'indication disparaît après la réponse. |

Les trois nouveaux tests de non-régression sont dans la suite frontend exécutée. Aucun des constats initiaux ne nécessite de report dans `docs/ERREURS_A_CORRIGER.md`.

## Effets de bord

Trois contrôles React complémentaires ont été exécutés avec API fictive, nouvelles tentatives automatiques désactivées comme dans les tests du dépôt, et composant rendu sous **StrictMode** :

- **Changement d'événement et page hors limites dans la même réponse :** page 1 de A, puis page 2 vide de B avec `last_page=1`. Retour en page 1 de B, séquence exacte `['', '?page=2', '']`, sans aller-retour entre les deux corrections. Les lignes de A ne restent pas affichées après le nouveau résultat ; aucun chargement ni message d'erreur résiduel.
- **Total nul sur une page supérieure à 1 :** page 2 avec `total=0`, `last_page=1`. Relecture de la page 1 vide, compteur nul et message « Aucun résultat », sans chargement persistant ni nouvelle pagination automatique.
- **Échec de la relecture après correction d'une page hors limites :** la page 2 devenue invalide provoque un retour en page 1 ; cette relecture échoue. L'erreur reste consultable, aucun retour automatique en page 2. « Réessayer » demande uniquement la page 1 ; après succès, compteur et lignes sont actualisés, l'alerte disparaît. Séquence exacte `['', '?page=2', '', '']`.

La lecture du bloc `fresh` confirme la priorité donnée au changement d'événement : la correction de pagination se trouve dans le `else if`, donc les deux transitions ne sont pas appliquées simultanément à la même réponse. Les mises à jour pendant le rendu sont conditionnées par un changement de contexte ou une page effectivement hors limites ; aucune boucle de rendu n'a été observée dans ces scénarios sous StrictMode.

Le test existant de réponse tardive d'une ancienne saisie a également été rejoué avec succès dans la suite régulière. Le chargement initial, l'erreur initiale avec nouvel essai, les filtres et la non-participation restent couverts et verts. La correction de `switching` ne maintient plus « Chargement… » après une erreur sans requête en cours.

## Nouveaux constats

Aucun nouveau défaut confirmé dans les corrections examinées. Aucun constat supplémentaire à classer ou à reporter. Cette conclusion concerne la contre-revue limitée et les scénarios exécutés ; elle ne constitue pas une nouvelle revue exhaustive du backend ou de la future fiche T-24.

## Validation et limites

### Exécuté pendant cette contre-revue

- Branche et base vérifiées ; lecture du code corrigé, des tests, du plan et du paragraphe PROGRESS correspondant.
- `npm.cmd run test -- src/companies src/layout` : **41 tests réussis, 4 fichiers**, code de sortie 0, 8,34 s. Les 12 tests de l'annuaire, dont les trois nouveaux, sont inclus.
- Contrôles complémentaires temporaires sous StrictMode : **3 tests réussis, 12 existants désélectionnés**, code de sortie 0, 6,92 s. Ils vérifient les résultats corrigés et les séquences d'appels, sans modification des sources du dépôt.
- `docker ps` avant tests backend : uniquement MySQL et Mailpit, aucun conteneur de tests actif. Une seule commande backend exécutée, sur la configuration de test `jobdating_test`.
- `docker compose run --rm -T php php artisan test tests/Feature/Companies/CompanyLearnersTest.php` : **22 tests réussis, 103 assertions**, code de sortie 0, 26,70 s. Droits, périmètre, données exposées et recherche ciblés restent verts.

### Communiqué par l'implémenteur, non rejoué intégralement

PROGRESS, corrections du 30/11 : frontend lint, **173 tests** et build réussis ; page revérifiée dans le navigateur intégré. L'implémenteur indique que chacun des trois tests a été vérifié rouge sans sa correction ; ce retrait des protections n'a pas été reproduit ici.

Backend annoncé inchangé depuis la suite complète verte : **665 tests réussis, 3 575 assertions**, code de sortie 0. Les suites complètes, le lint, le build et les analyses statiques ne sont pas présentés comme rejoués pendant cette contre-revue.

Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; exclusions respectées. Aucune interrogation de la base locale `jobdating`, aucune requête partenaire. Pas de nouvelle recette visuelle réelle à 375 px : les tests DOM et StrictMode ne certifient pas le rendu CSS.

## Verdict

**À fusionner.** Les trois constats initiaux sont corrigés, leurs scénarios sont rejoués avec succès et les effets de bord demandés passent. Aucun nouveau défaut confirmé dans le périmètre de cette contre-revue.
