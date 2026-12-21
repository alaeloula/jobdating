# Prompt de contre-revue Codex — code de T-30 (JD-27) : démarrer et terminer un entretien

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-30, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-30-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-30-entretien`, base `develop` (`d48dff7`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Première revue : `docs/reviews/REVIEW-T-30-entretien.md` (« À fusionner après corrections mineures » : 3 mineurs, 1 suggestion). Corrections décrites dans `docs/PROGRESS.md` (entrée T-30, paragraphe « Revue du code T-30 »).
- Fichiers corrigés : `frontend/src/companies/InterviewAction.tsx`, `frontend/src/pages/CompanyInterviewPage.tsx`, `frontend/src/companies/interview.test.tsx`, `backend/tests/Feature/Passages/PassageConcurrencyTest.php` (4 tests ajoutés), `backend/tests/Feature/Accounts/StaffAccountTest.php` (hors tâche).

## 2. Points à vérifier

1. **Chaque constat de la première revue** : corrigé / partiel / non corrigé, avec preuve (fichier, ligne, test).
2. **Nouveaux défauts introduits par les corrections** : barre d'action quand la fiche est en erreur (fenêtre ordinateur, page mobile, retour à la liste) ; vérification après un Terminer / Annuler incertain (commandes bloquées, message, relecture en échec, démontage pendant la relecture, 404 pendant la relecture).
3. **Tests ajoutés** : passeraient-ils sans la protection qu'ils vérifient ? Les 4 nouveaux tests de concurrence observent-ils une vraie attente et le bon résultat ?
4. Signale aussi **tout autre défaut évident**, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend (Docker, MySQL de test) : `docker compose run --rm -T php php artisan test tests/Feature/Passages`, puis si possible la suite rapide `--exclude-group=lent` ; PHPStan. Frontend : `npm run lint`, `npx vitest run src/companies`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-30-contre-revue.md`

Première ligne : `# Contre-revue du code T-30 — Démarrer et terminer un entretien`.

En-tête (date, branche, base) ; tableau de suivi des constats de la première revue ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
