# Prompt de revue Codex — code de T-49 (JD-51) : erreurs connues avant le JobDating

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-49. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-49-erreurs-connues.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). L'événement a lieu en **janvier 2027**.

**Décisions acceptées, à ne pas remettre en cause** : les 23 cas laissés et les 5 cas fermés sans code (`docs/ERREURS_A_CORRIGER.md`) ; anciens libellés gardés dans le journal d'audit (E-24) ; date fixe du 20/09/2026 dans l'écran pour l'heure du Maroc (E-30) ; cartes sous 768 px (E-04) ; colonnes inchangées quand le clavier d'une tablette s'ouvre (E-27) ; ancien champ `opportunities` retiré de l'évaluation (accord du 29/12, plan T-65 § 2.5), celui de « Mes passages » restant un contrat définitif.

## 1. Ce qui est à revoir

- Branche `fix/T-49-erreurs-connues`, base `develop` (`4295ea8`), **non commitée** : `git diff develop` et fichiers non suivis (ignore `.claude/`, `.vscode/`, `docs/captures/`, `frontend/recette-t*/`, `mysql.session.sql`, et la section T-68 de `docs/BACKLOG.md` : autre sujet).
- Références : `docs/tasks/CURRENT_TASK.md`, `docs/tasks/PLAN-T-49.md`, dernière entrée de `docs/PROGRESS.md`.
- E-30 : `src/lib/moroccoTime.ts` et les 11 fichiers qui l'utilisent. E-31 : `docker-compose.prod.yml`.
- E-01 : `src/auth/queries.ts`. E-03 : `src/passwords/useLinkToken.ts`, `pages/ActivationPage.tsx`, `pages/ResetPasswordPage.tsx`.
- E-16 et E-27 : `pages/CompanyInterviewPage.tsx`, `companies/EvaluationGrid.tsx`, `companies/useKeyboardArea.ts`, `index.css`.
- E-04 et E-06 : `lib/cardTable.ts`, `lib/reveal.ts`, `pages/CompaniesPage.tsx`, `events/ParticipantsPanel.tsx`, `pages/LearnerImportPage.tsx`, `pages/CompanyImportPage.tsx`.
- Ancien champ : `backend/app/Http/Resources/EvaluationResource.php` et son test.

## 2. Points à vérifier

1. **Écran d'évaluation de l'entreprise, le plus important** : sauvegarde automatique, choix du recruteur, décision et commentaire fonctionnent comme avant dans tous les autres cas. Le recruteur proposé n'est jamais un recruteur désactivé, ni celui d'un autre passage, ni un choix refusé par le serveur.
2. **E-27** : téléphone, tablette droite et couchée, ordinateur, fenêtre basse, zoom ; aucun saut de l'écran, aucun champ caché par la décision ; même grille sur la page de correction de l'administrateur.
3. **E-30** : chaque écran donne la même heure qu'avant sur un navigateur à jour ; dates d'avant et d'après le 20/09/2026 ; aucun format oublié (recherche aussi les calculs d'heure sans fuseau).
4. **E-01** : aucun cas où l'identité gardée est celle d'un compte déconnecté ou remplacé ; session finie toujours détectée.
5. **E-03** : le jeton n'apparaît jamais dans l'adresse après l'ouverture, l'historique, un stockage ou un cache ; ordre des réponses ; lien ouvert pendant un envoi.
6. **E-31** : arrêt normal de `php`, `worker-default` et `worker-imports` ; un import en cours finit toujours ; sauvegarde et mise à jour (`deploy/`) inchangées.
7. **E-04** : les deux onglets, listes vides, chargement et erreurs ; lecteur d'écran (cartes issues d'un tableau) ; focus et défilement automatique qui gênerait la saisie.
8. **États d'erreur des écrans modifiés** : premier chargement et relecture en échec, hors connexion, 403, 404, 409, 422, 5xx, session finie.
9. **Tests qui passeraient sans la protection qu'ils vérifient**, et tests existants affaiblis.
10. **Ancien champ `opportunities`** : plus aucun écran ni service ne le lit dans une évaluation ; choix « Autre », option désactivée et page de correction s'affichent toujours.
11. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors de ces points.

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Backend : `docker compose run --rm -T php php artisan test tests/Feature/Auth tests/Feature/Passwords tests/Feature/Evaluations tests/Feature/Passages --exclude-group=lent`, Pint (`--test`) sur les deux fichiers PHP modifiés. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Revue du code T-49 — erreurs connues`. En-tête (date, branche, base) ; constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; critères d'acceptation non couverts ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
