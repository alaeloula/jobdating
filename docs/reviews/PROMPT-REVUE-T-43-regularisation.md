# Prompt de revue Codex — code de T-43 (JD-35) : régularisation d'un passage par l'administrateur

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-43. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-43-regularisation.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles) ; `jobdating_test` seulement par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). E-01 à E-31 sont connus et acceptés. L'événement a lieu en **janvier 2027**.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS 28/12, fiche et plan validés) : administrateur seulement ; création à partir du jour de l'événement, sans limite après, pour tout événement non archivé (écart avec RG-ADP-04) ; « Heure non renseignée » partout si l'heure est inconnue, `started_at` valant alors minuit au Maroc ; pas d'heure de fin pour un passage terminé par l'administrateur ; changer l'apprenant garde l'évaluation, le suivi et les commentaires ; compte désactivé accepté et signalé ; ni CV ni ajout de recruteur sur la page de correction ; deux auteurs en même temps : la dernière valeur d'une rubrique est gardée.

## 1. Ce qui est à revoir

- Branche `feature/T-43-regularisation`, base `develop` (`c69203e`), **non commitée** : `git diff develop` et fichiers non suivis (ignore `.claude/`, `.vscode/`, `docs/captures/`, `frontend/recette-t*/`, `mysql.session.sql`, `deploy/acces-domaine.sh` et sa note dans `docs/DEPLOIEMENT.md` : autre sujet).
- Références : `docs/tasks/CURRENT_TASK.md`, `docs/tasks/PLAN-T-43.md`, `docs/DECISIONS.md` (28/12), dernière entrée de `docs/PROGRESS.md`.
- Serveur : `PassageCorrectionService.php`, `PassageCorrectionController.php`, `PassageCorrectionResource.php`, `MeetingExistsException.php`, `EvaluationForm.php`, `EvaluationService.php`, `PassageService.php`, `MyEvaluationController.php`, `MyPassageController.php`, `Passage.php`, `StatsService.php`, `FollowUpService.php`, `Services/Exports/`, `routes/api.php`, migration `2026_12_28_100000_*`.
- Écran : `src/corrections/`, `pages/PassageCreatePage.tsx`, `pages/PassageCorrectionPage.tsx`, `pages/FollowUpsPage.tsx`, `pages/CompanyInterviewPage.tsx`, `companies/interviewParts.tsx`, `companies/useEvaluationAutosave.ts`, `companies/EvaluationGrid.tsx`, `lib/passageTime.ts`, `lib/AdminMention.tsx`.

## 2. Points à vérifier

1. **Parcours de l'entreprise le jour J, le plus important** : l'extraction des règles de la grille et la sauvegarde automatique modifiée ne changent rien pour elle (démarrer, évaluer, terminer, modifier, annuler, reprise après coupure). Une page ouverte avant la mise à jour, qui n'envoie pas `shown_learner_id`, continue de fonctionner.
2. **Changement d'apprenant pendant que l'entreprise écrit** : aucune saisie prévue pour le premier apprenant n'arrive chez le second, quel que soit l'ordre (sauvegarde en attente, renvoi après réponse perdue, « Terminer », « Annuler », reprise d'un démarrage, filet des dix secondes).
3. **Verrous** : ordre commun avec T-30 et T-31, lecture avant les verrous, risque de blocage avec un retrait d'inscription, un archivage, un changement de date ou une vérification d'alertes.
4. **Doublons** : double clic, réponse perdue puis nouvel essai, page rechargée, nombre de rencontres changé pendant la confirmation, deux administrateurs en même temps.
5. **Droits** : les cinq rôles et l'anonyme sur chaque route ; rôle administrateur **et** permission ; boutons de l'écran d'accord avec le serveur.
6. **Limites** : veille, jour J et lendemain à l'heure du Maroc ; heure future ; événement archivé, passé, non courant ; inscription retirée entre-temps ; passage annulé.
7. **Heure inconnue** : jamais « 00:00 » ni « 01:00 » dans une réponse, un écran, un export, une statistique (premier et dernier passage, durée, tri, courbe par heure), une alerte ou une notification. Cherche tout usage de `started_at` oublié.
8. **Confidentialité** : l'apprenant ne voit jamais la mention de l'administration ni un avis d'entreprise ; le premier apprenant ne garde aucune trace du passage déplacé.
9. **Statistiques, alertes, exports et « Mes passages »** cohérents après chaque action ; journal d'audit complet, sans contenu interdit.
10. **États d'erreur des écrans** : premier chargement et relecture en échec, hors connexion, 403, 404, 409, 422, 5xx, session finie ; saisie gardée ; message juste après un refus ; listes d'inscrits vides ; quitter la page pendant une sauvegarde.
11. **Affichage** à 375, 820 et 1 280 px, clavier, focus, lecteur d'écran (choix avec recherche, fenêtre « Changer l'apprenant », confirmations).
12. **Migration** : aller et retour, MySQL 8.0 et 8.4, base existante.
13. **Tests qui passeraient sans la protection qu'ils vérifient.** Les tests de grille existants n'ont changé que pour ignorer le champ technique `shown_learner_id` : vérifie que rien d'autre n'a été affaibli.
14. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors de ces points.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Passages tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Stats` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Revue du code T-43 — régularisation d'un passage`. En-tête (date, branche, base) ; constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; critères d'acceptation non couverts ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
