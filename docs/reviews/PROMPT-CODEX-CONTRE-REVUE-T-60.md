# Prompt de contre-revue Codex — code de T-60 (JD-40) : service de statistiques unique et filtres

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-60, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-60-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des réponses **fictives** injectées (comme dans ta première revue), jamais le serveur local branché sur `jobdating`.

## 1. Ce qui est à revoir

- Branche `feature/T-60-statistiques`, base `develop` (`2e1bc95`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Première revue : `docs/reviews/REVIEW-T-60-statistiques.md` (« À reprendre » : 1 majeur, 2 mineurs). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-60).
- Fichiers corrigés : `frontend/src/pages/StatsPage.tsx` (`Drawer` : relecture en échec avec détail en cache, focus retenu et rendu, arrière-plan inactif), `frontend/src/stats/statsApi.ts` (identifiants gardés en texte, sans limite de longueur), `backend/routes/api.php` (routes de détail limitées à 18 chiffres), tests `frontend/src/stats/stats.test.tsx`, `backend/tests/Feature/Stats/StatsCompanyDetailTest.php`, `StatsAccessTest.php`.
- **Ajout depuis ta revue**, à revoir comme du code neuf : vue « Graphiques » de la vue globale (décision 17 du plan **v1.5**, demandée par l'utilisateur après ta revue) — `frontend/src/stats/StatsCharts.tsx` (graphiques dessinés à la main, sans bibliothèque) et bascule « Schéma / Graphiques » dans `StatsPage.tsx`, paramètre d'adresse `affichage=graphiques`.

## 2. Points à vérifier

1. **Les 3 constats** : corrigé / partiel / non corrigé. Rejoue tes sondes (détail en cache puis relecture 404 et 500 pour les deux volets, reprise réussie ; Tab / Maj+Tab et retour du focus, y compris volet entreprise → fiche d'un apprenant ; identifiants de 11 chiffres et plus, dans les filtres et dans les détails).
2. **Graphiques** : mêmes nombres que la vue « Schéma » et que la réponse du serveur, rien de recalculé ni d'additionné ; proportions justes (anneau, jauge, barres empilées, colonnes), y compris avec 0 passage, une seule valeur, des moyennes `null` ; aucune nouvelle requête à la bascule ; choix gardé dans l'adresse et absent des autres onglets ; textes lisibles (`aria-label`) exacts ; bulles au survol ; animation désactivée si moins d'animations demandé ; affichage à 375 px sans débordement.
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Stats`, PHPStan (`--memory-limit=1G`), `vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Si possible : `npm run e2e` (une fois, seul). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-60-contre-revue.md`

Première ligne : `# Contre-revue du code T-60 — Service de statistiques unique et filtres`.

En-tête (date, branche, base) ; tableau de suivi des 3 constats ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
