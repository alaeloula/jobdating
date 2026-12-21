# Prompt de revue Codex — code de T-24 (JD-26) : fiche apprenant côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-24. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-24-fiche-apprenant.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. PDF fictifs uniquement (`backend/tests/Support/FakePdf.php`).

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois. Commande : `docker compose run --rm -T php php artisan test <chemin>`.

## 1. Ce qui est à revoir

- Branche `feature/T-24-fiche-apprenant-entreprise`, base `develop` (`0f0295c`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-24.md` **v1.1** (décisions 1 à 6), `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (lignes du 30/11), `docs/PROGRESS.md` (entrée T-24), CDC ENT-03 (RG-CV-01 à 04), RG-ENT-01, PC-15, UX-09 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-03-fiche-apprenant.png` et `entreprise-ordi-02-apprenants-fiche.png`.

Fichiers principaux : backend `app/Services/Companies/CompanyLearnerScope.php`, `CompanyLearnerDirectory.php`, `app/Services/Cv/CvAccess.php`, `app/Http/Controllers/CompanyLearnerController.php` (`show`), `CvConsultationController.php` (`companyLink`, journal), `app/Http/Resources/CompanyLearnerSheetResource.php`, `routes/api.php` ; tests `tests/Feature/Companies/CompanyLearnerSheetTest.php` ; frontend `src/lib/modalLayers.ts`, `src/cv/CvViewer.tsx`, `src/cv/pdf.ts`, `src/companies/CompanyLearnerSheet.tsx`, `CompanyLearnerDialog.tsx`, `learnersApi.ts`, `src/pages/CompanyLearnersPage.tsx`, `CompanyLearnerPage.tsx`, `src/AppRoutes.tsx`, tests `src/companies/sheet.test.tsx`, `learners.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Décisions 1 à 6 du plan v1.1 (fiche et CV après le jour J comme la liste ; fenêtre modale sur ordinateur ; « Démarrer l'entretien » désactivé ; compétences affichées ; même 404 ; entreprise dans le journal). Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Droits côté serveur** : `CompanyLearnerScope` et `CvAccess` (émission du lien ET service du fichier) ; même 404 (inexistant / hors périmètre, avec ou sans CV) ; entreprise sans fiche ; perte du périmètre après l'émission ; routes du personnel fermées ; aucune régression pour le personnel et « Mon CV ».
- **Données exposées** : liste blanche de la fiche ; compétences inactives ; aucune donnée d'évaluation, CNIE, téléphone, chemin, empreinte.
- **Journal** (RG-CV-02) : une ligne par service réussi, entreprise correcte, aucune ligne à l'émission ni sur échec ; panne du journal → pas d'envoi.
- **Liste T-23** : comportement inchangé (clés, nombre de requêtes, pagination, changement d'événement) malgré l'état dans l'adresse et les lignes cliquables.
- **Frontend : couches modales** — pile, Échap (couche du dessus seulement), Tab, `inert` restauré exactement, focus rendu, démontage pendant le plein écran, StrictMode ; `CvViewer` seul (personnel, « Mon CV ») inchangé.
- **Frontend : enchaînements d'erreur** — chargement, erreur et Réessayer, 404 (y compris à la relecture), CV absent, CV remplacé pendant l'ouverture, lien expiré, 401 ; page mobile (Retour, arrivée directe, état de la liste conservé) ; une seule présentation montée.
- **Accessibilité** (UX-09) : nom de la fenêtre, bouton désactivé expliqué, libellés des lignes.
- **Tests** : cas importants manquants ; tests qui resteraient verts malgré un défaut.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Contrôles

Tu peux relancer, **seul sur la base de test**, `tests/Feature/Companies` et `tests/Feature/Cv/CvConsultationTest.php`, ainsi que `src/companies`, `src/cv` et `src/layout`. Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 5. Format du rapport `docs/reviews/REVIEW-T-24-fiche-apprenant.md`

Première ligne : `# Revue du code T-24 — Fiche apprenant côté entreprise`.

En-tête (date, branche, base) ; périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, scénario reproductible, correctif minimal, rare ou non) ; points vérifiés sans remarque ; validation et limites ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
