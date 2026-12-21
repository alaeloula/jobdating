# Prompt de revue Codex — code de T-47 (JD-48) : apprenant, page « Entreprises » en cartes

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-47. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-47-cartes.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. Backend non modifié : aucun test backend requis.

## 1. Ce qui est à revoir

- Branche `feature/T-47-entreprises-cartes`, base `develop` (`9666337`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/CURRENT_TASK.md` (points tranchés le 02/12), `docs/PROGRESS.md` (entrée T-47) ; CDC APP-00, APP-01 ; DECISIONS du 01/12 (T-40, T-45) ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\apprenant-01-ma-journee.png` et `apprenant-02-entreprises.png`.
- Fichiers : `frontend/src/learner/LearnerCompanyCard.tsx` (carte et ligne), `frontend/src/pages/LearnerCompaniesPage.tsx` (bascule), `frontend/src/pages/LearnerDayPage.tsx` (grille), tests `frontend/src/learner/companyViews.test.tsx`, `frontend/src/events/events.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Cartes par défaut, Liste en option ; bascule sur ordinateur seulement (cartes toujours sur mobile) ; choix mémorisé sur l'appareil ; mêmes cartes dans « Ma journée » ; informations disponibles seulement (pas de description ni de site web). Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Cohérence avec T-40 / T-45** : ordre du serveur, filtres, adresse, compteurs et états d'erreur inchangés ; suggestion et raison toujours visibles (badge lisible sans la couleur seule) ; aucune donnée nouvelle.
- **Bascule** : état `aria-pressed`, mémorisation et stockage indisponible, valeur inconnue dans le stockage, deux listes dans le DOM (cartes masquées sur ordinateur en vue Liste) et lecteurs d'écran (une seule liste annoncée par affichage ?), aucune bascule sur mobile.
- **Carte et ligne** : valeurs longues (noms, secteurs, étages, tables, raisons) bornées sans débordement, à 375 px et sur ordinateur ; étage seul, table seule, aucun emplacement ; contraste des pastilles et du badge ; hiérarchie de titres.
- **Tests** : cas manquants ; tests qui passeraient sans la protection qu'ils vérifient.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Contrôles

`npm run lint`, `npx vitest run src/learner src/events`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 5. Format du rapport `docs/reviews/REVIEW-T-47-cartes.md`

Première ligne : `# Revue du code T-47 — Page « Entreprises » en cartes`.

En-tête (date, branche, base) ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
