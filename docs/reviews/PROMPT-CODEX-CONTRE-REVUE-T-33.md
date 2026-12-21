# Prompt de contre-revue Codex — code de T-33 (JD-30) : tableau de bord entreprise et « Mes passages »

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-33, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-33-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-33-mes-passages`, base `develop` (`8834ac5`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Première revue : `docs/reviews/REVIEW-T-33-mes-passages.md` (« À fusionner après corrections mineures » : 3 mineurs, 1 suggestion). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-33).
- Fichiers corrigés : `frontend/src/pages/CompanyPassagesPage.tsx` (`isPlaceholderData`), `src/layout/AppLayout.tsx` (pastille), `src/companies/CompanyDay.tsx` (`PassagesReminder`), `src/companies/usePassageNotice.ts`, `src/companies/PassageNotice.tsx`, `src/pages/CompanyHomePage.tsx`, `src/pages/CompanyLearnersPage.tsx`, `src/companies/passages.test.tsx`.

## 2. Points à vérifier

1. **Les 3 constats et la suggestion** : corrigé / partiel / non corrigé. Rejoue tes 4 sondes et l'essai de sensibilité sur l'invalidation de la liste.
2. **Chargement d'un filtre** : aucune ligne, aucun compteur, aucun nombre d'onglet de l'ancien filtre ; pas de régression au premier chargement, à l'erreur, ni à « Effacer les filtres ».
3. **Résumé en échec** : pastille et rappel masqués, accueil inchangé (avertissement sur les derniers chiffres), reprise après succès.
4. **Message de retour** : affiché une fois sur les trois écrans, retiré de l'historique, sans régression sur « Apprenants » (T-30).
5. **Tests qui passeraient sans la protection qu'ils vérifient.**
6. Signale aussi **tout autre défaut évident**, y compris les **enchaînements d'erreur** du frontend.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend : `npm run lint`, `npx vitest run src/companies src/layout src/events` (si des délais sont dépassés sous charge, relance avec `--maxWorkers=1` et indique les deux résultats), `npm run build`. Backend inchangé depuis la première revue : tests backend facultatifs. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-33-contre-revue.md`

Première ligne : `# Contre-revue du code T-33 — Tableau de bord entreprise et « Mes passages »`.

En-tête (date, branche, base) ; tableau de suivi des 3 constats et de la suggestion ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
