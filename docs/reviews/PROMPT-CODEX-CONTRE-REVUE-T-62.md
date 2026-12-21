# Prompt de contre-revue Codex — code de T-62 (JD-42) : espace Direction et actualisation automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-62, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-62-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue (décision de l'utilisateur du 16/12)** : c'est la **1re des 2 contre-revues au plus**. Pour chaque nouveau constat, indique s'il est **rare et sans impact** sur les tâches suivantes (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données, aux écritures ou aux droits** (à corriger). Les cas **E-01 à E-17** sont connus et acceptés. La fiche du suivi ouverte n'est pas relue automatiquement (décision acceptée).

## 1. Ce qui est à revoir

- Branche `feature/T-62-direction`, base `develop` (`e309979`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-t62/`.
- Première revue : `docs/reviews/REVIEW-T-62-direction.md` (« À reprendre » : 1 bloquant, 4 majeurs, 1 mineur). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-62, « Revue du code (17/12) »).
- Fichiers corrigés :
  - constat 1 : `frontend/src/lib/api.ts` (`apiRequest` : numéro vérifié juste avant l'envoi) ; tests `frontend/src/lib/session.test.ts` (jeton CSRF retenu, relance 419) ;
  - constat 2 : `frontend/src/pages/FollowUpsPage.tsx` (`StatusEditor.save`, `Comments.add`, `CommentItem.run` : numéro au départ, fin silencieuse) ;
  - constat 3 : `frontend/src/followups/api.ts` (`useFollowUpDetail` : `retry: false`, `refetchOnReconnect: false`) ;
  - constats 4 à 6 : `frontend/src/pages/DashboardPage.tsx` (étapes du repli lancées par le cycle via `fetchQuery`, état `Fallback`, `stepFailed`, lien vers l'événement affiché) ; tests `frontend/src/stats/stats.test.tsx` (bloc « Tableau de bord (T-62) ») et `frontend/src/followups/followups.test.tsx` (bloc « actualisation automatique du suivi »).

## 2. Points à vérifier

1. **Les 6 constats** : corrigé / partiel / non corrigé. Rejoue tes sondes (jeton CSRF retenu pendant un changement de session, relance 419 ; ancienne opération du suivi ; reconnexion avec un brouillon et une fiche en 404 ; bascules du tableau de bord onglet caché ; catalogue en 503 puis vide ; changement de courant avant le clic sur le lien).
2. **Tableau de bord réécrit** : ouverture sans courant, bascule courant ↔ repli, panne de la requête par défaut, « Réessayer », démontage pendant un cycle ; aucune requête hors du contrôle commun ; cohérence libellé / chiffres / heure / lien.
3. **Fins d'opération silencieuses** : une erreur réelle de la session courante est-elle toujours affichée et suivie de sa relecture ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Contrôles

Backend (code serveur inchangé depuis ta revue ; à relancer seulement si utile) : `docker compose run --rm -T php php artisan test tests/Feature/Stats tests/Feature/Companies tests/Feature/Exports tests/Feature/Authorization`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-62-contre-revue.md`

Première ligne : `# Contre-revue du code T-62 — Espace Direction et actualisation automatique`.

En-tête (date, branche, base) ; tableau des 6 constats (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
