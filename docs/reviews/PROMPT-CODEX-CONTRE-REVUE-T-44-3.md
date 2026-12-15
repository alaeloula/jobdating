# Prompt de 3e contre-revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **3e contre-revue du code** de T-44, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-contre-revue-3.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des données **fictives**, jamais le serveur local branché sur `jobdating`.

**Rappel du point de prudence (décision 15)** : le recruteur est **facultatif** ; un passage « Concluant » sans recruteur ne doit jamais être perdu, masqué ni déformé.

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Revues précédentes : `docs/reviews/REVIEW-T-44-suivi.md`, `REVIEW-T-44-contre-revue.md`, `REVIEW-T-44-contre-revue-2.md` (« À fusionner après corrections mineures » : 3 nouveaux constats mineurs). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-44).
- Fichiers modifiés depuis la 2e contre-revue : **uniquement l'écran**.
  - `frontend/src/pages/FollowUpsPage.tsx` :
    - `Reread.updateCount` : nombre de lectures réussies du détail, lu par `getQueryState(...).dataUpdateCount` ;
    - `StatusEditor` : compteur noté à la réception du 409 ; une seule relecture ciblée du détail ; relecture générale de l'essai sans ce détail après un 409 ; focus rendu avec `flushSync` après « Garder mon choix » et « Voir le nouvel état ».
  - `frontend/src/followups/followups.test.tsx` : horloge figée pour la lecture intercalée, test « 200 puis 500 » avec un seul appel du détail après le 409, focus après les deux boutons de l'avertissement.

## 2. Points à vérifier

1. **Les 3 constats de la 2e contre-revue** : corrigé / partiel / non corrigé. Rejoue tes sondes Chromium (horodatages égaux ; premier GET 200 puis 500 ; « Garder mon choix » et « Voir le nouvel état » au clavier).
2. **Compteur de lectures** : une lecture lancée avant le 409 mais terminée après peut-elle encore incrémenter le compteur (annulation par `refetchQueries` sans signal d'annulation passé à `fetch`) ? Un `setQueryData` ou une autre écriture du cache peut-il débloquer à tort ?
3. **Relecture générale filtrée** : liste, compteurs et bandeau sont-ils toujours relus après un 409 ? Le détail l'est-il toujours après un succès ou une autre erreur ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Backend inchangé depuis la 2e contre-revue : relance seulement si tu le juges utile, en une seule suite. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-contre-revue-3.md`

Première ligne : `# 3e contre-revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; tableau des constats suivis (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
