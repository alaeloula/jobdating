# Prompt de revue Codex — code de T-48 (JD-49) : entreprise, page « Apprenants » en cartes par défaut

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-48. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-48-cartes.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles d'apprenants). Backend non modifié : aucun test backend requis.

## 1. Ce qui est à revoir

- Branche `feature/T-48-apprenants-cartes`, base `develop` (`34f7bb7`), **non commitée** : `git diff develop`. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-48).
- Fichiers : `frontend/src/pages/CompanyLearnersPage.tsx` (`readView`), tests `frontend/src/companies/sheet.test.tsx`, `frontend/src/companies/learners.test.tsx` ; hors tâche : `docs/BACKLOG.md` (numéros Jira de T-44 et T-49).

## 2. Points à vérifier

- Cartes par défaut sans choix mémorisé et si le stockage est indisponible ; « Tableau » mémorisé respecté ; valeur inconnue dans le stockage ; aucune autre conséquence (mobile, fiche, focus au retour, filtres, adresse).
- Les tests existants qui partent maintenant d'un « Tableau » mémorisé : couverture conservée pour les deux présentations, nettoyage du stockage entre les tests (aucune fuite d'un test à l'autre).
- Tests qui passeraient sans la protection qu'ils vérifient.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

`npm run lint`, `npx vitest run src/companies`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-48-cartes.md`

Première ligne : `# Revue du code T-48 — Page « Apprenants » en cartes par défaut`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
