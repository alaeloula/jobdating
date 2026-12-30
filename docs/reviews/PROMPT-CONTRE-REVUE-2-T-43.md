# Prompt de contre-revue Codex n° 2 — code de T-43 (JD-35) : régularisation d'un passage

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **deuxième et dernière contre-revue** de T-43. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-2-T-43-regularisation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur ni à aucun site en ligne. Écran : données fictives seulement. **Ne laisse aucun fichier dans `backend/`** : un `.env.testing` vide, créé par un montage Docker, fait échouer tous les tests suivants ; supprime-le s'il apparaît.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-35 sont connus et acceptés : ne les signale pas de nouveau. Après cette contre-revue, seuls les défauts fréquents, ou touchant réellement aux données ou aux droits, seront encore corrigés avant la PR. Les décisions acceptées du premier prompt (`docs/reviews/PROMPT-REVUE-T-43-regularisation.md`) restent valables. L'événement a lieu en **janvier 2027**.

**Accepté aussi** : `started_at` garde l'instant technique (minuit) dans les réponses, avec `start_time_known: false` (plan § 2, utile au tri) ; après une annulation incertaine, une sauvegarde **déjà partie** avant l'annulation peut encore être renvoyée : le serveur la refuse si le passage est annulé, et elle contient un choix voulu sinon.

## 1. Ce qui est à revoir

Branche `feature/T-43-regularisation`, base `c69203e`, **non commitée** : `git diff` et fichiers non suivis (mêmes exclusions que le premier prompt). Tes rapports : `docs/reviews/REVIEW-T-43-regularisation.md` et `docs/reviews/CONTRE-REVUE-T-43-regularisation.md`. Détail des corrections : dernière entrée T-43 de `docs/PROGRESS.md`.

**Hors sujet, déjà fusionné dans `develop` (PR 49)** : le cookie `JOBDATING-XSRF` (`VerifyCsrfCookie.php`, `bootstrap/app.php`, `config/sanctum.php`, `SessionTest.php`, `lib/api.ts`, `lib/session.test.ts`, `loadtest/charge.mjs`).

## 2. Vérifie chaque correction

| Constat (contre-revue 1) | Correction | Où |
|---|---|---|
| 1 | Une tentative par contenu ; gardée si la réponse est incomplète, si la session a expiré ou après « trop de demandes » ; effacée seulement par une réponse complète, un `422` ou `passage_learner_changed` | `corrections/api.ts` (`readPending`, `keepPending`, `isRefused`, `createPassage`), `PassageCreatePage.tsx` |
| 2 | Tentatives gardées par compte | `corrections/api.ts` (`pendingKey`) |
| 4 | Date de changement toujours plus récente que la précédente, sans nouvelle colonne | `PassageCorrectionService::changeLearner` |
| 6 | Démarrage : contrôle de l'inscription déplacé après l'attente du passage (première lecture simple de la transaction) ; détail lu dans une transaction | `PassageService::startLocked`, `MyPassageController::show`, `PassageCorrectionController::show` |
| 1 (stockage refusé), 3 | Reportés : E-33 | `docs/ERREURS_A_CORRIGER.md` |
| 5 | Reporté : E-34. Le choix envoyé est voulu, le serveur le refuse si le passage est annulé ou si l'apprenant a changé, et la file est partagée avec l'entreprise | idem |
| 7 | Reporté : E-35 | idem |

Cherche surtout les **régressions** : démarrage par l'entreprise le jour J (apprenant retiré, compte désactivé, passage d'un autre apprenant, double clic, reprise) depuis que l'inscription est contrôlée plus tard : **aucune écriture ne doit avoir lieu avant ce contrôle**, et aucune réponse ne doit révéler un apprenant hors périmètre ; vraie deuxième rencontre empêchée par une tentative gardée ; tentative qui ne disparaît jamais ; changement d'apprenant refusé à tort. Vérifie que les nouveaux tests échouent bien sans la correction.

Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Passages tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Stats` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 2 du code T-43 — régularisation d'un passage`. En-tête (date, branche, base) ; un tableau des constats 1, 2, 4 et 6 (**corrigé / partiel / non corrigé**, avec la preuve) ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
