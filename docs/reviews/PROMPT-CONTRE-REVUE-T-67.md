# Prompt de contre-revue Codex n° 1 — code de T-67 (JD-54) : écran d'évaluation allégé

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue** de T-67 après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-T-67-evaluation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à **E-25** sont connus et acceptés (E-24 et E-25 viennent de tes constats 9 et 10). Les décisions acceptées du premier prompt (`docs/reviews/PROMPT-REVUE-T-67-evaluation.md`) restent valables. L'événement a lieu en **janvier 2027**.

## 1. Ce qui est à revoir

Branche `feature/T-67-evaluation`, base `develop` (`96544d4`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que le premier prompt). Ta revue : `docs/reviews/REVIEW-T-67-evaluation.md`. Détail des corrections : dernière entrée de `docs/PROGRESS.md`.

## 2. Vérifie chaque correction

| Constat | Correction | Où |
|---|---|---|
| 1 | Grille masquée (`hidden`), jamais démontée ; « Réessayer » réconcilie avec un instantané pris au clic ; une sauvegarde acceptée ramène l'écran | `CompanyInterviewPage.tsx` (`unverified`, `recover`, `retryRead`, `onVerified`) |
| 2 | `refusal` (identifiant par refus 422) ouvre les détails ; rappel et « Voir » dans le bloc de la décision ; indicateur « Choix refusé » | `useEvaluationAutosave.ts`, `EvaluationGrid.tsx` (`RefusalNotice`, `show`) |
| 3 | `''` redevient `NULL` au nouvel aller | migration `2026_12_22_200000_*`, `RecruiterDetailsMigrationTest.php` |
| 4 | Libellé de recruteur coupé à la ligne | `EvaluationGrid.tsx` (`RecruiterOption`) |
| 5 | Champ actif replacé quand la surface visible change ; barre d'actions non fixe sous 500 px de haut | `EvaluationGrid.tsx` (`placeUnder`, `keepFieldVisible`), `CompanyInterviewPage.tsx` |
| 6 | Chargement, échec et liste vide distingués ; « Recharger les choix » | `EvaluationGrid.tsx` (`OptionsState`), `CompanyInterviewPage.tsx` |
| 7 | Nom de remplacement dans l'export du suivi et le journal des ajouts | `FollowUpExport.php`, `RecruiterService.php` |
| 8 | Texte de confirmation, « événement » au lieu de « session » | `CompanyInterviewPage.tsx` |

Cherche surtout les **régressions** : sauvegarde qui continue pendant que la grille est masquée, passage réellement annulé pendant ce temps, fermeture ou session finie, confirmation de départ, refus corrigé puis refusé à nouveau, message qui reste après correction, focus déplacé pendant une frappe, défilement qui saute sans raison (tablette, rotation, zoom), décision toujours visible avec le rappel affiché et le clavier ouvert. Vérifie aussi que les nouveaux tests échouent bien sans la correction.

Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/FollowUps` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue du code T-67 — écran d'évaluation allégé`. En-tête (date, branche, base) ; un tableau des constats 1 à 8 (**corrigé / partiel / non corrigé**, avec la preuve) ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
