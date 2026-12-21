# Contre-revue du code T-60 — Service de statistiques unique et filtres

Date : **08/12/2026**. Branche vérifiée : **`feature/T-60-statistiques`**. Base `develop` : **`2e1bc9502c6c75c3df4194b8b6503bf0fadcf427`**. Implémentation non commitée.

Contre-revue selon le prompt, AGENTS.md et CLAUDE.md, comparée à `REVIEW-T-60-statistiques.md`, aux corrections de PROGRESS et au plan **v1.5**. La vue Graphiques de la décision 17 est examinée comme du code neuf. Les décisions validées sont conservées ; aucun fichier source ou test modifié par cette contre-revue.

## Suivi des trois constats

| Constat précédent | État | Vérification |
| --- | --- | --- |
| 1. Majeur — détail en cache conservé sans avertissement après 404/500 | **Corrigé** | `StatsPage.tsx`, `Drawer` : le 404 masque l'ancien contenu et son en-tête ; l'erreur transitoire signale le détail ancien et propose Réessayer. Sondes Chromium rejouées sur **les deux volets** : après quatre réponses 500, alerte et reprise disponibles ; après quatre réponses 404, contenu ancien absent et message hors sélection. Reprises réussies avec une nouvelle version du détail. Retirer les protections en mémoire fait échouer les deux nouveaux tests concernés. |
| 2. Mineur — focus sortant du volet et perdu à la fermeture | **Corrigé** | `Drawer` rend l'arrière-plan inactif, boucle Tab/Maj+Tab et restaure le focus. Dans Chromium, les deux sens restent dans le volet ; après sa disparition et la fin du nettoyage, le focus revient au déclencheur, et `#root.inert` vaut `false`, pour les deux types de volet. Entreprise → apprenant → fermeture : titre Statistiques focalisé et arrière-plan réactivé. |
| 3. Mineur — identifiant numérique long supprimé de l'adresse | **Corrigé** | `statsApi.ts` garde les identifiants en chaînes, sans conversion numérique ni limite de dix chiffres. Sondes : identifiant de onze chiffres et identifiants de vingt à trente chiffres conservés exactement dans l'adresse et les URL API, filtres et détails compris. Tests serveur : filtre inconnu de onze chiffres → 0 passage, valeur dépassant un entier → 422, détails entreprise **et** apprenant trop longs → 404. Les routes limitées à 18 chiffres empêchent l'appel du contrôleur avec un entier débordant. |

## Nouveaux constats

### 1. Mineur — La vue Graphiques déborde sur téléphone lorsque les colonnes contiennent plusieurs groupes

**Fichier :** `frontend/src/stats/StatsCharts.tsx:30` (`ChartCard`), `:194`–`:200` (`Columns`) et grille de `StatsCharts`.

**Bug confirmé dans Chromium à 375 × 812.** Les groupes de colonnes ont une largeur minimale de 4 rem, séparés par des espaces de 1 rem. La carte et la grille ne permettent pas de réduire leur largeur intrinsèque. Le conteneur censé défiler horizontalement s'agrandit donc avec ses colonnes, entraînant toutes les cartes et la page au-delà du téléphone.

**Scénario reproductible :** afficher Graphiques avec cinq filières et trois campus. Sonde avec données fictives : 15 passages répartis par filière en 1/2/3/4/5 et par campus en 5/5/5, cinq apprenants distincts ; plusieurs événements sélectionnés. Il n'est pas nécessaire de disposer de centaines de lignes pour atteindre le défaut.

**Mesures observées :** fenêtre **375 px**, largeur du document **680 px**, cartes **664 px**. Le graphique de colonnes a `clientWidth = scrollWidth = 624` : il élargit sa carte au lieu de contenir le défilement. Le petit jeu à deux groupes ne déborde pas, ce qui explique qu'une recette limitée puisse manquer ce cas.

**Impact :** défilement horizontal global et cartes partiellement hors écran, contrairement au comportement demandé à 375 px. Aucun calcul ni droit serveur affecté.

