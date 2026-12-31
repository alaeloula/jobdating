# Prompt de revue Codex — code de T-69 (JD-56) : conventions, une simple case à cocher

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-69. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-69-conventions-case.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). L'événement a lieu en **janvier 2027**.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS du 30/12, `docs/tasks/CURRENT_TASK.md`) : une case par entreprise, sans date ni remarque ; la date est celle du clic ; anciennes dates et remarques gardées en base mais non affichées, colonnes inutilisées laissées, aucune migration ; confirmation pour décocher seulement ; aucun contrôle de version à la suppression, l'identifiant suffit ; droits inchangés (administrateur, CME, Direction).

## 1. Ce qui est à revoir

- Branche `feature/T-69-conventions-case`, base `develop` (`84fed9d`), **non commitée** : `git diff develop` et fichiers non suivis (ignore `.claude/`, `.vscode/`, `docs/captures/`, `frontend/recette-t*/`, `mysql.session.sql`).
- Références : `docs/tasks/CURRENT_TASK.md`, dernière entrée de `docs/PROGRESS.md`.
- Serveur : `backend/app/Services/Agreements/PartnershipAgreementService.php`, `backend/app/Http/Controllers/PartnershipAgreementController.php`, `backend/app/Models/PartnershipAgreement.php`, `backend/routes/api.php`, tests de `backend/tests/Feature/Agreements/`.
- Écran : `frontend/src/agreements/useTicks.ts` (le plus important), `AgreementList.tsx`, `AgreementRow.tsx`, `api.ts`, `agreements.test.tsx`, `frontend/src/pages/AgreementsPage.tsx`.

## 2. Points à vérifier

1. **La case dit toujours la vérité** : jamais cochée sans convention enregistrée, jamais vide alors qu'elle l'est, une fois les envois et la relecture terminés. Plusieurs cases à la suite, double clic, réponses lentes ou perdues, relecture en cours pendant un envoi.
2. **Deux personnes en même temps** : coche et coche, coche et décoche, décoche et décoche, recoche entre-temps. Une seule convention par entreprise et par événement ; aucune effacée à tort ; une seule ligne d'audit par changement réel.
3. **Droits côté serveur** : cinq rôles, visiteur, rôle sans permission, permission sans rôle ; rien du compte de l'entreprise dans la réponse.
4. **Événement** : archivé, non courant, remplacé pendant un envoi, supprimé ; entreprise retirée, désactivée ou réinscrite. Une réponse tardive n'entre jamais dans la liste d'un autre événement.
5. **Changement de compte ou session finie** pendant un envoi ou une file d'envois : rien ne part au nom du compte suivant.
6. **États d'erreur de l'écran** : premier chargement et relecture en échec, hors connexion, 403, 404, 409, 422, 419, 5xx. Message clair, qui nomme l'entreprise, sans message contradictoire.
7. **Quitter la page** pendant un envoi, puis y revenir.
8. **Accessibilité** : clavier seul, focus après une confirmation, une annulation ou une ligne qui disparaît, annonces des lecteurs d'écran, zone à toucher sur téléphone.
9. **Actualisation automatique** : suspendue pendant un envoi et une confirmation, puis reprise.
10. **Anciennes conventions** (date et remarque saisies avant T-69) et page restée ouverte pendant la mise à jour.
11. **Code retiré** : plus aucune référence au formulaire, aux brouillons ou à la route de correction ; alertes et notifications, qui utilisent `FormOverlay` et `styles` du même dossier, inchangées.
12. **Tests qui passeraient sans la protection qu'ils vérifient.**
13. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors de ces points.

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Backend : `docker compose run --rm -T php php artisan test tests/Feature/Agreements`, Pint (`--test`) sur les fichiers PHP modifiés, PHPStan. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Revue du code T-69 — conventions, une case à cocher`. En-tête (date, branche, base) ; constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; critères d'acceptation non couverts ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
