# Prompt de vérification Codex — code de T-31 (JD-28), seconde vérification

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais une **vérification courte** du code de T-31 après la contre-revue. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/VERIF-T-31-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-31-evaluation`, base `develop` (`ba6f769`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Ta vérification précédente : `docs/reviews/VERIF-T-31.md` (« À reprendre » : relectures du CV sans protection de version). Corrections : `docs/PROGRESS.md`, entrée T-31, paragraphe « Vérification du code T-31 ».
- Fichiers : `frontend/src/companies/useEvaluationAutosave.ts` (`Versions`, `onRejected` / `onClosed` avec instantané, `reconcile(evaluation, since)`), `frontend/src/pages/CompanyInterviewPage.tsx` (`reread`, `unverified`, suppression de la réconciliation à chaque relecture), `frontend/src/companies/evaluation.test.tsx`. Backend inchangé.

## 2. Points à vérifier

1. **Le constat résiduel** : corrigé / partiel / non corrigé ; rejoue tes deux sondes (relecture du CV retardée, avec et sans refus préalable).
2. **Nouveaux défauts** : relectures demandées qui se croisent (deux refus rapprochés), relecture qui échoue (grille gardée, message), relance « Réessayer » de l'écran « non chargé » limitée au cas T-30, libellés des choix déjà sauvegardés (`saved`) après une relecture du CV.
3. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

`npm run lint`, `npx vitest run src/companies`, `npm run build` ; backend : aucun test backend requis (backend inchangé). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/VERIF-T-31-2.md`

Première ligne : `# Vérification du code T-31 — seconde vérification`.

En-tête (date, branche, base) ; tableau de suivi des 2 constats ; nouveaux constats éventuels (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
