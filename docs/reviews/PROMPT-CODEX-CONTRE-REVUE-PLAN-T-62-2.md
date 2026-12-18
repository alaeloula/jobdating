# Prompt de contre-revue Codex n° 2 — plan de T-62 (JD-42) : espace Direction et actualisation automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du plan** de T-62, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-62-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-62.md` **v1.2** (corrigé après ta contre-revue `docs/reviews/CONTRE-REVUE-PLAN-T-62.md`, « Plan à revoir ») ; revue initiale `docs/reviews/REVIEW-PLAN-T-62.md` ; `docs/tasks/CURRENT_TASK.md`. Branche `feature/T-62-direction` (base `develop`, `e309979`), documents non commités.
- Correspondance des nouveaux constats : 1 → § 3.1 (numéro de session, signal d'annulation) ; 2 → § 3.6 (relecture automatique de la fiche à part, brouillons tenus par `Comments`) ; 3 → § 3.2 (`retry` désactivé, 401 / 403 lus sur le résultat) ; 4 → § 3.4 (relecture des événements en repli, numéro de cycle) ; 5 → § 3.1 (tests séparés).
- Code de référence utile : `frontend/src/lib/api.ts`, `auth/session.ts`, `auth/guards.tsx`, `auth/queries.ts`, `followups/api.ts`, `pages/FollowUpsPage.tsx`, `stats/statsApi.ts`, `App.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Les 5 constats de la contre-revue** et les **4 constats partiels** de la revue (1, 2, 3, 5) : corrigé / partiel / non corrigé, avec la section du plan.
2. **Numéro de session** : une réponse d'une session précédente peut-elle encore déclencher une déconnexion, une redirection ou une écriture dans le cache ? Effet de l'erreur `stale_session` sur les écrans qui affichent les erreurs (aucun faux message ?).
3. **Relecture automatique de la fiche à part** : conditions d'application (édition commencée, autre lecture arrivée, autre fiche ouverte) ; risque d'écraser une donnée plus récente ou de laisser une fiche périmée sans le signaler.
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**, y compris hors des constats.

Indique pour chaque nouveau constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-62-2.md`

Première ligne : `# Contre-revue n° 2 du plan T-62 — Espace Direction et actualisation automatique`.

En-tête ; tableau des constats suivis (corrigé / partiel / non corrigé, section) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
