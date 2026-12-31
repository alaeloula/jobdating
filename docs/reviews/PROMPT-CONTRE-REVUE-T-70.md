# Prompt de contre-revue Codex n° 1 — T-70 (JD-57) : conventions, filtre Signées / Non signées

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue** des corrections de T-70. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-70-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`, ni `C:\Users\Youcode\sauvegarde-docker-2026-12-28` (données réelles). N'interroge pas la base `jobdating` (données réelles). Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). Les cas E-42 à E-46 sont connus et acceptés. Les décisions listées dans `docs/reviews/PROMPT-REVUE-T-70-filtre-conventions.md` restent acceptées.

## 1. Ce qui est à revoir

- Branche `feature/T-70-filtre-conventions`, base `develop` (`d76498f`), **non commitée** : `git diff develop` et fichiers non suivis (ignore `.claude/`, `.vscode/`, `docs/captures/`, `frontend/recette-t*/`, `mysql.session.sql`).
- Première revue : `docs/reviews/REVIEW-T-70-filtre-conventions.md`. Réponse aux constats : dernière entrée de `docs/PROGRESS.md`.
- Écran : `frontend/src/agreements/AgreementList.tsx` (surtout `kept` et `stillKept`), `agreements.test.tsx`, `api.ts`, `frontend/src/pages/AgreementsPage.tsx`.

## 2. Points à vérifier

1. **Constat 1** : une ligne reste gardée seulement tant qu'elle montre le résultat du geste local. Refus puis coche faite ailleurs ; coche défaite puis refaite ailleurs ; même chose pour une décoche dans « Signées » ; réponse perdue puis confirmée, ou jamais confirmée ; message fermé à la main.
2. **Constat 3** : événement A → B → A.
3. **Constat 2** : contraste du nombre actif.
4. **Constat 4** : non corrigé, ajouté à E-45. Vérifie que la description est juste.
5. **Effets de bord de la correction** : boucle d'affichage, ligne qui saute pendant ou juste après un envoi normal, plusieurs envois à la suite, entreprise retirée.
6. **Tests** qui passeraient sans la protection qu'ils vérifient.
7. **Signale aussi tout défaut évident que tu remarques dans les fichiers modifiés, même hors des constats.**

## 3. Contrôles

Dans `frontend/` : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Aucun fichier backend modifié : pas de suite backend. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 1 de T-70 — conventions, filtre Signées / Non signées`. En-tête (date, branche, base) ; état de chaque constat de la première revue ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
