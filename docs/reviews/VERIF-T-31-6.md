# Vérification du code T-31 — sixième vérification

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Modifications non commitées.

Vérification ciblée selon le prompt, `AGENTS.md`, `CLAUDE.md`, `VERIF-T-31-5.md` et la correction décrite dans PROGRESS. Aucun fichier de code ou de test du dépôt modifié ; seul ce rapport est créé.

## Suivi des deux scénarios du constat majeur

Le rapport précédent contenait un défaut commun, reproduit sous deux variantes. Les deux lignes ci-dessous suivent ces variantes.

| Constat précédent | État | Preuve locale |
| --- | --- | --- |
| Ancien parent Non retenu effaçant une opportunité plus récente, déjà confirmée par PATCH | **Corrigé** | La sonde précédente réussit : après traitement du GET ancien, Stage reste sélectionné avec le parent compatible. `useEvaluationAutosave.ts:24`, `:152` et `:319` protègent désormais le couple entier avant la fusion puis `cascade`. |
| Ancienne demande de suivi désactivée effaçant un recruteur plus récent, déjà confirmé par PATCH | **Corrigé** | La sonde précédente réussit : le recruteur reste visible et coché après traitement du GET ancien. La même protection symétrique couvre `followup_requested` et `recruiter_id`. Les deux tests du dépôt ajoutés à `evaluation.test.tsx:620` passent également. |

## Nouveaux constats

Aucun nouveau défaut reproduit dans le périmètre vérifié.

## Points vérifiés sans remarque

`GROUPS` décrit les deux couples disjoints ; `withGroups` étend la protection dès que l'un des membres est protégé. Cette extension intervient dans les deux fusions : réponse PATCH (`useEvaluationAutosave.ts:146`) et relecture GET (`:312`). La cascade métier reste appliquée après la fusion. Ainsi, un parent ancien ne peut plus annuler indirectement un enfant protégé.

La protection est recalculée pour chaque réponse, sans verrou permanent du couple. Quatre nouvelles sondes prolongent les scénarios corrigés : après le premier GET ancien effectivement traité, une nouvelle relecture est lancée alors que le couple est libre. Elle applique correctement soit un nouveau parent incompatible et son effacement associé, soit un nouvel enfant avec un parent compatible, pour opportunités et recruteur. Le changement serveur légitime est donc repris lors de cette nouvelle relecture.

Reprise de l'inventaire précédent : lecture des chemins et rejeu des scénarios locaux, sans prétendre couvrir tous les ordonnancements possibles.

| Chemin | Résultat de la vérification |
| --- | --- |
| Chargement initial / changement de passage | Initialisation et isolation par passage conservées. |
| Saisie immédiate / commentaire différé | Versions, file et protection des champs occupés conservées ; l'effacement demandé d'une dépendance déjà vide reste mémorisé. |
| PATCH 200 / réponse rejouée | Fusion par versions et attente, désormais étendue au couple ; cascade et alimentation des libellés conservées. Les sondes PATCH précédentes passent. |
| Nouvelle tentative réseau / 5xx / `event_busy` | Corps et UUID figés, une seule requête en vol ; retour dans la fusion PATCH commune. Tests livrés réussis. |
| Refus 422 | Rétablissement ciblé, conservation de la saisie plus récente et renvoi des rubriques valides maintenus. Sondes de file et refus successifs réussies. |
| GET après refus / fermeture | Instantané propre à chaque relecture et protection étendue aux deux membres. Relectures croisées, ancien parent et reprise ultérieure d'un couple libre réussis. |
| GET passif / invalidation CV | Pas de réconciliation des valeurs du hook depuis cette projection. Les deux sondes d'invalidation retardée passent. |
| Options | Pas de sélection automatique à leur arrivée ; le recruteur créé reste visible et sélectionné lorsque leur rechargement échoue en 503. |
| `SavedLabels` | Sondes de libellé initial, nouveau choix, référence absente, renommage, état actif et non-mutation réussies. Pas de garantie supplémentaire de versionnement des référentiels alléguée. |
| POST recruteur / doublon | Conservation du contact et contrôle de l'intention, du montage, du suivi actif et de l'état modifiable maintenus. Retours retardés après fermeture, choix plus récent, doublon et désactivation réussis. |
| Terminer / Annuler / fermeture serveur | Barrière et transitions conservées, tests livrés réussis ; pas de PATCH d'association tardif après Terminer dans la sonde dédiée. |

## Tests locaux exécutés

Commandes exécutées depuis `frontend` :

| Commande | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **108 tests réussis**, 6 fichiers, durée totale **11,35 s**, code 0. |
| `npm run build` | Réussi, code 0, TypeScript/Vite, 244 modules ; avertissement de taille des paquets sans échec. |
| `git diff --check` depuis la racine | Réussi, code 0 ; avertissements de conversion LF/CRLF sur les fichiers déjà modifiés. |

Sondes indépendantes hors dépôt : `%TEMP%\jd31-verif6-probes\verif6.test.tsx`, configuration temporaire reprenant celle du projet, imports des sources réelles, React/JSDOM et transport simulé avec données fictives.

Commande PowerShell exécutée, avec `$probeDir = Join-Path $env:TEMP 'jd31-verif6-probes'` :

```powershell
npx vitest run --config "$probeDir\vite.config.mts" -t 'verif' --reporter=json --outputFile="$probeDir\results.json"
```

Résultat JSON : **25 réussies, 0 échec, 23 ignorées**, `success: true`. Les 23 tests ignorés sont les tests de départ copiés dans le fichier temporaire, exclus par le filtre ; les 108 tests du dépôt ont été exécutés séparément sans ce filtre. L'intervalle des tests sélectionnés est d'environ **4,55 s** selon le JSON ; ce mode n'affiche pas la durée totale Vitest.

Les 25 sondes comprennent les **21 sondes du rapport précédent, dont les deux alors en échec**, et les **quatre nouvelles sondes de reprise d'un couple libre**. Les anciennes variantes GET/PATCH avec dépendance initialement vide et les protections de création de recruteur restent vertes.

Backend inchangé depuis la vérification précédente : aucun test backend exécuté, conformément au prompt. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Pas de recette visuelle, de lecteur d'écran ou de concurrence MySQL dans cette vérification. Aucun commit ni push.

## Verdict

**À fusionner.** Les deux variantes du défaut majeur sont corrigées et les sondes précédentes passent. La fusion par couple conserve les choix récents tout en permettant à une relecture ultérieure de reprendre un état serveur légitime lorsque le couple est libre. Aucun nouveau défaut reproduit ; contrôles locaux demandés réussis.
