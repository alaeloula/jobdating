# Revue du code T-40b — « Mes passages » de l'apprenant

**18 décembre 2026** · JD-46 · `feature/T-40b-mes-passages` · base `develop` (`7c90c55`) · modifications locales, fichiers nouveaux compris.

La revue s’appuie sur le plan v1.2, les neuf décisions de la tâche, APP-02, RG-EVA-04, PC-12 et RG-ACC-01 à 04. La barre du bas à toutes les largeurs et le périmètre de « Rencontrée » limité à l’événement courant sont validés. Les cas E-01 à E-18 restent acceptés. [Plan v1.2](../tasks/PLAN-T-40b.md) · [Tâche](../tasks/CURRENT_TASK.md) · [CDC, APP-02](../reference/CAHIER_DES_CHARGES_V2.md#L865)

## Constats

### 1. Mineur — Après un échec de relecture, la page peut rester vide ou afficher un historique périmé sans avertissement

**Bug confirmé.** La condition d’erreur exige `!passages.data`. TanStack Query conserve le résultat précédent lorsqu’une relecture échoue. Un ancien tableau vide est une valeur présente, donc le message d’erreur reste masqué. Le message « Vous n’avez encore rencontré aucune entreprise » disparaît aussi, car la requête a quitté l’état de succès. Avec un ancien tableau non vide, la liste reste affichée sans avertissement ni bouton de reprise. [LearnerPassagesPage.tsx:30](../../frontend/src/pages/LearnerPassagesPage.tsx#L30) · [LearnerPassagesPage.tsx:40](../../frontend/src/pages/LearnerPassagesPage.tsx#L40) · [LearnerPassagesPage.tsx:49](../../frontend/src/pages/LearnerPassagesPage.tsx#L49)

Deux sondes chargent « Mes passages », ouvrent « Entreprises », puis reviennent sur l’historique avec un 503 fictif. Avec un cache vide, le contenu se limite au titre et à l’introduction. Avec un cache rempli, les anciennes rencontres restent à l’écran sans indication, même si l’une a pu être annulée entre-temps. Dans les deux cas, aucun bouton « Réessayer » n’est disponible. Chromium reproduit les deux résultats sur le build après quatre réponses 503 consécutives. Le test existant exerce l’échec du premier chargement. [learnerPassages.test.tsx:170](../../frontend/src/learner/learnerPassages.test.tsx#L170)

**Correction minimale.** Afficher l’erreur et « Réessayer » lorsque le cache est vide. Si la liste contient des résultats antérieurs, les signaler comme les dernières données connues et proposer un nouvel essai. Tester l’échec d’une seconde lecture avec les deux formes de cache.

**À corriger.** Le retour sur l’historique avec un cache est courant. Une panne peut laisser une page sans recours ou ambiguë sur la fraîcheur de ses données.

### 2. Mineur — Un retour par l’onglet peut ouvrir l’historique au milieu de la liste

**Bug confirmé dans Chromium.** L’onglet change de route dans la barre fixe. « Mes passages » conserve la position de défilement de la page précédente lorsqu’il dispose déjà de suffisamment de lignes en cache. À 375 px, la recette passe d’« Entreprises » au nouvel onglet après avoir défilé de 660 px. La position reste à 660 px et le titre est à 563 px au-dessus de la fenêtre. À 1 280 px, la position reste à 634 px. Les groupes les plus récents passent ainsi hors écran dès l’ouverture. [LearnerPassagesPage.tsx:12](../../frontend/src/pages/LearnerPassagesPage.tsx#L12) · [AppLayout.tsx:55](../../frontend/src/layout/AppLayout.tsx#L55)

**Correction minimale.** Remonter en haut de l’historique à l’ouverture depuis un autre onglet, comme le fait la page « Entreprises ». Rejouer le changement d’onglet après défilement avec un historique en cache. [LearnerCompaniesPage.tsx:54](../../frontend/src/pages/LearnerCompaniesPage.tsx#L54)

**À corriger.** Le scénario est reproductible après un défilement ordinaire et gêne l’accès aux rencontres les plus récentes.

### 3. Mineur — Le test d’invariance de « Ma journée » ne compare que les pastilles

**Lacune de couverture confirmée par lecture du test.** Le test compare la réponse complète de `/me/learner-passages` aux trois étapes du passage. Pour `/me/learner-event`, il utilise `met()`, qui extrait seulement le couple nom et booléen. Le test à clés exactes de la vue journalière porte sur une entreprise sans passage. Un champ ajouté uniquement après une sauvegarde ou une finalisation pourrait donc passer les deux tests tant que `met` reste identique. L’implémentation livrée ajoute seulement le booléen et n’a révélé aucune fuite. [LearnerPassagesTest.php:136](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L136) · [LearnerPassagesTest.php:178](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L178) · [EventTest.php:750](../../backend/tests/Feature/Events/EventTest.php#L750) · [EventParticipationService.php:319](../../backend/app/Services/Events/EventParticipationService.php#L319)

**Correction minimale.** Comparer chaque réponse JSON complète à sa référence avant sauvegarde, après sauvegarde et après finalisation, conformément au § 2.3 du plan. Contrôler les clés exactes dans le scénario évalué et garder les assertions sur les booléens pour les témoins de périmètre et le retrait de la dernière rencontre.

**À corriger.** Le test protège une exigence de confidentialité sur un enchaînement normal du jour J.

### 4. Suggestion — Le test de changement de compte ne distingue pas l’annulation du contrôle de session

**Limite de couverture confirmée par mutation en mémoire.** Le test garde les réponses de B en attente et contrôle l’absence des données d’A. Son ancien 200 arrive après l’annulation de la requête. Le test passe encore quand les contrôles du numéro après réception sont retirés, car l’annulation TanStack empêche déjà l’application de ce 200. Une sonde avec un ancien 401 livré après l’affichage de B passe sur le code livré. Avec la même mutation, elle échoue et le compte B est effacé. Le test commun T-62 couvre déjà ce mécanisme. [learnerPassages.test.tsx:279](../../frontend/src/learner/learnerPassages.test.tsx#L279) · [learnerPassages.test.tsx:318](../../frontend/src/learner/learnerPassages.test.tsx#L318) · [session.test.ts:41](../../frontend/src/lib/session.test.ts#L41)

**Correction minimale.** Si la suite T-40b doit couvrir le contrôle de session indépendamment de l’annulation, ajouter la variante 401 tardif et vérifier que B conserve ses données et sa route.

**Reportable.** Le comportement livré est correct dans la sonde et la protection est déjà couverte par la suite commune. Aucun impact sur les tâches suivantes n’est constaté.

### 5. Suggestion — L’ordre des identifiants coïncide avec celui des dates dans le test serveur

**Limite de couverture confirmée par lecture du jeu de données.** L’événement ancien est créé avant le récent. Le test du premier groupe peut passer avec un tri par identifiant décroissant seul. Le service livré utilise bien la date d’abord, puis l’identifiant. [LearnerPassagesTest.php:66](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L66) · [LearnerPassagesTest.php:145](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L145) · [LearnerPassageList.php:44](../../backend/app/Services/Passages/LearnerPassageList.php#L44)

**Correction minimale.** Créer le groupe ancien après le récent pour que le test distingue les deux tris. Conserver les assertions existantes sur le rang à la même seconde.

**Reportable.** Le tri livré est correct. Le défaut est un manque de sensibilité du test, sans impact constaté sur les tâches suivantes.

## Points vérifiés sans remarque

- **Autorisations et confidentialité.** La route authentifiée exige le rôle apprenant et le contrôleur retrouve sa fiche à partir du compte, sans lire l’identifiant de la requête. Le service ne sélectionne que les colonnes nécessaires et construit la liste blanche. Il n’utilise aucune évaluation ni heure de fin. La présence et le rang dépendent des seules rencontres non annulées. Aucun champ hors contrat n’a été observé dans le code livré. [routes/api.php:175](../../backend/routes/api.php#L175) · [MyLearnerPassageController.php:21](../../backend/app/Http/Controllers/MyLearnerPassageController.php#L21) · [LearnerPassageList.php:30](../../backend/app/Services/Passages/LearnerPassageList.php#L30)
- **Historique et rencontre du courant.** L’archivage, le retrait de l’événement courant, l’absence de courant et la désactivation d’une entreprise historique ne font pas disparaître l’historique de l’apprenant. Le calcul groupé de `met` est limité à l’apprenant, à l’événement courant et aux entreprises déjà autorisées. Les cas d’un autre apprenant, d’un ancien événement et d’un passage annulé sont exercés indépendamment. Le budget de requêtes est stable dans le test des deux routes. [LearnerPassagesTest.php:217](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L217) · [EventParticipationService.php:304](../../backend/app/Services/Events/EventParticipationService.php#L304)
- **Tri et fuseau.** Tri descendant des groupes puis des passages. Rang croissant par heure et identifiant pour chaque entreprise sur tous les événements. `started_at` est sérialisé avec décalage et affiché en `Africa/Casablanca`. La date civile reste celle du groupe. La recette Chromium reproduit le changement de jour avec un navigateur réglé sur New York. [LearnerPassageList.php:36](../../backend/app/Services/Passages/LearnerPassageList.php#L36) · [passagesApi.ts:31](../../frontend/src/learner/passagesApi.ts#L31)
- **Navigation et filtres.** Quatre liens visibles, un seul actif et dernière ligne accessible sans débordement horizontal à 375 et à 1 280 px. La recette couvre « Ma journée », la vue Entreprises et le filtre dans l’adresse, puis les lignes à 1 280 px. Les tests couvrent aussi le cumul, l’effacement et la valeur inconnue. Le logo indisponible donne les initiales. [AppLayout.tsx:52](../../frontend/src/layout/AppLayout.tsx#L52) · [LearnerCompaniesPage.tsx:49](../../frontend/src/pages/LearnerCompaniesPage.tsx#L49)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Learners tests/Feature/Events tests/Feature/Passages tests/Feature/Authorization` | 438 tests réussis, 1 849 assertions, 809,27 s, code 0. Une seule suite à la fois sur la base de test |
| PHPStan (`--memory-limit=1G`) | Aucune erreur, code 0 |
| Pint (`--test` sur les fichiers PHP de T-40b) | 6 fichiers conformes, code 0 |
| `npm run lint` | Réussi, code 0 |
| `npx tsc -b` | Réussi, code 0 |
| `npx vitest run` | 30 fichiers, 523 tests réussis, 87,27 s, code 0 |
| `npm run build` | Réussi, code 0. Avertissement de taille du bundle Vite |
| Sondes Vitest avec API fictive | Trois scénarios exécutés. La mutation des contrôles de session reste invisible au test actuel et est détectée par la sonde 401 |
| Chromium avec données fictives | 375 et 1 280 px, lecture seule, aucune exception de page sur le parcours nominal. Défilement conservé au retour. Absence de message confirmée dans les deux cas de relecture à 503 |
| `git diff --check develop` sur le backend et le frontend | Code 0 avec la gestion des fins de ligne CRLF. Avertissement de conversion sur `navigation.test.tsx` |

La recette navigateur utilise le frontend compilé et une API fictive. La suite `npm run e2e` n’a pas été lancée.

## Verdict

**À fusionner après corrections mineures.** Les contrôles d’accès et la projection livrée respectent le périmètre apprenant. Corriger l’affichage après un échec de relecture et le retour en haut de l’historique. Étendre le test d’invariance au JSON complet de « Ma journée » avant fusion.
