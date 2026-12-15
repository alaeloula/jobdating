# Prompt de 5e contre-revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **5e contre-revue du code** de T-44, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-contre-revue-5.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des données **fictives**, jamais le serveur local branché sur `jobdating`.

**Rappel du point de prudence (décision 15)** : le recruteur est **facultatif** ; un passage « Concluant » sans recruteur ne doit jamais être perdu, masqué ni déformé.

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Revues précédentes : `docs/reviews/REVIEW-T-44-suivi.md`, `REVIEW-T-44-contre-revue.md`, `-2.md`, `-3.md`, `REVIEW-T-44-contre-revue-4.md` (« À fusionner après corrections mineures » : 3 mineurs sur le focus). Traitement décrit dans `docs/PROGRESS.md` (fin de l'entrée T-44).
- **Reportés avec l'accord de l'utilisateur** dans `docs/ERREURS_A_CORRIGER.md` : `E-10` (constat 1 de la 3e contre-revue) et `E-11` (constat 2 de la 4e : « Réessayer » qui disparaît après une relecture réussie). Les cas E-01 à E-11 sont connus et acceptés : ne les signale à nouveau que si les corrections les aggravent ou les rendent plus fréquents.
- Fichiers modifiés depuis la 4e contre-revue : **uniquement l'écran et ses tests**, plus `docs/ERREURS_A_CORRIGER.md` et `docs/PROGRESS.md`.
  - `frontend/src/pages/FollowUpsPage.tsx` :
    - `PassageDialog` : `<body>` n'est plus retenu comme élément de retour ; ouverture par lien direct → focus sur le titre à la fermeture ;
    - `Comments` : après un ajout (réussi ou non), focus sur le champ du nouveau commentaire ;
    - `CommentItem` : `show()` (changement de mode avec `flushSync` puis focus) ; « Corriger » → champ ; « Supprimer » → « Annuler » de la confirmation ; « Annuler » → bouton d'origine ; correction réussie → « Corriger » ; suppression réussie → champ du nouveau commentaire (`onGone`) ; échec → champ de correction ou « Annuler » de la confirmation.
  - `frontend/src/followups/followups.test.tsx` : assertions de focus dans le test des commentaires ; nouveau test « lien direct puis Fermer ».

## 2. Points à vérifier

1. **Constats 1 et 3 de la 4e contre-revue** : corrigé / partiel / non corrigé. Rejoue tes sondes Chromium au clavier (sept actions sur les commentaires, fermeture après lien direct, fermeture depuis une carte et par Échap).
2. **Non-régression** : le focus d'un vrai navigateur (où un bouton `disabled` perd le focus) arrive-t-il bien au bon endroit après chaque requête ? Une suppression réussie suivie de la relecture laisse-t-elle le focus dans la fenêtre ?
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Backend inchangé depuis la 2e contre-revue : relance seulement si tu le juges utile, en une seule suite. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-contre-revue-5.md`

Première ligne : `# 5e contre-revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; tableau des constats suivis (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
