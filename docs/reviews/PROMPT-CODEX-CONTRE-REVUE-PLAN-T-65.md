# Prompt de contre-revue Codex — plan de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-65, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-65.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-65.md` **v1.1** (réponses du responsable technique aux 3 questions en tête du plan ; constats traités signalés « revue, constat n ») et `docs/tasks/CURRENT_TASK.md`.
- Ta revue précédente : `docs/reviews/REVIEW-PLAN-T-65.md` (« Plan à revoir » : 3 majeurs, 4 mineurs, 1 suggestion).
- Code de référence : le même que pour la revue (§ 1 de `docs/reviews/PROMPT-CODEX-PLAN-T-65.md`), en particulier `frontend/src/companies/useEvaluationAutosave.ts`, `frontend/src/pages/CompanyInterviewPage.tsx`, `backend/app/Services/Evaluations/EvaluationService.php`, `backend/app/Http/Controllers/MyEvaluationController.php`, `backend/database/seeders/ReferentialsSeeder.php`, `backend/app/Services/FollowUps/FollowUpService.php`, `backend/app/Services/Exports/FollowUpExport.php`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Les 8 constats de la revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Sauvegarde automatique** (§ 3.1) : le groupe à trois champs traité comme un tout à la réponse **et** au refus 422 est-il cohérent avec les règles actuelles (versions, file, lot en vol, relecture) ? Les quatre scénarios suffisent-ils ? Un cas reste-t-il où un texte « Autre » est perdu ou ressuscité ?
3. **Bascule** (§ 2.5) : la lecture compatible (anciens champs à 0 ou 1 élément) et le refus `client_outdated` de l'ancien format protègent-ils une page restée ouverte ? La conséquence acceptée (autres rubriques enregistrées, opportunité non modifiée) est-elle sûre ?
4. **Migration** (§ 2.1) : relance après arrêt, contrôle avant suppression, procédure de bascule et pertes du `down()`.
5. **Contrat d'écriture** (§ 2.3) : champ omis / `null`, texte non vide refusé, empreinte de la charge normalisée.
6. Signale aussi **tout autre défaut évident** du plan.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`). Les cas E-01 à E-12 sont connus et acceptés.

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-65.md`

Première ligne : `# Contre-revue du plan T-65 — Opportunité à choix unique`.

En-tête ; tableau des constats suivis (corrigé / partiel / non corrigé, section du plan) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
