# Prompt de revue Codex — code de T-23 (JD-25) : liste des apprenants côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-23. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-23-apprenants-entreprise.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (données réelles) : tests sur `jobdating_test` uniquement.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois. Commande : `docker compose run --rm -T php php artisan test <chemin>`.

## 1. Ce qui est à revoir

- Branche `feature/T-23-apprenants-entreprise`, base `develop` (`51ae72d`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-23.md` **v1.1** (décisions 1 à 8), `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (ligne du 30/11), `docs/PROGRESS.md` (entrée T-23), CDC ENT-02 (RG-ENT-01 à 05), PC-15 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-02-recherche-apprenants.png` et `entreprise-ordi-02-apprenants-fiche.png`.

Fichiers principaux : backend `app/Http/Controllers/CompanyLearnerController.php`, `app/Services/Companies/CompanyLearnerDirectory.php`, `app/Http/Resources/CompanyLearnerResource.php`, `app/Services/Learners/LearnerFilters.php` (« nom prénom »), `routes/api.php` ; tests `tests/Feature/Companies/CompanyLearnersTest.php` ; frontend `src/companies/learnersApi.ts`, `src/pages/CompanyLearnersPage.tsx`, `src/layout/AppLayout.tsx`, `src/layout/icons.tsx`, `src/AppRoutes.tsx`, `src/companies/learners.test.tsx`, `src/layout/navigation.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Décisions 1 à 8 du plan v1.1, dont la **liste ouverte après le jour J** tant que l'événement reste courant (écart avec RG-ENT-01 enregistré le 30/11). Signale seulement un écart du code avec elles ou une conséquence non traitée (par exemple une extension implicite à la fiche ou au CV).

## 3. Points à vérifier en priorité

- **Droits et périmètre côté serveur** : rôle, permission, `session.valid` ; entreprise sans fiche ; non participante ; aucun événement courant ; changement de courant ; paramètres parasites ; apprenants non inscrits, retirés, désactivés, supprimés.
- **Données exposées** : liste blanche réelle de la réponse ; recherche par CNIE ou téléphone impossible ; aucune fuite par les filtres ou les messages d'erreur.
- **Recherche** : accents, majuscules, ordre, e-mail, caractères `%` et `_` ; effet du second `CONCAT` sur la liste CME (non-régression).
- **Performance** : nombre de requêtes de la réponse sérialisée, pagination, tri stable.
- **Frontend : enchaînements d'erreur** — chargement, erreur puis Réessayer (y compris pendant un rechargement), aucun résultat, non participante, réponses tardives pendant la frappe, changement d'événement dans la réponse (pas de lignes d'un autre événement, retour en page 1, pas d'aller-retour entre pages), filtres et pagination, « Mise à jour… ».
- **Accessibilité** (UX-09) : libellés des filtres, compteur annoncé, rien de cliquable trompeur, navigation au clavier.
- **Tests** : cas importants manquants ; tests qui resteraient verts malgré un défaut.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Contrôles

Tu peux relancer, **seul sur la base de test**, `tests/Feature/Companies/CompanyLearnersTest.php`, `tests/Feature/Learners` et `src/companies`, `src/layout`. Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 5. Format du rapport `docs/reviews/REVIEW-T-23-apprenants-entreprise.md`

Première ligne : `# Revue du code T-23 — Liste des apprenants côté entreprise`.

En-tête (date, branche, base) ; périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, scénario reproductible, correctif minimal, rare ou non) ; points vérifiés sans remarque ; validation et limites ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
