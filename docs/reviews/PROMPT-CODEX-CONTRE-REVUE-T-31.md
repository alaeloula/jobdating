# Prompt de contre-revue Codex — code de T-31 (JD-28) : grille d'évaluation avec sauvegarde automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-31, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-31-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-31-evaluation`, base `develop` (`ba6f769`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Première revue : `docs/reviews/REVIEW-T-31-evaluation.md` (« À reprendre » : 5 majeurs, 3 mineurs, lacunes de tests). Corrections décrites dans `docs/PROGRESS.md` (entrée T-31, paragraphe « Revue du code T-31 »).
- Fichiers corrigés : `backend/app/Services/Evaluations/EvaluationService.php`, `RecruiterService.php`, `SaveConflictException.php` ; `tests/Feature/Evaluations/*` ; `frontend/src/companies/useEvaluationAutosave.ts`, `EvaluationGrid.tsx` ; `frontend/src/pages/CompanyInterviewPage.tsx` ; `frontend/src/companies/evaluation.test.tsx`.

## 2. Points à vérifier

1. **Chaque constat de la première revue** : corrigé / partiel / non corrigé, avec preuve (fichier, ligne, test). Tu peux rejouer tes sondes (hors dépôt).
2. **Nouveaux défauts introduits par les corrections** : nouveaux verrous (fiche entreprise, compte) et ordre avec T-11 (`CompanyService`), T-14 (participants), T-30 (`PassageService`) ; finalisation et refus ; `reconcile` (déclenchée à chaque relecture du passage : risque d'écraser une saisie ?) ; fenêtre modale (portail, fond inerte, rétablissement) ; boutons radio natifs (styles, état désactivé, accessibilité).
3. **Tests ajoutés** : passeraient-ils sans la protection qu'ils vérifient ? Le cas « même identifiant sur deux passages en même temps », non écrit faute d'attente observable : la justification de PROGRESS te paraît-elle suffisante ?
4. Signale aussi **tout autre défaut évident**, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend (Docker, MySQL de test) : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Referentials`, puis si possible la suite rapide `--exclude-group=lent` ; PHPStan (`--memory-limit=1G`). Frontend : `npm run lint`, `npx vitest run src/companies src/layout`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-31-contre-revue.md`

Première ligne : `# Contre-revue du code T-31 — Grille d'évaluation avec sauvegarde automatique`.

En-tête (date, branche, base) ; tableau de suivi des constats de la première revue ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
