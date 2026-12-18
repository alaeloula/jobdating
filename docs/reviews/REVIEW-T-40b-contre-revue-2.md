# 2e contre-revue du code T-40b — « Mes passages » de l'apprenant

**18 décembre 2026** · JD-46 · `feature/T-40b-mes-passages` · base `develop` (`7c90c55`) · modifications locales, nouveaux fichiers compris · deuxième et dernière contre-revue.

La revue s’appuie sur la tâche, le plan v1.2 et les règles APP-02, RG-EVA-04, PC-12 et RG-ACC-01 à 04. Les cas E-01 à E-20 sont actés, dont le focus après « Réessayer » et le cumul avec l’alerte de déconnexion. [Tâche](../tasks/CURRENT_TASK.md) · [Plan](../tasks/PLAN-T-40b.md) · [CDC](../reference/CAHIER_DES_CHARGES_V2.md#L865) · [Première contre-revue](REVIEW-T-40b-contre-revue.md) · [Cas acceptés](../ERREURS_A_CORRIGER.md#L29)

## Vérification des corrections

| Constat de la 1re contre-revue | État | Preuve |
| --- | --- | --- |
| 1 · État pendant la relecture et double activation de « Réessayer » | **Partiel** | En ligne, avec un cache vide, Chromium affiche le chargement pendant la relecture retenue et l’essai automatique suivant le premier 503. En cas d’échec définitif, un nouvel essai retenu désactive le bouton et une seconde activation ne déclenche aucune autre requête, que le cache soit vide ou rempli. Les trois mutations de ces protections sont détectées par les tests. Le message vide revient toutefois quand la lecture est mise en pause hors ligne. Voir le nouveau constat 1. [Page](../../frontend/src/pages/LearnerPassagesPage.tsx#L19) · [Tests](../../frontend/src/learner/learnerPassages.test.tsx#L224) |
| 2 · Clés exactes et évaluation avec étiquette | **Corrigé** | Les deux réponses complètes sont comparées aux trois moments. Les clés exactes incluent l’enveloppe, les objets imbriqués et les raisons de suggestion. L’évaluation fictive reçoit une étiquette avant la deuxième lecture. Le test d’invariance échoue avec une clé supplémentaire à la racine de chaque route et avec un champ présent uniquement lorsque l’évaluation est étiquetée, testé séparément sur les deux routes. Le programme est vide dans ce scénario et ses clés sont vérifiées sur un programme rempli par le test dédié. [Listes de clés](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L158) · [Scénario évalué](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L228) · [Programme](../../backend/tests/Feature/Events/ProgramTest.php#L436) |
| 5 · Heure de début dans le tri et le rang | **Corrigé** | La société Beta a deux rencontres. Celle commencée à 8 h 30 est créée après celle de 11 h. Le test attend la rencontre de 11 h en tête du groupe avec le rang 2, et la rencontre de 8 h 30 après les autres avec le rang 1. Retirer l’heure de début du tri d’affichage fait échouer l’assertion d’ordre. La retirer du calcul de rang fait échouer l’assertion de rang. La fixture conserve deux passages à la même seconde. [Fixture et assertions](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L189) · [Service](../../backend/app/Services/Passages/LearnerPassageList.php#L36) |

## Nouveaux constats

### 1. Mineur — Une lecture en pause hors ligne peut afficher un historique vide périmé

**Bug confirmé dans Chromium à 375 px.** Enregistrer un historique vide dans le cache, ouvrir « Entreprises », couper la connexion, puis revenir sur « Mes passages ». La relecture est en pause et « Vous n’avez encore rencontré aucune entreprise » s’affiche sans indication. Le même résultat survient si la connexion est coupée entre le premier 503 et l’essai automatique. Au retour du réseau, le chargement reprend, puis l’historique peut afficher des rencontres. Dans une troisième sonde, après un échec définitif, « Réessayer » demandé hors ligne reste actif et ne signale pas que l’essai est en attente. [État de lecture](../../frontend/src/pages/LearnerPassagesPage.tsx#L19) · [Bouton](../../frontend/src/pages/LearnerPassagesPage.tsx#L47) · [État vide](../../frontend/src/pages/LearnerPassagesPage.tsx#L65)

**Impact.** `isFetching` est faux pendant la pause, alors que le succès précédent reste en cache. L’écran présente une ancienne absence de rencontre comme le résultat courant tant que la connexion ne revient pas. **À corriger avant fusion.** Un simple retour sur l’onglet pendant une coupure suffit à afficher une information périmée sur les rencontres.

**Correctif minimal.** N’afficher le message de liste vide qu’après un succès avec `fetchStatus === 'idle'`. Afficher l’attente du réseau pendant une pause et signaler qu’un nouvel essai est déjà en attente. Le code du filtre « Entreprises » distingue déjà une lecture terminée d’une lecture en pause. Tester le retour avec un cache vide après une coupure, puis la reprise. [Contrôle de lecture sur « Entreprises »](../../frontend/src/pages/LearnerCompaniesPage.tsx#L69)

### 2. Suggestion — Le test de changement de compte ne vérifie pas l’annulation réseau de l’historique

**Lacune de couverture confirmée.** Retirer en mémoire le passage du signal à `apiRequest` dans `useLearnerPassages` laisse réussir les 22 tests de `learnerPassages.test.tsx`, y compris ceux du changement de compte. Le faux réseau remet la réponse tardive et le test vérifie l’état du compte et des données, sans vérifier le signal. Dans Chromium, sur le code livré, quitter « Mes passages » pendant une réponse retenue annule bien le signal transmis à `fetch`. [Requête d’historique](../../frontend/src/learner/passagesApi.ts#L25) · [Faux réseau](../../frontend/src/learner/learnerPassages.test.tsx#L65) · [Changement de compte](../../frontend/src/learner/learnerPassages.test.tsx#L386)

**Impact et correctif minimal.** Un retrait futur du signal peut laisser une lecture en cours continuer après avoir quitté l’onglet. Capturer `init.signal` dans le faux réseau et vérifier son annulation au démontage, avant de livrer la réponse tardive. **Rare et sans impact sur les tâches suivantes.** La situation demande une lecture en vol au moment du départ. Les protections de session et de périmètre restent vérifiées.

## États de l’écran et périmètre

- Premier chargement, relectures en ligne et essais automatiques avec cache vide affichent le chargement jusqu’au résultat ou à l’échec définitif. Une liste vide s’affiche après une lecture terminée. Avec des lignes connues, une relecture réussie conserve les lignes jusqu’à leur remplacement. En cas d’échec définitif, l’écran affiche une alerte unique avec « Réessayer » pour un cache vide, et un bandeau avec les dernières lignes connues pour un cache rempli. Un seul `role="alert"` a été observé dans les scénarios d’erreur de l’historique. La pause hors ligne fait l’objet du constat 1. [Rendu](../../frontend/src/pages/LearnerPassagesPage.tsx#L40)
- Le contrôle Laravel limite l’historique au compte apprenant et la projection respecte la confidentialité des évaluations. Le calcul de `met` reste limité à l’apprenant, à l’événement courant, aux entreprises visibles et aux passages non annulés. Les tests couvrent aussi les rencontres légitimes répétées, les événements archivés et les refus de rôle. [Route](../../backend/routes/api.php#L175) · [Contrôleur](../../backend/app/Http/Controllers/MyLearnerPassageController.php#L21) · [Historique](../../backend/app/Services/Passages/LearnerPassageList.php#L26) · [Pastille](../../backend/app/Services/Events/EventParticipationService.php#L305)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Learners tests/Feature/Events` | 205 tests réussis, 1 350 assertions, 370,35 s, code 0. |
| Pint `--test tests/Feature/Learners/LearnerPassagesTest.php` dans le service PHP | 1 fichier conforme, code 0. |
| `npm run lint` et `npx tsc -b` | Code 0 pour chaque commande. |
| `npx vitest run` | 30 fichiers, 530 tests réussis, 60,24 s, code 0. |
| `npm run build` | Code 0. Vite signale des bundles minifiés de plus de 500 kB. |
| Sondes Chromium, API fictive | 10 scénarios à 375 et 1 280 px, dont six séquences de lecture en ligne, trois pauses hors ligne et une vérification d’annulation de la requête à la sortie de l’onglet. Les trois pauses reproduisent le constat 1. |
| Mutations frontend en mémoire | 4 variantes. Trois détectées pour le chargement, le masquage du message vide pendant la lecture et la désactivation de « Réessayer ». La suppression du signal est indétectée par les 22 tests T-40b. |
| Mutations backend en mémoire | 6 variantes détectées. Les deux clés racine et les deux champs conditionnés par une étiquette font échouer le test d’invariance. Les deux suppressions du critère d’heure de début font échouer le test d’ordre et de rang. |
| `git diff --check 7c90c55` | Code 0. Git signale des conversions LF vers CRLF dans des fichiers du diff. |

Les suites backend ont été lancées en séquence avec `jobdating_test` et le mode test imposés au conteneur. Toutes les requêtes de la recette Chromium ont été interceptées. La suite `npm run e2e` n’a pas été lancée.

## Verdict

**À fusionner après corrections mineures.** Corriger le traitement de la pause hors ligne avant fusion. La couverture du signal d’annulation est reportable dans `docs/ERREURS_A_CORRIGER.md`.
