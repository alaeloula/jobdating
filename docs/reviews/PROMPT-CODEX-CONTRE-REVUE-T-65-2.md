# Prompt de contre-revue Codex n° 2 — code de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du code** de T-65, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-65-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : c'est la **2e et dernière contre-revue**. Après elle, les défauts **rares et sans impact** sur les tâches suivantes iront dans `docs/ERREURS_A_CORRIGER.md` ; ne garde « à corriger avant fusion » que ce qui est **fréquent ou modifie une valeur enregistrée**, et dis-le clairement pour chaque constat. Les cas **E-01 à E-15** sont connus et acceptés. La **règle simple** après un refus du groupe suite / opportunité / texte reste une décision acceptée.

## 1. Ce qui est à revoir

- Branche `feature/T-65-opportunite-unique`, base `develop` (`3b8b2b2`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Revues précédentes : `docs/reviews/REVIEW-T-65-opportunite.md`, `docs/reviews/REVIEW-T-65-contre-revue.md` (« À fusionner après corrections mineures »). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-65, « 1re contre-revue du code (17/12) »).
- Fichiers corrigés :
  - constat 1 : `frontend/src/companies/useEvaluationAutosave.ts`, fonction `set` (`clearsSomething = cleared && before[dep] !== null`) : l'effacement de l'opportunité ou du recruteur est inscrit une seule fois, quand la suite ou l'interrupteur l'efface ; il n'est plus répété s'il est déjà parti ;
  - constat 2 : `frontend/src/pages/CompanyInterviewPage.tsx`, `onSaved` (le recruteur choisi et confirmé met à jour `last_recruiter_id` dans le cache des options) ; `useEvaluationAutosave.ts`, `onSaved` reçoit aussi le contenu envoyé ;
  - constat 3 : `frontend/src/companies/evaluation.test.tsx`, test du texte « Autre » retapé pendant l'envoi d'un lot texte + étiquette.
- Tests ajoutés : fin du bloc « Opportunité à choix unique (T-65) » de `evaluation.test.tsx` (effacement déjà parti pour l'opportunité et pour le recruteur, cycle « choisir B, couper, rallumer », texte retapé).

## 2. Points à vérifier

1. **Les 3 constats** de la 1re contre-revue : corrigé / partiel / non corrigé. Rejoue tes sondes : effacement déjà en vol puis retour à « Retenu » avec un choix d'une autre session entre les deux PATCH (opportunité, puis recruteur sans dernier recruteur) ; effacement encore en file ; « choisir B, couper, rallumer » ; contrôle de version retiré au renvoi.
2. **Non-régression** des corrections de la revue (constats 1 et 2) : « Non retenu » puis « Retenu » pendant une sauvegarde de note n'enregistre plus l'ancienne opportunité ; un texte « Autre » restitué par une réponse reste affiché.
3. **Préférence de recruteur** : la mise à jour du cache peut-elle proposer un recruteur que le serveur n'a pas enregistré comme dernier (réponse ancienne, refus, recruteur choisi par une autre session) ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Contrôles

Backend (le code serveur n'a pas changé depuis ta contre-revue ; à relancer seulement si tu le juges utile) : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Stats tests/Feature/Exports tests/Feature/FollowUps tests/Feature/Referentials`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-65-contre-revue-2.md`

Première ligne : `# Contre-revue n° 2 du code T-65 — Opportunité à choix unique`.

En-tête (date, branche, base) ; tableau des 3 constats (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
