# Prompt de contre-revue Codex n° 2 (la dernière) — code de T-42 (JD-34) : alertes et rappels de suivi

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **deuxième et dernière contre-revue** de T-42. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-2-T-42-alertes.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-28 sont connus et acceptés. Les décisions acceptées du premier prompt (`docs/reviews/PROMPT-REVUE-T-42-alertes.md`) restent valables. **Deux choix ajoutés le 23/12, acceptés** : rattrapage du dernier créneau jusqu'à 30 minutes après l'heure de fin ; bouton « Vérifier et prévenir l'équipe » refusé avant le premier passage. L'événement a lieu en **janvier 2027**.

## 1. Ce qui est à revoir

Branche `feature/T-42-alertes`, base `develop` (`bbb5a51`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que le premier prompt). Ton dernier rapport : `docs/reviews/CONTRE-REVUE-T-42-alertes.md`. Détail des corrections : dernière entrée de `docs/PROGRESS.md`.

## 2. Vérifie chaque correction

| Constat | Correction | Où |
|---|---|---|
| 1 | Envoi écrit puis relu avant le premier `POST` ; en cas d'échec, rien n'est envoyé et la raison s'affiche | `alerts/api.ts` (`keepAttempt`, `forgetAttempt`), `NotifyDialog.tsx` (`onStart`, `NOT_KEPT`), `AlertsPage.tsx` (`start`, `settle`) |
| 2 | Fenêtre ouverte sans attendre la lecture de `/alerts` | `AlertsPage.tsx` (`dialog === 'notify'`) |
| 3 | Heure, réglages et créneau lus après les deux verrous, dans le même ordre (envois, puis événement) | `AlertChecker::dueEvent`, `runDue` |
| 4 | Nouvel envoi réservé au jour J et à la page de l'événement courant ; reprise toujours possible | `AlertsPage.tsx` (`canStart`), `NotifyDialog.tsx` (`canStart`, `ready`) |
| 5 | UUID et numéros contrôlés à la lecture ; entrée abîmée ignorée | `alerts/api.ts` (`readAttempt`) |

Cherche surtout les **régressions** : envoi en attente impossible à terminer, effacé alors que le message est peut-être parti, ou affiché à tort ; fenêtre ouverte sans aucune action possible ; bouton d'envoi absent alors que l'événement courant est affiché ; créneau normal non traité ; blocage entre la commande et une modification d'événement. Vérifie que les nouveaux tests échouent bien sans la correction.

Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Alerts tests/Feature/Notifications tests/Feature/FollowUps/FollowUpReminderTest.php` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 2 du code T-42 — alertes et rappels de suivi`. En-tête (date, branche, base) ; un tableau des constats 1 à 5 (**corrigé / partiel / non corrigé**, avec la preuve) ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
