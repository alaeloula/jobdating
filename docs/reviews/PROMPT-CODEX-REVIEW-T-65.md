# Prompt de revue Codex — code de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-65. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-65-opportunite.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : après cette revue, **au plus 2 contre-revues**. Indique donc clairement, pour chaque constat, s'il est **rare et sans impact** sur les tâches suivantes (il ira alors dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données** (à corriger). Les cas E-01 à E-13 sont connus et acceptés. **Décision acceptée** : après un refus qui désigne la suite, l'opportunité ou son texte, les saisies de ces trois champs faites pendant l'attente sont abandonnées **de façon annoncée** (règle simple, plan § 3.1) : ne la signale pas comme un défaut ; vérifie qu'elle est toujours annoncée et qu'aucun texte ne part seul.

## 1. Ce qui est à revoir

- Branche `feature/T-65-opportunite-unique`, base `develop` (`3b8b2b2`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Référence : `docs/tasks/PLAN-T-65.md` (**v1.5**), `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (16/12), `docs/PROGRESS.md` (entrée T-65), revues du plan `docs/reviews/REVIEW-PLAN-T-65.md` et `CONTRE-REVUE-PLAN-T-65*.md`.
- Serveur : migration `2026_12_16_100000_single_opportunity_on_evaluations.php` ; `ReferentialsSeeder` ; `Evaluation`, `OpportunityType` ; `EvaluationService`, `EvaluationLabels`, `OutdatedClientException`, `MyEvaluationController`, `EvaluationResource`, `MyPassageRowResource`, `CompanyPassageList`, `CompanyPassagesExport`, `StatsService`, `FollowUpService`, `FollowUpExport`.
- Tests serveur : `tests/Feature/Evaluations/EvaluationTest.php`, `SingleOpportunityMigrationTest.php` (groupe « lent »), `tests/Feature/Referentials/ReferentialsSeederTest.php`, `tests/Feature/Stats/*`, `tests/Feature/Exports/*`, `tests/Feature/Passages/MyPassagesListTest.php`, `tests/Feature/FollowUps/FollowUpExportTest.php`, `tests/Fixtures/StatsReference.php`.
- Écran : `frontend/src/companies/evaluationApi.ts`, `useEvaluationAutosave.ts`, `EvaluationGrid.tsx`, `frontend/src/pages/CompanyInterviewPage.tsx` ; tests `frontend/src/companies/evaluation.test.tsx` (bloc « Opportunité à choix unique (T-65) ») ; e2e `frontend/e2e/parcours-entreprise.spec.ts`.

## 2. Points à vérifier

1. **Conformité** à la décision du 16/12 et aux 11 points validés (un seul choix, texte « Autre » facultatif 150 caractères, Alternance et Freelance désactivées, type final limité aux valeurs actives, « Autre : texte » partout, jamais pour l'apprenant).
2. **Migration** : reprise, contrôle avant suppression, relance, `down()`, désactivation ciblée ; procédure de bascule (plan § 2.1).
3. **Écriture** : effets automatiques, texte refusé ou vidé, opportunité inactive, ancien format `client_outdated` avant toute écriture, empreinte et renvoi du `save_id`, journal.
4. **Sauvegarde automatique** : groupe à trois champs ; minuterie du texte et barrière de finalisation ; effacement explicite quand le choix quitte « Autre » ; règle simple (déclenchement, annonce immédiate, désactivation, relecture forcée, échec avec « Réessayer », « Terminer » / « Enregistrer les modifications » qui attendent) ; renvoi après un refus hors groupe (scénario 2 septies).
5. **Lecture, statistiques, exports** : un seul libellé, catalogue du filtre et séries, nouvelle colonne de l'export du suivi.
6. **Écran — états d'erreur** : refus, relecture en échec, réponse tardive, focus et clavier des pastilles radio, 375 px.
7. **Tests qui passeraient sans la protection qu'ils vérifient.**
8. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Stats tests/Feature/Exports tests/Feature/FollowUps tests/Feature/Referentials` (une seule suite à la fois), PHPStan, Pint sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-65-opportunite.md`

Première ligne : `# Revue du code T-65 — Opportunité à choix unique`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
