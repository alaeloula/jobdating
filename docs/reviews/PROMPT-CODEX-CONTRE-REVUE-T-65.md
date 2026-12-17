# Prompt de contre-revue Codex — code de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-65, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-65-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : c'est la **1re des 2 contre-revues au plus**. Pour chaque nouveau constat, indique s'il est **rare et sans impact** sur les tâches suivantes (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données** (à corriger). Les cas **E-01 à E-15** sont connus et acceptés (E-14 : focus après « Réessayer » ; E-15 : compteur « / 150 » en unités UTF-16). La **règle simple** après un refus du groupe suite / opportunité / texte reste une décision acceptée.

## 1. Ce qui est à revoir

- Branche `feature/T-65-opportunite-unique`, base `develop` (`3b8b2b2`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Première revue : `docs/reviews/REVIEW-T-65-opportunite.md` (« À reprendre » : 2 majeurs, 6 mineurs). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-65, « Revue du code (17/12) »).
- Fichiers corrigés :
  - constat 1 : `frontend/src/companies/useEvaluationAutosave.ts`, fonction `set` (`clearsSomething`) : l'effacement automatique de l'opportunité part toujours avec la suite si une opportunité était affichée ou enregistrée. **Même règle, dans la même boucle, pour l'interrupteur de l'entretien complémentaire et le recruteur** (changement de comportement de T-31 à vérifier : corps des requêtes, renvoi après 422, finalisation) ;
  - constat 2 : même fichier, fonction `align(values, confirmed)` utilisée dans `send` et `reconcile` : le marqueur `is_other` de la réponse appliquée complète le carnet des libellés ;
  - constat 3 : `frontend/src/pages/StatsPage.tsx`, `frontend/src/stats/StatsCharts.tsx` (textes) ;
  - constat 4 : `frontend/src/companies/EvaluationGrid.tsx`, `OpportunityRadios` (la flèche choisit et place le focus) ;
  - constat 5 : `backend/tests/Feature/Evaluations/SingleOpportunityMigrationTest.php`, `test_up_branche_le_controle_avant_la_suppression` (écart injecté par un écouteur `DB::listen` juste après la requête de recopie de `up()`) ;
  - constat 6 : `frontend/src/companies/evaluation.test.tsx`, fin du bloc « Opportunité à choix unique (T-65) » (7 nouveaux tests).
- Constats 7 et 8 reportés en **E-14** et **E-15** (`docs/ERREURS_A_CORRIGER.md`).

## 2. Points à vérifier

1. **Les 8 constats** : corrigé / partiel / non corrigé / reporté (7 et 8). Rejoue tes sondes de la première revue : « Retenu / Stage », « Non retenu » puis « Retenu » pendant une sauvegarde ; relecture qui rétablit un « Autre » désactivé absent des options ; catalogue indisponible et réponse d'une autre session ; flèches (focus, `aria-checked`, requête, retour de la dernière à la première) ; écart injecté pendant `up()` ; vrai lot Stage + étiquette refusée ; « Enregistrer les modifications » avec le texte déjà en file au refus.
2. **Effacement toujours envoyé** : peut-il produire un refus 422 inutile, un envoi en double, ou effacer une valeur qu'une autre session vient d'enregistrer d'une façon nouvelle (comparée au comportement d'avant) ? Le cas du recruteur reste-t-il conforme aux décisions 7, 8 et 13 de T-31 (dernier recruteur proposé à la réactivation) ?
3. **Marqueur `is_other` de la réponse** : la protection des saisies locales plus récentes est-elle intacte (frappe en cours, choix local différent, réponse ancienne) ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Stats tests/Feature/Exports tests/Feature/FollowUps tests/Feature/Referentials` (une seule suite à la fois), PHPStan (`--memory-limit=1G`), Pint sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-65-contre-revue.md`

Première ligne : `# Contre-revue du code T-65 — Opportunité à choix unique`.

En-tête (date, branche, base) ; tableau des 8 constats (corrigé / partiel / non corrigé / reporté, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
