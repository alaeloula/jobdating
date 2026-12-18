# Prompt de revue Codex — code de T-40b (JD-46) : « Mes passages » de l'apprenant et « Rencontrée »

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-40b. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-40b-mes-passages.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : après cette revue, **au plus 2 contre-revues**. Indique pour chaque constat s'il est **rare et sans impact** sur les tâches suivantes (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). Les cas **E-01 à E-18** sont connus et acceptés. **Décisions acceptées** : onglet dans la barre du bas (téléphone et ordinateur) ; « Rencontrée » ne porte que sur l'événement courant.

## 1. Ce qui est à revoir

- Branche `feature/T-40b-mes-passages`, base `develop` (`7c90c55`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-t40b/`, `frontend/recette-t62/`, `frontend/recette-t65/`.
- Référence : `docs/tasks/PLAN-T-40b.md` (**v1.2**), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-40b), revues du plan `docs/reviews/REVIEW-PLAN-T-40b.md` et `CONTRE-REVUE-PLAN-T-40b.md`.
- Serveur : `app/Services/Passages/LearnerPassageList.php` et `app/Http/Controllers/MyLearnerPassageController.php` (nouveaux), `routes/api.php`, `app/Services/Events/EventParticipationService.php` (clé `met`) ; tests `tests/Feature/Learners/LearnerPassagesTest.php` (nouveau), `tests/Feature/Events/EventTest.php`.
- Écran : `frontend/src/learner/passagesApi.ts` et `pages/LearnerPassagesPage.tsx` (nouveaux), `AppRoutes.tsx`, `layout/AppLayout.tsx`, `layout/icons.tsx`, `events/api.ts`, `learner/LearnerCompanyCard.tsx` (`MetBadge`), `learner/companyFilters.ts`, `pages/LearnerCompaniesPage.tsx` ; tests `learner/learnerPassages.test.tsx` (nouveau), `layout/navigation.test.tsx` et données de test complétées (`met`).

## 2. Points à vérifier

1. **Confidentialité (RG-EVA-04, PC-12)** : l'apprenant ne reçoit et ne voit **aucune** donnée d'évaluation, ni directe ni déduite (statut, heure de fin, ordre, rang, présence ou absence d'une ligne, pastille) ; réponses identiques avant et après sauvegarde et finalisation de l'évaluation.
2. **Périmètre** : seulement les passages de l'apprenant connecté ; annulés exclus partout ; paramètre d'un autre apprenant ignoré ; refus des 4 autres rôles ; historique gardé (retrait, archivage, compte d'entreprise désactivé, aucun événement courant) ; `met` limité à l'événement courant.
3. **Tri et rang** : groupes par date d'événement, passages par heure de début ; rang par entreprise sur tous les événements, égalités à la même seconde.
4. **Fuseau** : heure au fuseau du Maroc quel que soit celui du navigateur ; date de l'événement affichée sans conversion.
5. **Écran — états d'erreur** (chargement, vide, erreur et « Réessayer »), **changement de compte** (aucune donnée de A sous B, même avec une réponse tardive), filtre « Rencontre » (adresse, cumul, valeur inconnue, effacement), barre du bas à 375 px (4 onglets, un seul actif).
6. **Tests qui passeraient sans la protection qu'ils vérifient.**
7. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Learners tests/Feature/Events tests/Feature/Passages tests/Feature/Authorization` (une seule suite à la fois), PHPStan (`--memory-limit=1G`), Pint sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-40b-mes-passages.md`

Première ligne : `# Revue du code T-40b — « Mes passages » de l'apprenant`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
