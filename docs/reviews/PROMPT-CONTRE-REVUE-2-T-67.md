# Prompt de contre-revue Codex n° 2 (la dernière) — code de T-67 (JD-54) : écran d'évaluation allégé

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **deuxième et dernière contre-revue** de T-67. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-2-T-67-evaluation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à **E-26** sont connus et acceptés (E-26 vient de ton constat 5). Les décisions acceptées du premier prompt (`docs/reviews/PROMPT-REVUE-T-67-evaluation.md`) restent valables. L'événement a lieu en **janvier 2027**.

## 1. Ce qui est à revoir

Branche `feature/T-67-evaluation`, base `develop` (`96544d4`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que le premier prompt). Ton dernier rapport : `docs/reviews/CONTRE-REVUE-T-67-evaluation.md`. Détail des corrections : dernière entrée de `docs/PROGRESS.md`. Aucun fichier serveur n'a changé depuis ce rapport.

## 2. Vérifie chaque correction

| Constat | Correction | Où |
|---|---|---|
| 1 | L'état incertain garde le message de l'échec et n'est levé que par une **lecture** réussie ; une sauvegarde acceptée relance la lecture, sans doublon | `CompanyInterviewPage.tsx` (`unverified`, `refetch`, `retryRead`, `reading`, `onSaveAccepted`, `hidden`) |
| 2 | Sous 500 px de haut pendant une frappe : navigation du bas masquée, onglets non fixes, décision en haut ; champ replacé quand la carte « Décision » change de taille | `AppLayout.tsx`, `CompanyInterviewPage.tsx`, `EvaluationGrid.tsx` (`ResizeObserver`, `placeUnder`) |
| 3 | Raison du refus affichée sans la liste ; « Voir » se replie sur l'interrupteur ; l'interrupteur lève le refus du recruteur | `EvaluationGrid.tsx` (`show`, `FieldError`), `useEvaluationAutosave.ts` (`set`) |
| 4 | État `stale` : message et « Recharger les choix », choix gardés | `CompanyInterviewPage.tsx` (`optionsState`), `EvaluationGrid.tsx` |

Cherche surtout les **régressions** : boucle ou rafale de lectures quand plusieurs sauvegardes sont acceptées pendant l'état incertain, saisie en attente perdue à la relecture, « Réessayer » sans effet, écran bloqué alors que le serveur répond de nouveau, navigation qui disparaît hors d'une frappe ou sur un ordinateur à fenêtre basse, défilement qui saute quand le message de la décision change, refus effacé à tort, message « plus à jour » qui reste après une relecture réussie. Vérifie que les nouveaux tests échouent bien sans la correction.

Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Backend inchangé : relance `tests/Feature/Evaluations` seulement si un constat le demande. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 2 du code T-67 — écran d'évaluation allégé`. En-tête (date, branche, base) ; un tableau des constats 1 à 4 (**corrigé / partiel / non corrigé**, avec la preuve) ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
