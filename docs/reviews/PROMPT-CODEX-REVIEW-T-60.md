# Prompt de revue Codex — code de T-60 (JD-40) : service de statistiques unique et filtres

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-60. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-60-statistiques.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base `jobdating` (elle contient des données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran dans un navigateur, utilise uniquement des données fictives injectées (jamais le serveur local branché sur `jobdating`).

## 1. Ce qui est à revoir

- Branche `feature/T-60-statistiques`, base `develop` (`2e1bc95`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-60.md` (**v1.4**, décisions 1 à 16 ; 14 à 16 ajoutées à la demande de l'utilisateur : données de la vue croisée pour T-61, volet d'une entreprise, recherche d'apprenants réduite par les filtres), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-60), `docs/DECISIONS.md` (ligne « Statistiques (T-60) »), revues du plan `docs/reviews/REVIEW-PLAN-T-60.md` et `CONTRE-REVUE-PLAN-T-60.md`. CDC : **5.1 à 5.8** (RG-STAT-01 à 10 et l'exemple de référence, RG-FIL-01 à 06, droits 5.8), 11.4.
- Serveur : `backend/app/Services/Stats/StatsFilters.php`, `StatsService.php`, `LearnerSelection.php`, `backend/app/Http/Requests/StatsRequest.php`, `backend/app/Http/Controllers/StatsController.php`, `backend/routes/api.php` (groupe `stats`).
- Tests serveur : `backend/tests/Fixtures/StatsReference.php` (jeu de référence fictif), `backend/tests/Feature/Stats/*` (référence, filtres, vue croisée, volet entreprise, droits et budget de requêtes).
- Écran : `frontend/src/stats/statsApi.ts`, `frontend/src/stats/MultiSelect.tsx`, `frontend/src/pages/StatsPage.tsx`, `frontend/src/AppRoutes.tsx`, `frontend/src/layout/AppLayout.tsx` ; tests `frontend/src/stats/stats.test.tsx`.
- Aussi dans le diff : `docs/BACKLOG.md` (replanification du 07/12, sans code).

## 2. Points à vérifier

1. **Exactitude des chiffres** : passages non annulés ; apprenants et entreprises en identifiants distincts (jamais additionnés entre événements) ; Total « par entreprise » recalculé (RG-STAT-10) ; unités de la décision 12 (suites en passages, retenus et intéressants en apprenants distincts avec leurs passages, « évalués » / « à évaluer » selon le statut) ; 0 et `null` (RG-STAT-09) ; opportunités sans multiplication de lignes. Les valeurs attendues du jeu de référence sont-elles bien **écrites à la main** et justes au regard de la description du jeu ?
2. **Matrice des filtres (décision 9)** et **populations (décision 10)** : chaque famille de filtre réduit-elle exactement ce qu'elle doit, et rien d'autre, dans **toutes** les vues (globale, par entreprise, par apprenant, détails, vue croisée, recherche d'apprenants) ? Filtre absent ≠ sélection inconnue ≠ aucun événement courant. Comptes désactivés ou supprimés comptés et signalés ; inscriptions retirées exclues.
3. **Un seul calcul** : l'écran et la future exportation (T-61 : `byLearner()->all()`, `cross()`) passent-ils par les mêmes méthodes, sans logique dupliquée ? Pagination et raccourcis cohérents avec `all()`.
4. **Droits (CDC 5.8, RG-FIL-04)** : rôle administrateur ou CME **et** permission sur chaque route ; entreprise, apprenant, Direction refusés quels que soient les paramètres ; détails protégés par `evaluations.view`. Aucun paramètre n'élargit le périmètre.
5. **Performance** : nombre de requêtes constant, agrégats SQL, absence de N+1 ; compatibilité MySQL 8 strict (`ONLY_FULL_GROUP_BY`).
6. **Écran — états d'erreur en priorité** : aucun chiffre d'un ancien filtre présenté comme le nouveau (chargement, erreur, réponse tardive, volet A puis B) ; erreur distincte d'un résultat vide ; listes de filtres en échec sans perte de sélection ni élargissement silencieux ; 404 « hors sélection » ; filtres, onglet, tri, page et volets retrouvés depuis l'adresse ; accessibilité (rôles, noms, Échap, focus) ; affichage 375 px.
7. Les tests passeraient-ils **sans** la protection qu'ils vérifient (sensibilité) ?
8. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Stats`, `docker compose run --rm -T php vendor/bin/phpstan analyse --memory-limit=1G`, `docker compose run --rm -T php vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Si possible : `npm run e2e` (une fois, seul). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-60-statistiques.md`

Première ligne : `# Revue du code T-60 — Service de statistiques unique et filtres`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
