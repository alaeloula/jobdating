# Prompt de contre-revue Codex — code de T-40b (JD-46) : « Mes passages » de l'apprenant

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-40b, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-40b-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : c'est la **1re des 2 contre-revues au plus**. Pour chaque nouveau constat, indique s'il est **rare et sans impact** sur les tâches suivantes (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). Les cas **E-01 à E-18** sont connus et acceptés. **Décisions acceptées** : onglet dans la barre du bas (téléphone et ordinateur) ; « Rencontrée » ne porte que sur l'événement courant.

## 1. Ce qui est à revoir

- Branche `feature/T-40b-mes-passages`, base `develop` (`7c90c55`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-t40b/`, `frontend/recette-t62/`, `frontend/recette-t65/`.
- Première revue : `docs/reviews/REVIEW-T-40b-mes-passages.md` (« À fusionner après corrections mineures » : 3 mineurs, 2 suggestions). Les **5** constats ont été corrigés ; détail dans `docs/PROGRESS.md` (fin de l'entrée T-40b, « Revue du code (18/12) »).
- Fichiers corrigés :
  - constats 1 et 2 : `frontend/src/pages/LearnerPassagesPage.tsx` (états `failed` / `empty`, bandeau « dernières informations connues », bloc d'erreur entier en `role="alert"`, retour en haut à l'ouverture) ;
  - constat 4 : `frontend/src/learner/learnerPassages.test.tsx` (tests « constat 1 » avec cache vide et rempli, « constat 2 », « constat 4 » : 401 tardif) ;
  - constats 3 et 5 : `backend/tests/Feature/Learners/LearnerPassagesTest.php` (réponses complètes de `/me/learner-passages` et `/me/learner-event` aux trois moments, clés exactes ; ordre de création des événements inversé).

## 2. Points à vérifier

1. **Les 5 constats** : corrigé / partiel / non corrigé. Rejoue tes sondes (retour sur l'historique avec un 503, cache vide et cache rempli ; changement d'onglet après défilement ; 401 tardif de l'ancienne session après l'affichage de B).
2. **États de la page** : premier chargement en échec, relecture en échec puis « Réessayer » réussi, relecture en cours, liste vide réussie ; jamais de message « aucune entreprise » pendant une erreur ; un seul `role="alert"` à la fois.
3. **Confidentialité** : les comparaisons complètes échoueraient-elles réellement si un champ dépendant de l'évaluation apparaissait dans l'une des deux routes ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Learners tests/Feature/Events` (une seule suite à la fois ; seul le test serveur a changé), Pint sur `tests/Feature/Learners/LearnerPassagesTest.php`. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-40b-contre-revue.md`

Première ligne : `# Contre-revue du code T-40b — « Mes passages » de l'apprenant`.

En-tête (date, branche, base) ; tableau des 5 constats (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
