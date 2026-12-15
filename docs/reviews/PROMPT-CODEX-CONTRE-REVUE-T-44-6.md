# Prompt de 6e contre-revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **6e contre-revue du code** de T-44, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-contre-revue-6.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des données **fictives**, jamais le serveur local branché sur `jobdating`.

**Rappel du point de prudence (décision 15)** : le recruteur est **facultatif** ; un passage « Concluant » sans recruteur ne doit jamais être perdu, masqué ni déformé.

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Revues précédentes : `docs/reviews/REVIEW-T-44-suivi.md`, `REVIEW-T-44-contre-revue.md`, `-2.md` à `-4.md`, `REVIEW-T-44-contre-revue-5.md` (« À fusionner après corrections mineures » : 2 mineurs, 1 suggestion). Traitement décrit dans `docs/PROGRESS.md` (fin de l'entrée T-44).
- **Reportés avec l'accord de l'utilisateur** dans `docs/ERREURS_A_CORRIGER.md` : `E-10`, `E-11` et `E-12` (constat 1 de la 5e contre-revue : 404 sur un commentaire supprimé ailleurs, retiré par la relecture). Les cas E-01 à E-12 sont connus et acceptés : ne les signale à nouveau que si les corrections les aggravent ou les rendent plus fréquents.
- Fichiers modifiés depuis la 5e contre-revue : **uniquement l'écran et ses tests**, plus `docs/ERREURS_A_CORRIGER.md` et `docs/PROGRESS.md`.
  - `frontend/src/pages/FollowUpsPage.tsx` :
    - `focusStayedOn(controls)` : vrai si le focus est sur l'un des contrôles de l'opération, ou perdu ;
    - `Comments` : champ en lecture seule et « Ajouter » en `aria-disabled` pendant l'envoi, garde contre le double envoi ; focus au champ à la réponse seulement si l'utilisateur est resté sur l'opération ;
    - `CommentItem` : même principe pour « Enregistrer » (correction) et « Supprimer » (confirmation), mesuré avant le retour en lecture.
  - `frontend/src/followups/followups.test.tsx` : correction réussie et suppression refusée dans le test des commentaires ; nouveau test d'envoi lent (ajout puis correction, utilisateur passé ailleurs).

## 2. Points à vérifier

1. **Constats 2 et 3 de la 5e contre-revue** : corrigé / partiel / non corrigé. Rejoue tes sondes Chromium avec réponses différées (ajout, correction, suppression ; utilisateur resté sur l'opération ou passé ailleurs) et tes deux mutations non détectées.
2. **Non-régression** : les boutons en `aria-disabled` refusent-ils bien tout envoi pendant l'attente et avec un texte vide (clic, Entrée, Espace) ? Les champs en lecture seule restent-ils lisibles par un lecteur d'écran ?
3. **Tests qui passeraient sans la protection qu'ils vérifient.**
4. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Backend inchangé depuis la 2e contre-revue : relance seulement si tu le juges utile, en une seule suite. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-contre-revue-6.md`

Première ligne : `# 6e contre-revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; tableau des constats suivis (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