**Correction minimale :** permettre à la carte de rétrécir dans sa piste, par exemple `min-w-0` sur le `figure` de `ChartCard`, ou contraindre explicitement la piste à `minmax(0, 1fr)`, puis conserver le défilement dans `Columns`. Vérification diagnostique **uniquement dans la page du navigateur**, sans modifier le fichier : `figure { min-width: 0 }` ramène le document à **375 px** ; le conteneur des huit groupes mesure alors **303 px**, avec **624 px** de contenu défilant.

Ajouter une vérification navigateur à 375 px avec plusieurs filières/campus et événements : document sans débordement, colonnes défilant localement.

**Rareté / report :** nombre de groupes ordinaire pour cet écran ; pas un cas rare. Correction CSS limitée à intégrer dans T-60, avant réutilisation de l'écran pour la Direction.

### 2. Suggestion — Vérifier les proportions graphiques dans les tests, en plus des nombres et libellés

**Fichier :** `frontend/src/stats/stats.test.tsx:237` et `:260` ; fonction `ratio` dans `StatsCharts.tsx:25`.

**Faiblesse de validation confirmée, sans erreur de proportion constatée dans le code actuel.** Les deux tests Graphiques vérifient notamment les noms accessibles, la bascule, son adresse et l'absence de nouvelle requête. Ils ne détectent pas une disparition de plusieurs représentations visuelles si les textes restent corrects.

**Preuve locale :** remplacement **en mémoire**, par un plugin de transformation Vite, du résultat de `ratio(value, max)` par `0`. Cette mutation annule les longueurs de l'anneau et de plusieurs barres/colonnes sans changer leurs libellés. Les deux tests Graphiques restent **verts** : **2 réussis, 23 ignorés**, une transformation effectivement appliquée. Aucun fichier source ou test modifié.

**Amélioration proposée :** ajouter des attendus visuels ou géométriques indépendants sur un jeu fixe : segments 80/20, jauge à 80 %, hauteurs de colonnes 4/1, empilement à une seule valeur, puis zéro/null. La mutation `ratio = 0` doit faire échouer au moins un cas non vide. La vérification de largeur du constat 1 doit se faire dans un vrai navigateur ; JSDOM ne démontre pas l'absence de débordement.

**Rareté / report :** il s'agit d'une couverture insuffisante pour de futurs changements, pas d'un calcul actuellement erroné. Amélioration recommandée pendant T-60 ; report possible dans ERREURS_A_CORRIGER si accepté, sans incidence immédiate sur les données de T-61.

## Points vérifiés sans remarque

- **Même source de données :** la bascule Schéma/Graphiques réutilise la réponse de `overview`. Dans la sonde, elle produit **0 requête supplémentaire**. L'adresse devient `affichage=graphiques`, la présentation est retrouvée au rechargement, et ce paramètre disparaît en passant à Par entreprise ; le parseur le retire également hors vue globale.
- **Nombres et unités :** les compteurs restent ceux de la réponse serveur ; les nouveaux composants ne recomptent ni passages, ni apprenants, ni entreprises. Les sommes utilisées pour placer les arcs et les rapports de taille sont des opérations de dessin, distinctes d'un recalcul métier.
- **Anneau :** sur le jeu fictif de 5 passages, Retenu 4 et À l'étude 1, les deux segments mesurent **281,4867** et **70,3717** sur une circonférence **351,8584** ; décalage du second **−281,4867**. Proportions 80/20 conformes aux nombres et aux titres.
- **Jauge et barres :** taux serveur 80 %, longueur colorée **150,7964** sur **188,4956** ; colonnes 4/1 affichées à **112/28 px** ; barre de 2 passages sur 5 à **40 %**. Les classements sont dessinés relativement à leur maximum, sans modifier les valeurs affichées.
- **Niveaux et valeurs absentes :** un critère renseigné sur une seule catégorie remplit correctement sa barre ; critère sans valeur : aucun segment et moyenne « — ». Avec zéro passage, anneau et jauge colorés absents, textes 0/« — », sans division visible par zéro. Avec un passage, segment complet **351,8584** et jauge complète **188,4956**, moyenne 4,0 pour la valeur unique 4.
- **Accessibilité et bulles :** anneau, jauge, empilements et colonnes ont des descriptions accessibles reprenant les valeurs injectées ; légendes et nombres restent visibles. Les segments SVG fournissent des `title`, les barres/colonnes des titres reprenant libellé et valeur. Vérification des attributs, sans prétendre capturer les infobulles natives du système.
- **Moins d'animations :** préférence `reduce` réellement active dans Chromium ; figures sans animation d'entrée, transition des segments à **`none`**, aucune animation active sur le segment observé. La durée calculée de 0,7 s peut rester renseignée, mais la propriété `transition-property: none` empêche bien la transition. En mode normal, la transition de 0,7 s est disponible.
- **Volets après correction :** les relectures 404/500 et les reprises ont été testées avec une nouvelle version de contenu pour vérifier un véritable chargement réussi. Le retour de focus a été contrôlé après fermeture complète, pas pendant le démontage React. L'arrière-plan n'est pas laissé inactif après fermeture.
- **Droits et calculs existants :** les 36 tests statistiques restent verts, y compris matrice des filtres, populations, unités, lecture complète, vue croisée, droits des cinq rôles, permissions retirées et budgets de requêtes. Les seules modifications serveur ciblées de cette contre-revue concernent les bornes des routes de détail.

