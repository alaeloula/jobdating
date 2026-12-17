# Prompt de 2e contre-revue Codex — plan de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du plan** de T-65, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-65-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-65.md` **v1.2** (corrections signalées « contre-revue, constat n ») et `docs/tasks/CURRENT_TASK.md`.
- Tes rapports précédents : `docs/reviews/REVIEW-PLAN-T-65.md` et `docs/reviews/CONTRE-REVUE-PLAN-T-65.md` (« Plan à revoir » : constats 1 à 3 de la revue partiels ; 3 majeurs, 1 mineur, 1 suggestion).
- Code de référence : le même que pour la revue (§ 1 de `docs/reviews/PROMPT-CODEX-PLAN-T-65.md`), en particulier `frontend/src/companies/useEvaluationAutosave.ts`, `frontend/src/pages/CompanyInterviewPage.tsx`, `backend/app/Services/Evaluations/EvaluationService.php`, `backend/app/Http/Controllers/MyEvaluationController.php`, `backend/database/seeders/ReferentialsSeeder.php`, `backend/app/Services/FollowUps/FollowUpService.php`, `backend/app/Services/Exports/FollowUpExport.php`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Les 5 constats de la contre-revue** et les **constats 1 à 3 de la revue** restés partiels : corrigé / partiel / non corrigé, avec la section du plan.
2. **Effacement explicite** (§ 3.1) : `opportunity_other: null` toujours inscrit dans la file, gardé jusqu'à une nouvelle frappe ; refus 422 avec une frappe en minuterie. Un cas reste-t-il où un texte « Autre » est perdu ou ressuscité ? Les scénarios 1, 1 bis, 1 ter, 2 à 4 suffisent-ils ?
3. **Renvoi ancien** (§§ 2.1 et 2.5) : la procédure « jamais un jour d'événement » ferme-t-elle bien le scénario du lot déjà enregistré dont la réponse s'est perdue, au regard de `PassageService::isOpen` ? L'exception (date avancée pour une démonstration) est-elle correctement bornée ?
4. **Migration** (§ 2.1) : étapes séparées et relançables pour colonne, index et clé ; contrôle du schéma et de la valeur exacte avant suppression ; ordre de la procédure.
5. **« Mes passages »** : contrat définitif du tableau à 0 ou 1 élément ; **statistiques** : catalogue et séries.
6. Signale aussi **tout autre défaut évident** du plan.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`). Les cas E-01 à E-12 sont connus et acceptés.

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-65-2.md`

Première ligne : `# 2e contre-revue du plan T-65 — Opportunité à choix unique`.

En-tête ; tableau des constats suivis (corrigé / partiel / non corrigé, section du plan) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
