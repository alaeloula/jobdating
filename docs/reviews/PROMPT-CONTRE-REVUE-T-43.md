# Prompt de contre-revue Codex n° 1 — code de T-43 (JD-35) : régularisation d'un passage

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **première contre-revue** de T-43 (deux au maximum). **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-T-43-regularisation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur ni à aucun site en ligne. Écran : données fictives seulement. **Ne laisse aucun fichier dans `backend/`** : un `.env.testing` vide, créé par un montage Docker, fait échouer tous les tests suivants ; supprime-le s'il apparaît.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-32 sont connus et acceptés. Les décisions acceptées du premier prompt (`docs/reviews/PROMPT-REVUE-T-43-regularisation.md`) restent valables. L'événement a lieu en **janvier 2027**.

**Accepté aussi** : `started_at` garde l'instant technique (minuit) dans les réponses, avec `start_time_known: false` (plan § 2, utile au tri) ; après une annulation incertaine, une sauvegarde **déjà partie** avant l'annulation peut encore être renvoyée : le serveur la refuse si le passage est annulé, et elle contient un choix voulu sinon.

## 1. Ce qui est à revoir

Branche `feature/T-43-regularisation`, base `c69203e`, **non commitée** : `git diff` et fichiers non suivis (mêmes exclusions que le premier prompt). Ton rapport : `docs/reviews/REVIEW-T-43-regularisation.md`. Détail des corrections : dernière entrée T-43 de `docs/PROGRESS.md`.

**Hors sujet, déjà fusionné dans `develop` (PR 49)** : le cookie `JOBDATING-XSRF` (`VerifyCsrfCookie.php`, `bootstrap/app.php`, `config/sanctum.php`, `SessionTest.php`, `lib/api.ts`, `lib/session.test.ts`, `loadtest/charge.mjs`).

## 2. Vérifie chaque correction

| Constat | Correction | Où |
|---|---|---|
| 1 | La question « Annuler ce passage ? » se ferme dès que l'apprenant change | `CompanyInterviewPage.tsx` (`setConfirming(false)`) |
| 2 | Tentative gardée dans l'onglet avant la demande : même saisie après rechargement, même identifiant ; effacée par un succès ou un refus définitif. Création renvoyée après un changement d'apprenant : `409` | `corrections/api.ts` (`readAttempt`, `keepAttempt`), `PassageCreatePage.tsx`, `PassageCorrectionService::createLocked` |
| 3 | Apprenant contrôlé avant de répondre à un renvoi ; évaluation lue dans la transaction | `EvaluationService::saveLocked`, `MyEvaluationController`, `PassageCorrectionController` |
| 4 | Réponse complétée sous le verrou, sans relecture ensuite ; un passage réaffecté n'est jamais associé par le filet des dix secondes | `PassageService::settled`, `startLocked`, `MyPassageController` |
| 5 | Date du dernier changement (`learner_changed_at`) capturée à l'ouverture de la fenêtre et renvoyée : écart, `409` | `PassageCorrectionService::changeLearner`, `ChangeLearnerDialog.tsx` |
| 6 | Grille bloquée tant que la relecture a échoué | `PassageCorrectionPage.tsx` (`blocked`) |
| 7 | Chaque bouton suit la permission de sa route ; inscrits lisibles avec « créer » **ou** « changer l'apprenant » ; test d'accès qui attend la redirection | `FollowUpsPage.tsx`, `PassageCorrectionPage.tsx`, `PassageCreatePage.tsx`, `routes/api.php`, `corrections.test.tsx` |
| 8 | Reporté : E-32 | `docs/ERREURS_A_CORRIGER.md` |

Un défaut créé par ces corrections a déjà été trouvé et corrigé (erreur 500 quand une grille entièrement vide est enregistrée) : cherche-en d'autres du même genre.

Cherche surtout les **régressions** : parcours de l'entreprise le jour J (démarrer, évaluer, terminer, modifier, annuler, reprise après coupure, double clic) ; réponse incomplète ou valeur par défaut absente depuis que le contrôleur ne relit plus le passage ; interblocage créé par les nouvelles lectures verrouillantes ; tentative gardée qui empêcherait une vraie deuxième rencontre, ou qui resservirait à un autre compte ; changement d'apprenant refusé à tort ; grille bloquée sans moyen de la débloquer. Vérifie que les nouveaux tests échouent bien sans la correction.

Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Passages tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Stats` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 1 du code T-43 — régularisation d'un passage`. En-tête (date, branche, base) ; un tableau des constats 1 à 7 (**corrigé / partiel / non corrigé**, avec la preuve) ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
