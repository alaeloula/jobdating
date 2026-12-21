# Prompt de 4e contre-revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **4e contre-revue du code** de T-44, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-contre-revue-4.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des données **fictives**, jamais le serveur local branché sur `jobdating`.

**Rappel du point de prudence (décision 15)** : le recruteur est **facultatif** ; un passage « Concluant » sans recruteur ne doit jamais être perdu, masqué ni déformé.

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Revues précédentes : `docs/reviews/REVIEW-T-44-suivi.md`, `REVIEW-T-44-contre-revue.md`, `-2.md`, `REVIEW-T-44-contre-revue-3.md` (« À fusionner après corrections mineures » : 2 mineurs, 1 suggestion). Traitement décrit dans `docs/PROGRESS.md` (fin de l'entrée T-44).
- **Constat 1 de la 3e contre-revue reporté** en `E-10` de `docs/ERREURS_A_CORRIGER.md` (accord de l'utilisateur) : ne le signale à nouveau que si les corrections l'aggravent ou le rendent plus fréquent. Les cas E-01 à E-10 sont connus et acceptés.
- Fichiers modifiés depuis la 3e contre-revue : **uniquement l'écran et ses tests**, plus `docs/ERREURS_A_CORRIGER.md` et `docs/PROGRESS.md`.
  - `frontend/src/pages/FollowUpsPage.tsx` : fonction `restoreStored` commune à « Annuler » et « Voir le nouvel état » (valeurs enregistrées rétablies avec `flushSync`, puis focus sur le statut coché).
  - `frontend/src/followups/followups.test.tsx` : horloge figée avant la lecture intercalée et résultat de cette lecture attendu à l'écran avant le 409 ; nouvel appel de la liste vérifié après le 409 ; nouveau test du focus après « Annuler ».

## 2. Points à vérifier

1. **Constats 2 et 3 de la 3e contre-revue** : corrigé / partiel / non corrigé. Rejoue ta sonde Chromium « Annuler » au clavier, et tes mutations « comparaison d'heures rétablie » et « relecture générale supprimée après un 409 ».
2. **Non-régression** : « Voir le nouvel état » garde-t-il son focus et son comportement avec la fonction commune ? Aucun autre bouton de la fenêtre ne laisse-t-il le focus sortir ?
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Backend inchangé depuis la 2e contre-revue : relance seulement si tu le juges utile, en une seule suite. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-contre-revue-4.md`

Première ligne : `# 4e contre-revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; tableau des constats suivis (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
