# Prompt de revue Codex — code de T-67 (JD-54) : écran d'évaluation allégé

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-67. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-67-evaluation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-23 sont connus et acceptés. L'événement a lieu en **janvier 2027**.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS 21/12 et 22/12, fiche validée) : « Adéquat / Non adéquat » partout, alors que le CDC dit « Retenu » ; valeurs `retenu`, `non_retenu`, `retenus` inchangées dans la base, l'API et les adresses ; critère « Adéquation au poste » gardé ; détails repliés à chaque ouverture ; informations du recruteur toutes facultatives, au moins une exigée ; aucun recruteur modifiable ni supprimable ; titre « Suite envisagée » gardé hors de l'écran d'entretien.

## 1. Ce qui est à revoir

- Branche `feature/T-67-evaluation`, base `develop` (`96544d4`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `docs/captures/`, `frontend/recette-t*/`.
- Références : `docs/tasks/CURRENT_TASK.md` (fiche), `docs/DECISIONS.md` (21/12 et 22/12), `docs/maquettes/T-67-evaluation.png`, dernière entrée de `docs/PROGRESS.md`.
- Serveur : `RecruiterService.php`, `CompanyRecruiter.php`, `MyEvaluationController.php`, `FollowUpService.php`, `EvaluationLabels.php`, `StatsFilters.php`, `StatsExport.php`, migration `2026_12_22_200000_*`.
- Écran : `companies/EvaluationGrid.tsx`, `pages/CompanyInterviewPage.tsx`, `lib/recruiter.ts`, `FollowUpsPage.tsx`, `CompaniesConsultation.tsx`, `ProfilesPanel.tsx`, `StatsPage.tsx`, `stats/`.

## 2. Points à vérifier

1. **Sauvegarde automatique** : aucun choix perdu, envoyé deux fois ou effacé en repliant, en rouvrant ou pendant une relecture ; refus du serveur sur un choix replié toujours visible.
2. **États d'erreur de l'écran** : hors connexion, 409, 422, 5xx, relecture en échec, session finie, options non chargées ; pour la grille, le formulaire du recruteur et l'annulation.
3. **Décision toujours visible** à 375, 820 et 1 280 px, y compris avec un message d'erreur dans son bloc et avec le clavier du téléphone ouvert ; aucun champ actif caché ; rien de coupé.
4. **Menu « … » et confirmation** : clavier, Échap, clic à côté, focus rendu, double clic, annulation pendant une sauvegarde.
5. **Recruteur** : valeurs vides ou faites d'espaces, doublons avec et sans e-mail, deux ajouts simultanés sans e-mail, recruteur d'une autre entreprise, recruteurs anciens ; partout où un nom était supposé présent (écrans, exports, journal d'audit).
6. **Migration** : aller et retour, MySQL 8.0 et 8.4, données existantes.
7. **Libellés** : aucun ancien « Retenu » visible ; aucun chiffre, filtre ou adresse enregistrée changé ; statistiques et exports d'accord.
8. **Droits** : l'apprenant ne voit toujours aucune évaluation ; après le jour J, lecture seule côté serveur ; une entreprise ne voit que ses recruteurs.
9. **Tests qui passeraient sans la protection qu'ils vérifient**, et tests affaiblis par l'adaptation (récapitulatif supprimé, détails à ouvrir).
10. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors de ces points.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Exports tests/Feature/Stats` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Revue du code T-67 — écran d'évaluation allégé`. En-tête (date, branche, base) ; constats du plus grave au moins grave (fichier et ligne, problème, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
