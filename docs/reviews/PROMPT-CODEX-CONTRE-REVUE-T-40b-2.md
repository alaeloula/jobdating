# Prompt de 2e contre-revue Codex — code de T-40b (JD-46) : « Mes passages » de l'apprenant

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du code** de T-40b, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-40b-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : c'est la **2e et dernière contre-revue**. Pour chaque nouveau constat, indique s'il est **rare et sans impact** sur les tâches suivantes (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger avant fusion). Les cas **E-01 à E-20** sont connus et acceptés (dont **E-19** : focus après « Réessayer » ; **E-20** : deux alertes si la déconnexion échoue pendant l'erreur de l'historique). **Décisions acceptées** : onglet dans la barre du bas (téléphone et ordinateur) ; « Rencontrée » ne porte que sur l'événement courant.

## 1. Ce qui est à revoir

- Branche `feature/T-40b-mes-passages`, base `develop` (`7c90c55`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-t40b/`, `frontend/recette-t62/`, `frontend/recette-t65/`.
- 1re contre-revue : `docs/reviews/REVIEW-T-40b-contre-revue.md` (« À fusionner après corrections mineures »). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-40b, « 1re contre-revue du code (18/12) »).
- Fichiers corrigés :
  - constat 1 : `frontend/src/pages/LearnerPassagesPage.tsx` (`fetching`, `loading`, état vide après une lecture terminée, « Nouvel essai… » désactivé) ; tests `frontend/src/learner/learnerPassages.test.tsx` (« contre-revue 1, constat 1 », essais automatiques activés dans le test) ;
  - constats 2 et 5 : `backend/tests/Feature/Learners/LearnerPassagesTest.php` (`assertWhitelists` sur les deux réponses aux trois moments, étiquette fictive ; passage `$early`).
  - `docs/ERREURS_A_CORRIGER.md` : E-19 et E-20.

## 2. Points à vérifier

1. **Les constats 1, 2 et 5** de la 1re contre-revue : corrigé / partiel / non corrigé. Rejoue tes sondes (liste vide en mémoire puis relecture retenue et premier 503 ; « Réessayer » activé deux fois avec une réponse retenue ; clés racine ajoutées à chaque route ; champ présent seulement pour une évaluation étiquetée ; tri et rang sans l'heure de début).
2. **États de la page** : premier chargement, relecture réussie avec ou sans lignes, essais automatiques, échec définitif, nouvel essai ; jamais « aucune entreprise » pendant une lecture ou une erreur ; un seul `role="alert"` (hors E-20).
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Learners tests/Feature/Events` (une seule suite à la fois), Pint sur `tests/Feature/Learners/LearnerPassagesTest.php`. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-40b-contre-revue-2.md`

Première ligne : `# 2e contre-revue du code T-40b — « Mes passages » de l'apprenant`.

En-tête (date, branche, base) ; tableau des constats 1, 2 et 5 (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
