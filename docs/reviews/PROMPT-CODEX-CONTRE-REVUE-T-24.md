# Prompt de contre-revue Codex — code de T-24 (JD-26) : fiche apprenant côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-24-fiche-apprenant.md` (01/12, « À fusionner après corrections mineures » : 4 mineurs). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-24-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. Données et PDF fictifs uniquement.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois.

## 1. Périmètre

- Branche `feature/T-24-fiche-apprenant-entreprise`, base `develop` (`0f0295c`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/PROGRESS.md`, entrée T-24, paragraphes « Troisièmes retours » et « Revue du code T-24 par Codex… » ; plan `docs/tasks/PLAN-T-24.md` v1.1 (décisions 1 à 6, à ne pas remettre en cause). Seul le frontend a changé depuis ta revue (dont les lignes espacées et la fenêtre sans défilement horizontal, retours fonctionnels du 30/11).

## 2. Ce qu'il faut vérifier

**A. Rejouer tes constats** avec les mêmes scénarios : corrigé / partiel / non corrigé.

| # | Correction annoncée | Fichiers et tests |
|---|---|---|
| 1 | Dernier événement connu porté par l'adresse de la liste (`evt`, jamais envoyé au serveur) ; au retour, un autre événement remet la page 1 | `src/pages/CompanyLearnersPage.tsx` (`fromParams`, `address`, `paging`) ; test « revue constat 1 » de `src/companies/sheet.test.tsx` (vérifie aussi qu'aucun appel ne contient `evt=`) |
| 2 | Adresse enregistrée avec la saisie courante juste avant d'ouvrir la fiche sur mobile (page 1 si la recherche n'était pas lancée) | même fichier (`openSheet`) ; test « revue constat 2 » |
| 3 | 404 : fenêtre fermée sur ordinateur, message au-dessus de la liste avec le focus ; page mobile avec son message | `CompanyLearnerSheet.tsx` (`onGone`), `CompanyLearnerDialog.tsx`, `CompanyLearnersPage.tsx` (`gone`) ; tests « apprenant devenu indisponible » et « revue constat 3 (mobile) » |
| 4 | Tableau seulement à partir de 1 024 px (cartes en dessous), défilement limité au tableau | `CompanyLearnersPage.tsx` (`lg:`, `overflow-x-auto`) ; mesures navigateur communiquées dans PROGRESS |

**B. Effets de bord** : `evt` manipulé à la main dans l'adresse (valeur fausse, autre événement, absent) — jamais d'élargissement du périmètre, au pire un retour en page 1 ; double navigation (remplacement puis ajout) et bouton retour du navigateur ; message « plus disponible » qui disparaît à la prochaine ouverture de fiche ; focus quand la ligne d'origine a disparu ; présentation entre 768 et 1 024 px (cartes, bascule masquée) ; fenêtre de fiche et aperçu du CV sans défilement horizontal de la fenêtre.

**C.** Signale aussi tout défaut évident dans les fichiers modifiés, même hors de cette liste. Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Tu peux relancer `src/companies`, `src/cv`, `src/layout` (et, seul sur la base de test, `tests/Feature/Companies`). Une recette navigateur isolée avec données fictives est bienvenue pour le constat 4 (768, 1 024, 1 280 px). Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 4. Format du rapport

Première ligne : `# Contre-revue du code T-24 — Fiche apprenant côté entreprise`. Puis : en-tête (date, branche), tableau des constats rejoués, effets de bord, nouveaux constats éventuels (gravité, fichier et ligne, scénario, correctif minimal, rare ou non), validation et limites, **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