## Tests lancés et résultats exacts

| Contrôle | Résultat de cette contre-revue |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Stats` | **36 réussis, 551 assertions**, 56,14 s. |
| `docker compose run --rm -T php vendor/bin/phpstan analyse --memory-limit=1G` | **Réussi**, aucune erreur. |
| `docker compose run --rm -T php vendor/bin/pint --test` | **Réussi**, 287 fichiers. |
| `npm run lint` | **Réussi**. |
| `npx vitest run` | **382 réussis, 25 fichiers**, 40,25 s. |
| `npm run build` | **Réussi** ; avertissement de taille des chunks supérieur à 500 kB. |
| `npm run e2e` — une exécution, seule après les autres suites | **Réussi, code 0** ; parcours entreprise **20,7 s**, 21,9 s annoncées par Playwright. Base fictive `jobdating_e2e`. |
| Parseur réel évalué en mémoire | Identifiants longs conservés exactement dans les filtres et les deux détails ; présentation Graphiques conservée dans l'adresse de la vue globale et retirée des autres onglets. |
| Sondes Chromium, réponses fictives à 375 × 812 | Deux types de volet × relecture 404/500 puis reprise ; Tab/Maj+Tab, inertie et retour du focus ; entreprise → apprenant ; graphiques, zéro, valeur unique, null, réduction des animations, absence de requête supplémentaire ; débordement multi-groupes reproduit. **Aucune requête API inattendue.** |
| Mutation des protections du volet, transformation Vite en mémoire | Retour à l'ancien affichage du cache et suppression de son avertissement : **les deux tests de réouverture échouent comme attendu**. Une transformation appliquée, aucun fichier réécrit. |
| Mutation des proportions, transformation Vite en mémoire | `ratio = 0` : **2 tests Graphiques réussis, 23 ignorés**, 3,94 s ; faiblesse du constat 2. |
| `git diff --check` | **Réussi**, avertissement LF/CRLF sur CURRENT_TASK. |

La suite backend complète et les autres mutations annoncées dans PROGRESS sont des résultats communiqués par l'implémenteur, non réexécutés ici. L'e2e entreprise vérifie la non-régression de ce parcours ; les sondes de la nouvelle présentation utilisent une application compilée servie statiquement, avec API entièrement fictive et sans proxy vers Laravel.

Tous les serveurs statiques, navigateurs et instances Vitest des sondes ont été fermés. Après l'e2e, aucun conteneur e2e restant. Aucun vrai CV, fichier de Téléchargements, classeur ou contenu de `backend/.env` consulté manuellement ; aucune requête directe vers `jobdating` ou vers `jobdating_test` hors tests ; aucun appel à l'API réelle CME. Aucun fichier source, test, plan ou ancien rapport modifié, aucun commit ni push. Le CSS diagnostique et les mutations n'ont existé qu'en mémoire. Seul livrable ajouté : ce rapport.

## Verdict

**À fusionner après corrections mineures.** Les trois constats précédents sont corrigés et les contrôles demandés passent. Contenir le défilement des colonnes dans la vue Graphiques à 375 px, puis rejouer le cas multi-groupes. Renforcer également les tests de proportions est recommandé : les libellés seuls ne garantissent pas que les graphiques sont effectivement dessinés.
