# Prompt de revue Codex — code de T-31 (JD-28) : grille d'évaluation avec sauvegarde automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-31. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-31-evaluation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-31-evaluation`, base `develop` (`ba6f769`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-31.md` (**v1.2**, décisions 1 à 14), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-31, dont l'**écart d'implémentation** sur le verrou de `companies` et les choix de présentation validés le 04/12), revues du plan `docs/reviews/REVIEW-PLAN-T-31.md`, `CONTRE-REVUE-PLAN-T-31.md`, `VERIF-PLAN-T-31.md`.
- Backend : migration `2026_12_04_100000_create_evaluations_tables.php` ; modèles `Evaluation`, `EvaluationSave`, `Passage::evaluation`, `Company` ; `app/Services/Evaluations/*` ; `MyEvaluationController`, `EvaluationResource`, `PassageResource` ; `AuditAction` ; `AppServiceProvider` ; `TagUsage` ; `ReferentialService::reorder` (hors tâche) ; `routes/api.php` ; suppression de `NoTagUsage` ; tests `tests/Feature/Evaluations/*`.
- Frontend : `src/App.tsx` (routeur de données), `src/layout/AppLayout.tsx` (menu replié), `src/companies/evaluationApi.ts`, `useEvaluationAutosave.ts`, `EvaluationGrid.tsx`, `passagesApi.ts`, `src/pages/CompanyInterviewPage.tsx` ; tests `src/companies/evaluation.test.tsx`, `interview.test.tsx`.

## 2. Points à vérifier

1. **Conformité au plan v1.2** : renvoi et `save_id_conflict`, effets automatiques avant validation, 422 par rubrique, fermetures, ordre des verrous (et l'écart sur `companies` : est-il sûr ?), jour J après le dernier verrou, `last_recruiter_id`, journal (libellés, aucune fausse modification), recruteurs (jour J, doublon, sérialisation), `TagUsage`, `reorder`.
2. **Concurrence** : chemins d'interblocage avec T-30 (`PassageService`), T-02 (`ReferentialService`), T-11 (`CompanyService`), clés étrangères (verrous implicites sur `users`, `company_recruiters`) ; pertinence des 12 tests à deux connexions.
3. **Droits et fuites** : rôle, permission, périmètre (404 identiques), recruteurs d'une autre entreprise, aucune évaluation exposée hors de son entreprise.
4. **File de sauvegarde (frontend)** : une requête en vol, contenu figé, fusion des seuls changements en attente, nouvelle tentative avec le même identifiant, réponse qui n'écrase pas une saisie plus récente, 422 (rubriques valides renvoyées, valeur rétablie seulement si inchangée), fermeture, commentaire (pause de frappe, sortie du champ), démontage pendant une requête.
5. **Finalisation et départ** : barrière avant Terminer, grille figée, échec ; `useBlocker` (bouton, menu, retour navigateur), levée après Terminer ou Annuler réussis, `beforeunload`.
6. **Routeur de données** : aucune régression des routes, gardes et redirections existantes.
7. **Présentation** : CV en parallèle et poignée de redimensionnement (clavier compris), bascule mobile, menu replié, accessibilité (groupes, `aria-pressed`, `role="switch"`, `radiogroup`, annonces), 375 px.
8. **Tests qui passeraient sans la protection qu'ils vérifient.**
9. Signale aussi **tout autre défaut évident**, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend (Docker, MySQL de test) : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Referentials`, puis si possible la suite rapide `--exclude-group=lent` ; PHPStan. Frontend : `npm run lint`, `npx vitest run src/companies src/layout`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-31-evaluation.md`

Première ligne : `# Revue du code T-31 — Grille d'évaluation avec sauvegarde automatique`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
