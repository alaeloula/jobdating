# Prompt de vérification Codex — code de T-31 (JD-28), quatrième vérification

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais une **vérification courte** du code de T-31 après la contre-revue. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/VERIF-T-31-4.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-31-evaluation`, base `develop` (`ba6f769`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Ta vérification précédente : `docs/reviews/VERIF-T-31-3.md` (« À reprendre » : effacements automatiques d'un choix en file ; libellés des nouveaux choix absents du carnet). Corrections : `docs/PROGRESS.md`, entrée T-31, paragraphe « Troisième vérification du code T-31 ».
- Fichiers : `frontend/src/companies/useEvaluationAutosave.ts` (`snapshot`, `onSaved`), `frontend/src/companies/evaluationApi.ts` (`mergeLabels`), `frontend/src/pages/CompanyInterviewPage.tsx` (carnet nourri par les sauvegardes et les options), `frontend/src/companies/evaluation.test.tsx`. Backend inchangé.

## 2. Points à vérifier

1. **Les 2 constats** : corrigé / partiel / non corrigé ; rejoue tes sondes.
2. **Revue d'ensemble de la réconciliation** : au-delà de ces deux cas, cherche systématiquement s'il reste un chemin par lequel une réponse ancienne (relecture, sauvegarde, options) peut remplacer un choix plus récent ou faire disparaître une valeur choisie. Liste ces chemins une fois pour toutes plutôt qu'un à la fois.
3. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

`npm run lint`, `npx vitest run src/companies`, `npm run build` ; backend : aucun test backend requis (backend inchangé). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/VERIF-T-31-4.md`

Première ligne : `# Vérification du code T-31 — quatrième vérification`.

En-tête (date, branche, base) ; tableau de suivi des 2 constats ; nouveaux constats éventuels (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
