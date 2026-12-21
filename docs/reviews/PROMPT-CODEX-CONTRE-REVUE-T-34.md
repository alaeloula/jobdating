# Prompt de contre-revue Codex — code de T-34 (JD-31) : test de bout en bout du parcours entreprise sur mobile

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-34, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-34-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas les bases `jobdating` ni `jobdating_test` autrement que par les tests prévus. Tests backend uniquement sur la base de test, **une seule suite à la fois**. Tu peux lancer `npm run e2e` (base `jobdating_e2e` seulement) si **Chromium de Playwright est installé** (`npx playwright install chromium` dans `frontend/` ; sinon le lanceur le signale dès le départ) et si aucune autre exécution n'est en cours.

## 1. Ce qui est à revoir

- Branche `feature/T-34-e2e-mobile`, base `develop` (`d54d709`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Première revue : `docs/reviews/REVIEW-T-34-e2e.md` (« À reprendre » : 1 majeur, 3 mineurs). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-34).
- Fichiers corrigés : `frontend/e2e/run.mjs` (verrou par port 8199, attente bornée, suppression des volumes, vérification de Chromium), `backend/app/Support/E2e/IsolationCheck.php` (toutes les connexions, stockage privé vide), `backend/tests/Unit/E2eIsolationCheckTest.php`, `.gitignore`.

## 2. Points à vérifier

1. **Les 4 constats** : corrigé / partiel / non corrigé. Rejoue tes sondes (course du verrou avec deux processus, connexion secondaire, CV résiduel, suppression de volume en échec, délai HTTP).
2. **Verrou par port** : exclusivité réelle sous Windows et Linux (`exclusive: true`, `127.0.0.1`), libération à l'arrêt brutal, absence de conflit avec un autre programme, message de refus.
3. **Volumes** : seuls les conteneurs du projet `jobdating-e2e` sont retirés ; jamais un volume ou conteneur du développement.
4. **Garde** : chaque connexion contrôlée sans ouverture ; configuration réelle du conteneur toujours acceptée.
5. **Tests qui passeraient sans la protection qu'ils vérifient.**
6. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Unit/E2eIsolationCheckTest.php`, PHPStan. Frontend : `npm run lint`, `npx vitest run`, `npm run build`. Si possible : `npm run e2e` (une fois, seul). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-34-contre-revue.md`

Première ligne : `# Contre-revue du code T-34 — Test de bout en bout du parcours entreprise sur mobile`.

En-tête (date, branche, base) ; tableau de suivi des 4 constats ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
