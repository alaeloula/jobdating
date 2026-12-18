# Prompt de contre-revue Codex — plan de T-40b (JD-46) : espace apprenant, « Mes passages »

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-40b, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-40b.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-40b.md` **v1.1** (corrigé après ta revue `docs/reviews/REVIEW-PLAN-T-40b.md`, « Plan à revoir ») et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-40b-mes-passages` (base `develop`, `7c90c55`), documents non commités.
- Réponse de l'utilisateur à ta question (18/12) : sur ordinateur, « Mes passages » va dans la **barre du bas** existante de l'espace apprenant (pas de menu latéral) ; le point 7 de la tâche est précisé en ce sens.
- Correspondance des constats : 1 → §§ 2.1, 2.3 ; 2 → § 1 (point 7), § 3.1 ; 3 → §§ 3.2, 3.3 ; 4 → §§ 2.1, 2.3 ; 5 → §§ 2.1, 2.2, 3.1, 3.3 ; 6 → §§ 2.2, 2.3.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Les 6 constats** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Confidentialité** : la preuve « l'évaluation ne change rien » couvre-t-elle tous les champs et les deux réponses ? Reste-t-il une donnée déductible (ordre, rang, présence, moment d'apparition) ?
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**, y compris hors des constats.

Indique pour chaque nouveau constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-40b.md`

Première ligne : `# Contre-revue du plan T-40b — Espace apprenant, « Mes passages »`.

En-tête ; tableau des 6 constats (corrigé / partiel / non corrigé, section) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
