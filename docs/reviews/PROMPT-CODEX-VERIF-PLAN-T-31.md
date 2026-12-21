# Prompt de vérification Codex — plan de T-31 (JD-28), version 1.2

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais une **vérification courte** du plan de T-31 (version 1.2), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/VERIF-PLAN-T-31.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-31.md` (**version 1.2**) ; branche `feature/T-31-evaluation` (base `develop`, `ba6f769`), documents non commités.
- Revues précédentes : `docs/reviews/REVIEW-PLAN-T-31.md` et `docs/reviews/CONTRE-REVUE-PLAN-T-31.md` (« Plan à revoir » : 2 constats majeurs partiellement corrigés, précisions d'implémentation).
- Décisions **1 à 14** validées ou confirmées : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : `frontend/src/App.tsx`, `frontend/src/AppRoutes.tsx`, la version installée de `react-router` (`frontend/package.json`, `node_modules/react-router`), un ou deux fichiers de tests frontend qui utilisent `MemoryRouter`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 2 constats de la contre-revue** : corrigé / partiel / non corrigé, avec la section du plan.
   - Constat 1 : identifiant de sauvegarde lié au passage et à l'empreinte canonique du contenu (§2.1, §2.2 étape 2) ; vérification avant toute création ; 422 `save_id_conflict` ; ordre des verrous modifié (sauvegardes avant évaluation).
   - Constat 2 : routeur de données (décision 14, §3.3, §3.5) — **faisabilité** avec la version installée : `useBlocker` dans une page rendue par des routes descendantes sous une route « tout chemin » ; gardes et redirections existantes ; tests qui gardent `MemoryRouter`.
2. **Précisions intégrées** (effacement explicite du recruteur, rubriques valides d'une requête refusée remises en file, `last_recruiter_id`, jour J après le dernier verrou, clés étrangères, RG-EVA-15) : cohérentes et sans contradiction avec le reste du plan.
3. **Nouveaux défauts introduits** par ces corrections.
4. Signale aussi **tout autre défaut évident**, même hors de cette liste.

Tu peux faire une **sonde isolée** hors du dépôt (comme dans la contre-revue) pour vérifier `useBlocker` sous `createMemoryRouter` avec des routes descendantes ; ne modifie aucun fichier du dépôt.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/VERIF-PLAN-T-31.md`

Première ligne : `# Vérification du plan T-31 — version 1.2`.

En-tête (date, version, branche, base) ; tableau de suivi des 2 constats ; nouveaux constats éventuels numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
