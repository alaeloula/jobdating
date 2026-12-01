# Prompt de contre-revue Codex — code de T-45 (JD-45) : suggestions d'entreprises aux apprenants

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-45-suggestions.md` (« À fusionner après corrections mineures » : 2 mineurs, 1 suggestion). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-45-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois.

## 1. Périmètre

- Branche `feature/T-45-suggestions-entreprises`, base `develop` (`d2ac441`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/PROGRESS.md`, entrée T-45, paragraphe « Revue du code T-45 par Codex… » ; plan `docs/tasks/PLAN-T-45.md` v1.1 (décisions 1 à 5, à ne pas remettre en cause).

## 2. Ce qu'il faut vérifier

**A. Rejouer tes constats** avec les mêmes scénarios : corrigé / partiel / non corrigé.

| # | Correction annoncée | Fichiers et tests |
|---|---|---|
| 1 | Actualisation en erreur avec données conservées : avertissement « dernières informations connues » et Réessayer ; message d'erreur complet seulement sans données | `frontend/src/pages/LearnerDayPage.tsx` ; test « revue constat 1 » de `src/events/suggestions.test.tsx` |
| 2 | Nom, emplacement et raison bornés à la carte, coupure des mots longs | même fichier (`min-w-0`, `max-w-full`, `[overflow-wrap:anywhere]`) ; mesures navigateur communiquées dans PROGRESS |
| 3 | Plafond de quatre requêtes pour le calcul ; plan § 6 aligné | `tests/Feature/Events/LearnerSuggestionsTest.php` (`test_calcul_des_suggestions_quatre_requetes_au_plus`) ; `docs/tasks/PLAN-T-45.md` |

**B. Effets de bord** : avertissement qui disparaît après une actualisation réussie ; « Aucun événement » et événement sans entreprise inchangés ; lecteur d'écran (deux `role="alert"` simultanés impossibles ?) ; cartes non suggérées et suggérées à 375 px avec plusieurs raisons ; le test du plafond ne précharge rien d'artificiel.

**C.** Signale aussi tout défaut évident dans les fichiers modifiés, même hors de cette liste. Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Tu peux relancer `src/events` et, seul sur la base de test, `tests/Feature/Events`. Une recette navigateur isolée avec données fictives est bienvenue pour le constat 2. Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 4. Format du rapport

Première ligne : `# Contre-revue du code T-45 — Suggestions d'entreprises aux apprenants`. Puis : en-tête (date, branche), tableau des constats rejoués, effets de bord, nouveaux constats éventuels (gravité, fichier et ligne, scénario, correctif minimal, rare ou non), validation et limites, **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
