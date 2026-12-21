# Prompt de vérification Codex — code de T-31 (JD-28), après la contre-revue

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais une **vérification courte** du code de T-31 après la contre-revue. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/VERIF-T-31.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-31-evaluation`, base `develop` (`ba6f769`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Contre-revue : `docs/reviews/REVIEW-T-31-contre-revue.md` (« À reprendre » : 1 majeur, 1 mineur). Corrections : `docs/PROGRESS.md`, entrée T-31, paragraphe « Contre-revue du code T-31 » ; `docs/ERREURS_A_CORRIGER.md` (E-07).
- Fichiers : `frontend/src/companies/useEvaluationAutosave.ts` (`rereadFrom`, `reconcile`), `frontend/src/pages/CompanyInterviewPage.tsx` (`LeaveDialog`), `frontend/src/companies/evaluation.test.tsx`, `backend/tests/Feature/Evaluations/EvaluationTest.php` (libellés).

## 2. Points à vérifier

1. **Les 2 constats de la contre-revue** : corrigé / partiel / non corrigé, avec preuve. Tu peux rejouer tes sondes (hors dépôt), en particulier : relecture retardée → nouveau choix confirmé → ancienne réponse ; plein écran fictif + confirmation → Échap.
2. **Nouveaux défauts introduits** : instantané de relecture (plusieurs relectures successives, relecture sans instantané au montage, fermeture), copie du serveur partielle, pile des couches (retrait au démontage, ordre des écouteurs).
3. **E-07** : la note est-elle exacte et suffisante pour un report à T-49 ?
4. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

`npm run lint`, `npx vitest run src/companies`, `npm run build` ; backend : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations/EvaluationTest.php`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/VERIF-T-31.md`

Première ligne : `# Vérification du code T-31 — après la contre-revue`.

En-tête (date, branche, base) ; tableau de suivi des 2 constats ; nouveaux constats éventuels (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
