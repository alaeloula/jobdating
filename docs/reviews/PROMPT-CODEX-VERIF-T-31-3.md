# Prompt de vérification Codex — code de T-31 (JD-28), troisième vérification

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais une **vérification courte** du code de T-31 après la contre-revue. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/VERIF-T-31-3.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-31-evaluation`, base `develop` (`ba6f769`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Ta vérification précédente : `docs/reviews/VERIF-T-31-2.md` (« À reprendre » : choix en file au lancement d'une relecture ; libellé d'une valeur désactivée perdu). Corrections : `docs/PROGRESS.md`, entrée T-31, paragraphe « Seconde vérification du code T-31 ».
- Fichiers : `frontend/src/companies/useEvaluationAutosave.ts` (`snapshot`), `frontend/src/companies/evaluationApi.ts` (`mergeLabels`, `SavedLabels`), `frontend/src/pages/CompanyInterviewPage.tsx` (carnet `labels`), `frontend/src/companies/EvaluationGrid.tsx`, `frontend/src/companies/evaluation.test.tsx`. Backend inchangé.

## 2. Points à vérifier

1. **Les 2 constats** : corrigé / partiel / non corrigé ; rejoue tes sondes.
2. **Nouveaux défauts** : rubrique protégée qui ne reprendrait jamais un état relu légitime (rubrique refusée, rubrique libre) ; carnet des libellés (mise à jour d'un libellé renommé, état actif, mémoire) ; récapitulatif.
3. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

`npm run lint`, `npx vitest run src/companies`, `npm run build` ; backend : aucun test backend requis (backend inchangé). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/VERIF-T-31-3.md`

Première ligne : `# Vérification du code T-31 — troisième vérification`.

En-tête (date, branche, base) ; tableau de suivi des 2 constats ; nouveaux constats éventuels (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
