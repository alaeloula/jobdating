# Contre-revue du code T-40b — « Mes passages » de l'apprenant

**18 décembre 2026** · JD-46 · `feature/T-40b-mes-passages` · base `develop` (`7c90c55`) · modifications locales et nouveaux fichiers · première contre-revue sur deux au maximum.

La revue suit les neuf décisions de la tâche et les règles APP-02, RG-EVA-04, PC-12 et RG-ACC-01 à 04. La barre du bas sur téléphone et ordinateur, le périmètre de « Rencontrée » limité à l’événement courant et les cas E-01 à E-18 sont actés. [Tâche](../tasks/CURRENT_TASK.md) · [Plan v1.2](../tasks/PLAN-T-40b.md) · [CDC](../reference/CAHIER_DES_CHARGES_V2.md#L865) · [Première revue](REVIEW-T-40b-mes-passages.md)

## Vérification des cinq constats

| Nº | État | Preuve |
| --- | --- | --- |
| 1 · Échec de relecture avec cache | **Corrigé** | Après le 503 définitif, Chromium affiche une erreur avec « Réessayer » pour un cache vide et un bandeau « dernières informations connues » avec les anciennes lignes pour un cache rempli. Dans les deux cas, le nouvel essai aboutit. Le retour de l’ancienne condition fait échouer les deux tests ciblés. Le comportement pendant la relecture fait l’objet du nouveau constat 1. [Page](../../frontend/src/pages/LearnerPassagesPage.tsx#L19) · [Tests](../../frontend/src/learner/learnerPassages.test.tsx#L193) |
| 2 · Défilement au changement d’onglet | **Corrigé** | À 375 et 1 280 px, après un défilement de 660 px dans « Entreprises », l’historique revient à 0, y compris avec les lignes en cache. En mémoire, sans les deux remises à zéro, le test reste à 660 px et échoue. [Page](../../frontend/src/pages/LearnerPassagesPage.tsx#L22) · [Test](../../frontend/src/learner/learnerPassages.test.tsx#L223) |
| 3 · Confidentialité après sauvegarde et finalisation | **Partiel** | Les réponses JSON complètes des deux routes sont comparées à la même référence après chaque étape. Quatre mutations ciblées échouent au bon moment, après la première sauvegarde ou après la finalisation, avec un champ fictif ajouté dans chaque route à tour de rôle. Le contrôle des clés exactes reste incomplet en dehors des objets déjà énumérés, et la fixture ne comporte pas d’étiquette d’évaluation. Voir le nouveau constat 2. [Test](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L189) |
| 4 · 401 tardif de l’ancienne session | **Corrigé** | Le 401 fictif de A est livré après l’affichage des données de B. La route, le compte et ses données restent disponibles. La suppression en mémoire des deux vérifications de session après réception fait échouer le test, qui retrouve un compte courant nul. [Test](../../frontend/src/learner/learnerPassages.test.tsx#L378) · [Contrôles de session](../../frontend/src/lib/api.ts#L173) |
| 5 · Tri des groupes par date | **Corrigé** | L’événement ancien est créé après le récent. Le test attend toujours le récent en tête. La suppression du critère de date place l’ancien événement en tête et fait échouer le test. [Fixture](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L66) · [Assertions](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L175) |

## Nouveaux constats

### 1. Mineur — La relecture en cours peut présenter une liste vide périmée ou relancer une requête en cours

**Bug confirmé dans Chromium.** Charger un historique vide, ouvrir « Entreprises », puis revenir sur « Mes passages ». Retenir la nouvelle réponse, puis renvoyer un premier 503. « Vous n’avez encore rencontré aucune entreprise » reste affiché pendant le premier essai et après ce 503, jusqu’à l’issue des essais automatiques. Après l’échec définitif, cliquer sur « Réessayer » avec un cache rempli et retenir la réponse. Le bouton reste actif sans indication de chargement. Une seconde activation déclenche une deuxième requête. Après succès, l’alerte disparaît et le résultat attendu s’affiche. [Page](../../frontend/src/pages/LearnerPassagesPage.tsx#L35) · [Boutons et état vide](../../frontend/src/pages/LearnerPassagesPage.tsx#L43)

**Impact.** Un apprenant peut croire que son historique est encore vide alors que la lecture actuelle est en cours ou rencontre une erreur. Il peut aussi retarder la reprise en relançant la requête. **À corriger.** Le retour sur l’onglet avec un cache fait partie du parcours courant. Aucune écriture ni modification de droit.

**Correctif minimal.** Tenir compte de `isFetching` pour afficher l’état de relecture, attendre la fin d’une lecture réussie avant d’afficher le message de liste vide et empêcher un nouvel envoi tant que la requête est en cours. Conserver les lignes connues si elles existent. Tester ces transitions avec une réponse retenue.

### 2. Mineur — Les tests de confidentialité laissent des clés et les étiquettes hors de leurs assertions

**Lacune de couverture.** Le test de liste blanche lit `json('data')` pour l’historique. Dans le scénario avec évaluation, les clés exactes sont contrôlées sur les objets entreprise de « Ma journée ». Les comparaisons complètes détectent les changements entre étapes. Un champ supplémentaire identique à chaque étape peut passer aux niveaux dont les clés ne sont pas fixées. L’ajout en mémoire d’une clé à la racine de chaque route, à tour de rôle, laisse les six tests T-40b réussir. Le scénario de sauvegarde ne lie aucune étiquette à l’évaluation fictive. Un champ ajouté uniquement pour une évaluation étiquetée échappe au test d’invariance, comme le confirme une mutation ciblée de l’historique. [Clés de l’historique](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L165) · [Référence et sauvegarde](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L199) · [Relation des étiquettes](../../backend/app/Models/Evaluation.php#L126)

**Impact.** La protection contractuelle autour des deux routes est incomplètement exercée. Les projections livrées respectent le périmètre apprenant. **À corriger**, car cette couverture protège les données d’évaluation.

**Correctif minimal.** Comparer chaque réponse à une référence explicite avec les clés attendues à tous les niveaux, y compris l’enveloppe, et attacher une étiquette fictive lors de la première sauvegarde. Garder les trois lectures et les assertions sur l’annulation.

### 3. Suggestion — Le focus quitte le contenu après une reprise réussie

**Bug confirmé dans Chromium.** Renvoyer des 503 à l’historique, puis activer « Réessayer » au clavier et rendre un 200. Après disparition du bouton, `document.activeElement` vaut `BODY`. Le résultat est bien disponible, mais le parcours clavier perd son point de reprise. [Boutons conditionnels](../../frontend/src/pages/LearnerPassagesPage.tsx#L43)

**Correctif minimal.** Après un nouvel essai demandé au clavier ou avec focus sur le bouton, déplacer le focus vers le titre ou le résultat quand le bouton disparaît. **Rare et sans impact sur les tâches suivantes.** Le scénario cumule une panne et une reprise au clavier. Il ne touche ni les données ni les droits.

### 4. Suggestion — Deux alertes se cumulent si la déconnexion échoue pendant l’erreur de l’historique

**Bug confirmé dans Chromium.** Laisser la lecture de l’historique échouer, ouvrir le menu du compte, puis simuler un 503 sur la déconnexion. L’écran contient deux `role="alert"` simultanés. Deux annonces assertives restent présentes en même temps. Pour les seules transitions de l’historique, les états vide et rempli produisent chacun une seule alerte. [Alerte du compte](../../frontend/src/layout/AppLayout.tsx#L171) · [Alerte de l’historique](../../frontend/src/pages/LearnerPassagesPage.tsx#L43)

**Correctif minimal.** Prioriser l’annonce de la déconnexion et garder l’erreur de lecture visible avec son bouton dans une région non assertive pendant ce cumul. **Rare et sans impact sur les tâches suivantes.** La double panne dégrade l’annonce des messages. Les contrôles de déconnexion restent appliqués.

### 5. Suggestion — Les jeux de données ne distinguent pas l’heure de début de l’identifiant à l’intérieur d’un événement

**Lacune de couverture.** Dans les fixtures qui vérifient l’ordre des lignes et le rang, les passages non annulés d’un même événement sont créés par heure de début croissante ou à la même seconde. Les six tests T-40b réussissent encore quand on retire le critère d’heure de début du tri d’affichage ou du rang, chacun testé séparément. Le service livré applique les deux critères dans l’ordre attendu. [Fixture](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L153) · [Tri et rang](../../backend/app/Services/Passages/LearnerPassageList.php#L36)

**Correctif minimal.** Créer deux passages avec la même entreprise dans l’ordre inverse de leurs heures de début et contrôler leur ordre et leur rang. Garder les deux passages à la même seconde. **Rare et sans impact sur les tâches suivantes.** Le défaut concerne la couverture, avec un risque de régression si un futur tri ignore l’heure de début.

## Périmètre et règles métier

- L’historique lit la fiche du compte connecté et ignore un identifiant fourni par le client. Le test couvre deux comptes apprenants, les quatre autres rôles, l’absence de session et l’absence de fiche. La réponse utilise une liste de champs explicite, indépendante de l’évaluation et de l’heure de fin. [Route](../../backend/routes/api.php#L175) · [Contrôleur](../../backend/app/Http/Controllers/MyLearnerPassageController.php#L21) · [Test des droits](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L275)
- Les passages légitimes répétés restent des lignes distinctes. Les annulés sortent de la liste et du rang. L’historique couvre aussi les événements archivés et les entreprises désactivées. La pastille est calculée en une lecture groupée pour l’apprenant, l’événement courant et les seules entreprises déjà visibles. Les trois causes d’exclusion sont exercées séparément. Le diff de production concerne la lecture des passages, la vue apprenant et sa navigation. [Service historique](../../backend/app/Services/Passages/LearnerPassageList.php#L30) · [Calcul de `met`](../../backend/app/Services/Events/EventParticipationService.php#L305) · [Test d’exclusion](../../backend/tests/Feature/Learners/LearnerPassagesTest.php#L237)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Learners tests/Feature/Events` | 205 tests réussis, 1 303 assertions, 491,62 s, code 0. |
| Pint `--test tests/Feature/Learners/LearnerPassagesTest.php` dans le service PHP | 1 fichier conforme, code 0. |
| `npm run lint` et `npx tsc -b` | Code 0 pour chaque commande. |
| `npx vitest run` | 30 fichiers, 527 tests réussis, 72,03 s, code 0. |
| `npm run build` | Code 0. Vite signale des bundles minifiés de plus de 500 kB. |
| Chromium avec API fictive | Cinq scénarios réussis à 375 et 1 280 px. Premier chargement en échec puis reprise, retours sur historique avec cache vide ou rempli, quatre 503 par scénario, succès avec liste vide ou remplie, défilement de 660 à 0 px. Deux sondes complémentaires reproduisent le message vide après le premier 503 et le cumul d’alertes après une déconnexion fictive en échec. |
| Mutations frontend en mémoire | Trois variantes détectées. Les anciens états d’erreur font échouer les deux tests de cache, la suppression de la remise en haut fait échouer le test de défilement et la suppression des contrôles après réception fait échouer le test du 401 tardif. |
| Mutations backend en mémoire | 10 variantes exécutées. Les quatre champs conditionnels à la sauvegarde ou à la finalisation et la suppression du tri par date d’événement sont détectés. Les deux clés racine, le champ réservé aux évaluations étiquetées et les deux suppressions du critère d’heure de début passent. |
| `git diff --check 7c90c55` | Code 0. Git signale des conversions LF vers CRLF dans des fichiers du diff. |

Les tests backend ont utilisé `jobdating_test` en séquence, avec le nom de base et le mode test imposés au conteneur. La recette Chromium a intercepté toutes les requêtes. La suite `npm run e2e` n’a pas été lancée.

## Verdict

**À fusionner après corrections mineures.** Corriger l’état de relecture et compléter les assertions de confidentialité avant fusion. Les deux problèmes d’accessibilité lors des pannes et la couverture du tri par heure de début sont reportables dans `docs/ERREURS_A_CORRIGER.md`.
