# Prompt de contre-revue Codex — code de T-32 (JD-29) : compléter, modifier, annuler un passage

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-32, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-32-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-32-modifier`, base `develop` (`31c7a5c`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Première revue : `docs/reviews/REVIEW-T-32-modifier.md` (« À reprendre » : 1 majeur, 1 mineur). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-32).
- Fichiers corrigés : `frontend/src/pages/CompanyInterviewPage.tsx` (`write` avec `prepareReread`, mise à jour du cache dans `onSaved`, reprise unique de la première lecture après une ouverture depuis le cache), `frontend/src/companies/useEvaluationAutosave.ts` (`snapshot` exposé), `frontend/src/companies/evaluation.test.tsx`.
- Référence : `docs/tasks/PLAN-T-32.md` (v1.2), décisions 1 à 8 ; DECISIONS du 04/12.

## 2. Points à vérifier

1. **Les 2 constats** : corrigé / partiel / non corrigé. Rejoue tes 4 sondes et l'essai de sensibilité (clé selon le statut).
2. **Reprise des relectures** : instantané pris au bon moment, aucune saisie plus récente, en attente, en vol ou en frappe écrasée ; couples parent / dépendance ; aucune relecture passive (CV) qui touche la grille en dehors de la première lecture après une ouverture depuis le cache.
3. **Cache** : mise à jour par `onSaved` sans régression (carnet des libellés, recruteur affiché, ordre des réponses, lectures passives ultérieures).
4. **Première lecture après ouverture depuis le cache** : cas d'une lecture en échec, d'une sauvegarde confirmée avant la réponse, d'un démontage.
5. **Tests qui passeraient sans la protection qu'ils vérifient.**
6. Signale aussi **tout autre défaut évident**, même hors des constats, y compris les **enchaînements d'erreur** du frontend.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend : `npm run lint`, `npx vitest run src/companies` (si des délais sont dépassés sous charge, relance avec `--maxWorkers=1` et indique les deux résultats), `npm run build`. Backend inchangé depuis la première revue : tests backend facultatifs. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-32-contre-revue.md`

Première ligne : `# Contre-revue du code T-32 — Compléter, modifier, annuler un passage`.

En-tête (date, branche, base) ; tableau de suivi des 2 constats ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
