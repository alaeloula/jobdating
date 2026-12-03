# Revue du code T-47 — Page « Entreprises » en cartes

Date : 03/12/2026. Branche : `feature/T-47-entreprises-cartes`. Base : `develop`, `9666337aee65b41933dca16cef82a2bfcd5558c2`. Changements non commités.

## Références et périmètre

Consignes `AGENTS.md` et `CLAUDE.md`, prompt T-47, `CURRENT_TASK.md` et points tranchés le 02/12, entrée T-47 de `PROGRESS.md`, CDC APP-00/APP-01, décisions du 01/12 relatives à T-40 et T-45. Les deux maquettes apprenant-01 et apprenant-02 ont été ouvertes comme références ; les choix d'interface validés pour T-47 priment sur leur ancienne présentation des entreprises.

Revue de `git diff develop` et du fichier non suivi `frontend/src/learner/companyViews.test.tsx` : carte et ligne, page Entreprises, résumé Ma journée et tests adaptés. Aucun changement backend. Aucun fichier de code modifié pendant la revue ; seul ce rapport est ajouté.

## Constats

### 1. Mineur — L'emplacement long rend la ligne compacte inutilisable

**Bug confirmé.** Fichier : `frontend/src/learner/LearnerCompanyCard.tsx:141`, avec le conteneur masquant le dépassement dans `frontend/src/pages/LearnerCompaniesPage.tsx:213`.

L'emplacement porte `shrink-0` sans largeur maximale. `overflow-wrap:anywhere` ne suffit pas : le bloc prend sa largeur intrinsèque au lieu de rétrécir. Il consomme la place du bloc nom/secteur/raison, puis est coupé par le `overflow-hidden` de la liste.

**Reproduction :** sur ordinateur, choisir Liste ; utiliser une entreprise fictive dont `floor` et `table_label` contiennent chacun 50 caractères `W`. Ces longueurs sont autorisées par la validation de `backend/app/Http/Controllers/EventParticipantController.php:127` et `:128` (`max:50`). Avec un nom long et une raison de suggestion, le défaut devient particulièrement visible. Aucun appel backend n'est nécessaire pour le reproduire.

**Preuve navigateur :** dans la largeur réelle du contenu apprenant (`max-w-3xl`, avec marges internes), à 1024 et 1280 px de fenêtre, la liste mesure 734 px mais son contenu déborde jusqu'à 1479 px. L'emplacement mesure environ 1403 px. Avec le jeu fictif long testé, la première ligne atteint 9331 px de hauteur, le nom et la raison revenant presque caractère par caractère. Le débordement est masqué : l'absence de défilement horizontal de la page ne garantit donc pas la lisibilité.

**Impact :** emplacement incomplet, lecture du nom et de la suggestion fortement dégradée en vue Liste. Les cartes restent utilisables avec les mêmes données.

**Correctif minimal :** borner la colonne emplacement à une fraction de la ligne, autoriser son rétrécissement (`min-w-0`, largeur maximale et retour à la ligne), et conserver une largeur utile au bloc principal. Ajouter une vérification navigateur avec les longueurs maximales autorisées ; ne pas se limiter à rechercher les classes ou le texte dans le DOM.

**Fréquence / report :** cas limite probablement rare, fréquence réelle inconnue. Sans dépendance technique identifiée pour les tâches suivantes ; report possible dans `ERREURS_A_CORRIGER.md` si explicitement accepté, avec conservation de ce scénario.

### 2. Mineur — Contraste insuffisant des petits libellés d'emplacement

**Bug confirmé.** Fichier : `frontend/src/learner/LearnerCompanyCard.tsx:99` et `:103`.

**Reproduction :** afficher une carte avec un étage ou une table. Les libellés « Étage » et « Table » sont en `text-xs text-slate-500` sur le fond `bg-indigo-50/70` du bloc emplacement.

**Preuve :** couleurs du build local résolues dans Edge et composées sur le fond blanc de la carte : texte RGB (98, 116, 142), fond RGB (243, 246, 255), soit un contraste d'environ **4,41:1**, inférieur au seuil AA de 4,5:1 pour ce petit texte. Le badge de suggestion atteint environ 4,77:1 et la pastille de secteur renseigné 7,23:1 ; ils ne présentent pas ce défaut.

**Impact :** lisibilité réduite des libellés pour les personnes ayant une basse vision. Les valeurs d'emplacement restent visibles.

**Correctif minimal :** assombrir les libellés, par exemple avec `text-slate-600`, puis contrôler le contraste calculé sur le fond final.

