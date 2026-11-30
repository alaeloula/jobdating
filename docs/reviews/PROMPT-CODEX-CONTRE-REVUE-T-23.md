# Prompt de contre-revue Codex — code de T-23 (JD-25) : liste des apprenants côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-23-apprenants-entreprise.md` (« À fusionner après corrections mineures » : 3 mineurs). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-23-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois.

## 1. Périmètre

- Branche `feature/T-23-apprenants-entreprise`, base `develop` (`51ae72d`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/PROGRESS.md`, paragraphe « Revue du code T-23 par Codex… » ; plan `docs/tasks/PLAN-T-23.md` v1.1 (décisions 1 à 8, à ne pas remettre en cause). Seul le frontend a changé depuis ta revue.

## 2. Ce qu'il faut vérifier

**A. Rejouer tes constats** avec les mêmes scénarios : corrigé / partiel / non corrigé.

| # | Correction annoncée | Fichiers et tests |
|---|---|---|
| 1 | L'événement connu ne change qu'à partir d'une réponse réussie et à jour (`status === 'success'`, sans relecture en cours ni données de remplacement) ; retour en page 1 durable ; « Réessayer » relit seulement la page 1 | `src/pages/CompanyLearnersPage.tsx` (bloc `fresh`) ; test « revue constat 1 » (appels exacts `['', '?page=2', '']` puis `''` après Réessayer, jamais les lignes de l'ancien événement) |
| 2 | Page hors limites → dernière page valide ; « Aucun résultat » seulement si le total est nul ; navigation affichée si la page courante dépasse 1 | même fichier ; test « revue constat 2 » (51 → 49 inscrits) |
| 3 | « Mise à jour… » pour toute relecture d'une liste déjà visible, même clé comprise | même fichier (`updating`) ; test « revue constat 3 » (relecture par invalidation) |

**B. Effets de bord** : boucle possible entre les deux corrections (événement changé ET page hors limites dans la même réponse) ; total nul sur une page > 1 ; erreur pendant la relecture d'une page hors limites ; « Chargement… » ou message d'erreur qui resteraient affichés à tort ; mises à jour d'état pendant le rendu (pas de boucle de rendu) ; réponses tardives de la recherche toujours ignorées.

**C.** Signale aussi tout défaut évident dans les fichiers modifiés, même hors de cette liste. Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Tu peux relancer `src/companies` et `src/layout` (et, seul sur la base de test, `tests/Feature/Companies/CompanyLearnersTest.php`). Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 4. Format du rapport

Première ligne : `# Contre-revue du code T-23 — Liste des apprenants côté entreprise`. Puis : en-tête (date, branche), tableau des constats rejoués, effets de bord, nouveaux constats éventuels (gravité, fichier et ligne, scénario, correctif minimal, rare ou non), validation et limites, **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
