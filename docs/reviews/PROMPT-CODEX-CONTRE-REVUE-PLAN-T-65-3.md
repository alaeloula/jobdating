# Prompt de 3e contre-revue Codex — plan de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **3e contre-revue du plan** de T-65, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-65-3.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-65.md` **v1.3** (corrections signalées « 2e contre-revue, constat n ») et `docs/tasks/CURRENT_TASK.md`.
- Tes rapports précédents : `docs/reviews/REVIEW-PLAN-T-65.md`, `CONTRE-REVUE-PLAN-T-65.md` et `CONTRE-REVUE-PLAN-T-65-2.md` (« Plan à revoir » : constat 1 de la revue partiel ; 1 majeur, 1 mineur).
- Code de référence : le même que pour la revue (§ 1 de `docs/reviews/PROMPT-CODEX-PLAN-T-65.md`), en particulier `frontend/src/companies/useEvaluationAutosave.ts`, `frontend/src/pages/CompanyInterviewPage.tsx`, `backend/app/Services/Evaluations/EvaluationService.php`, `backend/app/Http/Controllers/MyEvaluationController.php`, `backend/database/seeders/ReferentialsSeeder.php`, `backend/app/Services/FollowUps/FollowUpService.php`, `backend/app/Services/Exports/FollowUpExport.php`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Les 2 constats de la 2e contre-revue** et le **constat 1 de la revue** resté partiel : corrigé / partiel / non corrigé, avec la section du plan.
2. **Refus 422 d'un lot du groupe** (§ 3.1) : la règle « nouveau choix depuis l'envoi → groupe local gardé ; sinon retour à l'état du serveur, texte dépendant vidé et retiré de la file » est-elle cohérente avec les versions, la file, le lot en vol et la relecture ? Les scénarios 2 à 2 quater suffisent-ils ? Un cas reste-t-il où un texte « Autre » est perdu, ressuscité ou envoyé seul ?
3. **Migration** (§ 2.1) : recalcul de toutes les valeurs tant que l'ancienne table existe, contrôle de `NULL` et des valeurs mal classées, message de diagnostic, reprise par restauration.
4. Signale aussi **tout autre défaut évident** du plan.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`). Les cas E-01 à E-12 sont connus et acceptés.

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-65-3.md`

Première ligne : `# 3e contre-revue du plan T-65 — Opportunité à choix unique`.

En-tête ; tableau des constats suivis (corrigé / partiel / non corrigé, section du plan) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