**Fréquence / report :** systématique dès qu'un emplacement est renseigné, donc non rare. Pas de dépendance technique identifiée pour les tâches suivantes ; correction locale simple à traiter avant fusion.

## Points vérifiés sans remarque

- Les deux présentations parcourent le même tableau `shown`, sans tri supplémentaire. Le résumé conserve `slice(0, 3)` et réutilise exactement la même carte. Aucune donnée nouvelle, description ou adresse web ajoutée ; raison limitée aux champs déjà fournis par l'API.
- Recherche, filtres, paramètres d'adresse, compteurs, reprise après erreur et avertissement sur les données en cache restent inchangés dans le diff. Les tests ciblés existants passent.
- Cartes par défaut ; seules les valeurs stockées égales à `list` activent Liste. Valeur inconnue : retour aux cartes, également vérifié sur le rendu navigateur. Lecture et écriture du stockage protégées séparément par `try/catch` ; le test de stockage indisponible passe.
- Bascule avec `aria-pressed`, choix mémorisé puis repris lors d'une nouvelle visite, retour aux cartes : tests réussis. Le changement de présentation ne modifie pas les paramètres d'adresse.
- À 375 px, bascule masquée et cartes visibles, même avec Liste mémorisée. À 1024 et 1280 px, la présentation choisie est seule visible. Contrôle de l'arbre d'accessibilité Edge : une seule liste non ignorée dans chacun des 18 rendus vérifiés (trois largeurs, valeurs `cards`/`list`/inconnue, données usuelles/longues). Le double DOM n'entraîne pas de double liste exposée. Il s'agit d'un contrôle de l'arbre, pas d'une session avec lecteur d'écran humain.
- Cartes : noms, secteurs, raisons et emplacements longs reviennent à la ligne sans débordement horizontal dans les trois largeurs testées. Étage seul, table seule et absence totale d'emplacement vérifiés sur des données fictives ; tiret pour la partie manquante, « Emplacement à venir » si les deux manquent.
- Suggestion identifiable par du texte, badge et raison, sans dépendre uniquement du rouge. Badge normal entièrement contenu dans les cartes mesurées, y compris à trois colonnes. Hiérarchie de page conservée (`h1`, puis `h2`) ; noms en paragraphes et emplacement en liste de définitions.

## Couverture des tests et limites

Les cinq nouveaux tests couvrent les comportements principaux annoncés. Ils ne contrôlent pas la géométrie des lignes ni le contraste : ils passent malgré les deux défauts ci-dessus. Les assertions `hidden` / `lg:block` / `lg:hidden` sont des contrôles structurels ; dans jsdom, les recherches par rôle n'établissent pas à elles seules ce qui est réellement annoncé selon la largeur. Le contrôle Edge complète ici cette couverture.

Cas absents du nouveau fichier : valeur stockée inconnue, champs d'emplacement présents séparément, valeurs longues et conservation des filtres lors d'une bascule. Le premier et les cas d'emplacement ont été contrôlés séparément pendant cette revue ; la logique des filtres est inchangée. Ajouter en priorité une vérification de mise en page correspondant au constat 1.

Mesures sur des rendus du véritable composant via React, cache de requête alimenté avec des données fictives, styles du build local et enveloppe de la largeur du layout apprenant. Aucun parcours authentifié de bout en bout à l'API. Les fixtures et scripts de mesure sont temporaires, hors dépôt ; le navigateur de contrôle a été fermé.

## Contrôles locaux

Exécutés dans `frontend` :

| Commande | Résultat |
| --- | --- |
| `npm run lint` | Succès, aucune erreur signalée |
| `npx vitest run src/learner src/events` | **7 fichiers, 87 tests réussis** ; durée 37,63 s |
| `npm run build` | Succès TypeScript et Vite ; 238 modules transformés |
| `git diff --check` | Succès ; avertissements de conversion LF/CRLF uniquement |

Le build signale certains chunks supérieurs à 500 kB, avertissement non bloquant. Les 245 tests de la suite frontend complète annoncés dans `PROGRESS` n'ont pas été rejoués ici. Aucun test backend requis ou lancé : diff backend vide.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation de la base locale `jobdating`. Exclusions du prompt respectées. Aucun commit, push ou changement du code.

## Verdict

**À fusionner après corrections mineures.** Corriger le dimensionnement de l'emplacement en vue Liste et le contraste des deux libellés. Aucun défaut bloquant ou majeur relevé dans le périmètre audité.
