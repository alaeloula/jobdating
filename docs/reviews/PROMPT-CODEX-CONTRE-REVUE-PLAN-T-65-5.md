# Prompt de 5e contre-revue Codex — plan de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **5e contre-revue du plan** de T-65, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-65-5.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-65.md` **v1.5** (corrections signalées « 4e contre-revue, constat n ») et `docs/tasks/CURRENT_TASK.md`.
- Tes rapports précédents : `docs/reviews/REVIEW-PLAN-T-65.md`, `CONTRE-REVUE-PLAN-T-65.md`, `-2.md`, `-3.md` et `CONTRE-REVUE-PLAN-T-65-4.md` (« Plan à revoir » : 2 majeurs, 2 mineurs, 1 suggestion).
- **Constat 3 de la 4e contre-revue reporté** en `E-13` de `docs/ERREURS_A_CORRIGER.md` (accord de l'utilisateur) ; les cas E-01 à E-13 sont connus et acceptés.
- **Décision du responsable technique (16/12)** : après un refus 422 qui touche le groupe suite / opportunité / texte, **règle simple** (§ 3.1) — le groupe n'est plus envoyé, il est relu depuis le serveur et remis à l'état enregistré, avec un message ; les saisies faites dans ces trois champs pendant l'attente sont **abandonnées de façon annoncée**. Cette perte est **acceptée** : ne la signale pas comme un défaut. Vérifie en revanche qu'elle est toujours annoncée et qu'aucun autre cas ne fait partir un texte seul, sous un choix refusé ou périmé.
- Code de référence : le même que pour la revue (§ 1 de `docs/reviews/PROMPT-CODEX-PLAN-T-65.md`), en particulier `frontend/src/companies/useEvaluationAutosave.ts`, `frontend/src/pages/CompanyInterviewPage.tsx`, `backend/app/Services/Evaluations/EvaluationService.php`, `backend/app/Http/Controllers/MyEvaluationController.php`, `backend/database/seeders/ReferentialsSeeder.php`, `backend/app/Services/FollowUps/FollowUpService.php`, `backend/app/Services/Exports/FollowUpExport.php`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Constats 1, 2, 4 et 5 de la 4e contre-revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Déclenchement** de la règle simple sur une erreur désignant un champ du groupe ; refus hors groupe et `save_id_conflict` inchangés.
3. **Annonce** dès le 422, maintenue pendant la relecture et après son échec ; message au succès.
4. **Finalisation** : resynchronisation dans le critère de `flush()`, réveil à son issue, scénarios 2 quater à 2 sexies.
5. Signale aussi **tout autre défaut évident** du plan. Si tu ne trouves plus que des détails, dis-le : le responsable technique souhaite alors passer au code.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`). Les cas E-01 à E-12 sont connus et acceptés.

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-65-5.md`

Première ligne : `# 5e contre-revue du plan T-65 — Opportunité à choix unique`.

En-tête ; tableau des constats suivis (corrigé / partiel / non corrigé, section du plan) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
