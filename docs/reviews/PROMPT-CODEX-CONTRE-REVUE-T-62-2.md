# Prompt de contre-revue Codex n° 2 — code de T-62 (JD-42) : espace Direction et actualisation automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du code** de T-62, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-62-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : c'est la **2e et dernière contre-revue**. Après elle, les défauts **rares et sans impact** sur les tâches suivantes iront dans `docs/ERREURS_A_CORRIGER.md` ; ne garde « à corriger avant fusion » que ce qui est **fréquent, ou touche aux données, aux écritures ou aux droits**, et dis-le clairement pour chaque constat. Les cas **E-01 à E-18** sont connus et acceptés. La fiche du suivi ouverte n'est pas relue automatiquement (décision acceptée).

## 1. Ce qui est à revoir

- Branche `feature/T-62-direction`, base `develop` (`e309979`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-t62/`.
- Revues précédentes : `docs/reviews/REVIEW-T-62-direction.md`, `docs/reviews/REVIEW-T-62-contre-revue.md` (« À reprendre »). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-62, « 1re contre-revue du code (17/12) »).
- Fichiers corrigés :
  - constat 1 : `frontend/src/auth/guards.tsx` (`ApiEventsListener` : nouveau numéro au 401), `auth/queries.ts` (`useLogin` : nouveau numéro avant l'envoi), `pages/ActivationPage.tsx`, `pages/ResetPasswordPage.tsx` ; tests `lib/session.test.ts` (connexion en cours avec écritures en attente du jeton et en 419 ; expiration puis écriture), `passwords/passwords.test.tsx` (numéro avant chaque activation) ;
  - constats 2 à 4 : `frontend/src/pages/DashboardPage.tsx` (lecture par défaut réussie exigée, repli oublié dès un courant affiché, cycle abandonné à la sortie, « Réessayer » par un cycle complet, bandeau sur l'état vide) ; tests `stats/stats.test.tsx` (bloc « Tableau de bord (T-62) ») ;
  - constat 5 : `stats/statsApi.ts`, `followups/api.ts`, `DashboardPage.tsx` (`networkMode: 'always'`) ; tests hors ligne dans `stats.test.tsx` et `followups/followups.test.tsx`, et fiche du suivi avec la configuration réelle ;
  - constat 6 : reporté en **E-18**.

## 2. Points à vérifier

1. **Les 6 constats** de la 1re contre-revue et les **3 partiels** de la revue (1, 4, 5) : corrigé / partiel / non corrigé / reporté. Rejoue tes sondes (cookie de connexion posé avant la fin du corps, avec écriture en attente du jeton et en 419 ; 503 de la lecture par défaut ; bascule repli → courant → plus de courant avec catalogue retenu ; navigation pendant le catalogue avec 403 ; coupure réseau à l'échéance puis retour onglet caché ou pendant une saisie).
2. **Effets de bord** : un nouveau numéro au 401 ou avant la connexion peut-il abandonner à tort une opération légitime de la session courante (connexion refusée, 401 d'une route sans effet de session, réinitialisation du mot de passe) ? `networkMode: 'always'` change-t-il l'affichage hors ligne d'une façon trompeuse ?
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Contrôles

Backend (code serveur inchangé depuis ta revue ; à relancer seulement si utile). Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-62-contre-revue-2.md`

Première ligne : `# Contre-revue n° 2 du code T-62 — Espace Direction et actualisation automatique`.

En-tête (date, branche, base) ; tableau des constats suivis (corrigé / partiel / non corrigé / reporté, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
