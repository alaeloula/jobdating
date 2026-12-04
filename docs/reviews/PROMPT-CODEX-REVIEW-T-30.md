# Prompt de revue Codex — code de T-30 (JD-27) : démarrer et terminer un entretien

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-30. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-30-entretien.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles) et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-30-entretien`, base `develop` (`d48dff7`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-30.md` (**v1.3**, décisions 1 à 10 confirmées), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-30), revues du plan `docs/reviews/REVIEW-PLAN-T-30.md`, `CONTRE-REVUE-PLAN-T-30.md`, `VERIF-PLAN-T-30.md`.
- Backend : migration `2026_12_03_100000_create_passages_tables.php`, modèles `Passage`, `PassageAttempt`, `Learner::passages`, `app/Services/Passages/*` (`PassageService`, `PassageEventUsage`, `CompanyMeetings`, `PassageRuleException`), `MyPassageController`, `PassageResource`, `CompanyLearnerController`, `CompanyLearnerDirectory`, `CompanyLearnerResource`, `AuditAction`, `AppServiceProvider`, `routes/api.php`, commentaires `EventResource` / `EventParticipantController` / `EventUsage`, suppression de `NoEventUsage` ; tests `tests/Feature/Passages/*`.
- Frontend : `src/companies/passagesApi.ts`, `InterviewAction.tsx`, `CompanyLearnerSheet.tsx` (`CvCard` exporté, ancien `InterviewAction` retiré), `CompanyLearnerDialog.tsx`, `ui.tsx` (`MeetingBadge`, icônes), `learnersApi.ts`, `src/pages/CompanyInterviewPage.tsx`, `CompanyLearnerPage.tsx`, `CompanyLearnersPage.tsx`, `AppRoutes.tsx` ; tests `src/companies/interview.test.tsx`, `learners.test.tsx`, `sheet.test.tsx`.

## 2. Points à vérifier

1. **Conformité au plan v1.3** : ordre des contrôles (404 → 422 / 409), ordre des verrous, lectures verrouillantes, contrôle temporel final après toutes les attentes, tentatives (reprise, filet des 10 s, `new_meeting`, association de chaque tentative, violation d'unicité), matrice des droits, décision 9 (comptage de protection contre rencontres affichées).
2. **Concurrence** : chemins d'interblocage avec T-14 (`EventService`, `EventParticipationService`), transaction imbriquée, reprise sans trace ni ligne orpheline ; pertinence des 10 tests à deux connexions.
3. **Droits et fuites** : aucun passage d'une autre entreprise dans la liste, la fiche ou le passage ; listes blanches des ressources ; champs injectés ignorés.
4. **Frontend : enchaînements d'erreur** — démarrage (réseau, 5xx, `event_busy`, 404, 409 `passage_closed` / `passage_cancelled`, 422), double clic, réponse tardive après navigation, Réessayer avec le même identifiant, Terminer / Annuler incertains, retour arrière et rechargement sans création, retour à la liste avec filtres, invalidations, mobile (barre fixe, 375 px).
5. **Tests qui passeraient sans la protection qu'ils vérifient.**
6. Signale aussi **tout autre défaut évident**, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend (Docker, MySQL de test) : `docker compose run --rm -T php php artisan test tests/Feature/Passages`, puis si possible `docker compose run --rm -T php php artisan test --exclude-group=lent` ; PHPStan. Frontend : `npm run lint`, `npx vitest run src/companies`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-30-entretien.md`

Première ligne : `# Revue du code T-30 — Démarrer et terminer un entretien`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
