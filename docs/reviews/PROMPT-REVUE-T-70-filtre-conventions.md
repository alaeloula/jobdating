# Prompt de revue Codex — code de T-70 (JD-57) : conventions, filtre Signées / Non signées

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-70. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-70-filtre-conventions.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles). Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). L'événement a lieu en **janvier 2027**. Les cas E-42 à E-45 sont connus et acceptés.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS du 31/12, `docs/tasks/CURRENT_TASK.md`) : les nombres comptent toute la liste, pas la recherche ; une entreprise que l'on vient de cocher ou décocher reste affichée jusqu'au prochain clic sur un filtre ou à la prochaine recherche ; une entreprise cochée par quelqu'un d'autre change de liste à l'actualisation ; filtre non gardé quand on quitte la page ; une entreprise retirée de l'événement compte dans « Signées » ; aucun changement du serveur, de la base ni des droits.

## 1. Ce qui est à revoir

- Branche `feature/T-70-filtre-conventions`, base `develop` (`d76498f`), **non commitée** : `git diff develop` et fichiers non suivis (ignore `.claude/`, `.vscode/`, `docs/captures/`, `frontend/recette-t*/`, `mysql.session.sql`).
- Références : `docs/tasks/CURRENT_TASK.md`, dernière entrée de `docs/PROGRESS.md`.
- Écran : `frontend/src/agreements/AgreementList.tsx` (le plus important), `frontend/src/agreements/api.ts`, `frontend/src/pages/AgreementsPage.tsx`, `frontend/src/agreements/agreements.test.tsx`.
- Non modifiés, à lire pour comprendre : `useTicks.ts`, `AgreementRow.tsx`, `FailureMessage.tsx`, `focus.ts` du même dossier.

## 2. Points à vérifier

1. **Nombres justes à tout moment** : Non signées + Signées = Toutes, et même total que la barre de progression, pendant un envoi, après un refus, après une relecture.
2. **Lignes gardées** : cocher, décocher, plusieurs à la suite, puis nouveau filtre ou recherche ; la liste ne bouge pas sous la souris ; aucune ligne gardée à tort, ni d'un événement à l'autre.
3. **États d'erreur de l'écran** : refus du serveur, réponse perdue, hors connexion, 403, 404, 5xx, relecture en échec, avec chaque filtre. Le message reste toujours visible, sur la ligne ou au-dessus, sans doublon.
4. **Filtre changé pendant un envoi**, puis envoi réussi ou refusé.
5. **Confirmation « Décocher »** ouverte quand on change de filtre ou de recherche, ou quand la liste est relue : jamais de demande invisible qui bloque l'actualisation automatique.
6. **Deux personnes en même temps**, et actualisation automatique avec chaque filtre.
7. **Entreprise retirée de l'événement**, événement en lecture seule, événement remplacé, aucune entreprise.
8. **Messages de liste vide** : le bon texte selon le filtre et la recherche.
9. **Accessibilité** : clavier seul, focus après un clic, une confirmation ou une ligne qui disparaît, nom et état des boutons, contraste, zone à toucher sur téléphone.
10. **Rien de cassé dans T-69** : file des envois, annonces, focus, changement de compte.
11. **Tests qui passeraient sans la protection qu'ils vérifient.**
12. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors de ces points.

## 3. Contrôles

Dans `frontend/` : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Aucun fichier backend modifié : pas de suite backend. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Revue du code T-70 — conventions, filtre Signées / Non signées`. En-tête (date, branche, base) ; constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; critères d'acceptation non couverts ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
