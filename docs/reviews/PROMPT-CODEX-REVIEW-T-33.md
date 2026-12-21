# Prompt de revue Codex — code de T-33 (JD-30) : tableau de bord entreprise et « Mes passages »

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-33. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-33-mes-passages.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-33-mes-passages`, base `develop` (`8834ac5`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-33.md` (**v1.2**, décisions 1 à 12), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-33), revues du plan `docs/reviews/REVIEW-PLAN-T-33.md` et `CONTRE-REVUE-PLAN-T-33.md`. CDC : ENT-01, ENT-07, RG-STAT-01, RG-STAT-02. Maquettes : `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-01-accueil.png`, `entreprise-07-mes-passages.png`, `entreprise-09-apres-evenement.png`, `entreprise-ordi-04-mes-passages.png`.
- Backend : `app/Services/Passages/CompanyPassageList.php`, `app/Http/Controllers/MyPassageListController.php`, `app/Http/Resources/MyPassageRowResource.php`, `routes/api.php` ; tests `tests/Feature/Passages/MyPassagesListTest.php`.
- Frontend : `src/companies/myPassagesApi.ts`, `CompanyDay.tsx`, `FilterSelect.tsx`, `passagesApi.ts` (`listUrlFrom`, `invalidatePassageLists`), `src/pages/CompanyPassagesPage.tsx`, `CompanyHomePage.tsx`, `CompanyLearnersPage.tsx`, `CompanyInterviewPage.tsx` (`onSaved`, libellé du retour), `src/layout/AppLayout.tsx` (menu, pastille, « Mon compte »), `src/AppRoutes.tsx` ; tests `src/companies/passages.test.tsx`, `src/layout/navigation.test.tsx`, `src/events/program.test.tsx`.

## 2. Points à vérifier

1. **Conformité au plan v1.2** : périmètre (entreprise, événement courant, annulés exclus), comptage, filtres (dont `none`), onglets, vue par apprenant (filtres et onglet), phase et `can_write` au même instant, liste blanche, droits.
2. **Rang** : fenêtre MySQL avant filtres et limite ; égalité avec `CompanyMeetings::number` ; budget de requêtes réellement constant (liste, vue par apprenant, résumé).
3. **Frontend** : filtres dans l'adresse et retour depuis l'écran d'entretien ; réponse d'un ancien filtre ; invalidations (démarrage, Terminer, Annuler, sauvegarde) sans régression des protections T-31 / T-32 de la grille ; résumé jamais lu comme zéro (pastille, bandeau, accueil, « Apprenants ») ; événement du résumé différent de celui de l'accueil ; libellés d'action ; accès au profil sur téléphone ; accessibilité (onglets, pastille, liens d'action).
4. **Présentation** : écarts avec les maquettes (sélecteur d'événement, export et compteur « retenu » absents par décision), 375 px et ordinateur.
5. **Tests qui passeraient sans la protection qu'ils vérifient.**
6. Signale aussi **tout autre défaut évident**, même hors de cette liste, y compris les **enchaînements d'erreur** du frontend.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend (Docker, MySQL de test) : `docker compose run --rm -T php php artisan test tests/Feature/Passages tests/Feature/Evaluations`, puis si possible la suite rapide `--exclude-group=lent` ; PHPStan. Frontend : `npm run lint`, `npx vitest run src/companies src/layout src/events`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-33-mes-passages.md`

Première ligne : `# Revue du code T-33 — Tableau de bord entreprise et « Mes passages »`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
