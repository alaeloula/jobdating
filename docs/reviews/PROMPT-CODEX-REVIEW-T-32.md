# Prompt de revue Codex — code de T-32 (JD-29) : compléter, modifier, annuler un passage

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-32. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-32-modifier.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` et n'y lance aucune migration. Tests backend uniquement sur la base de test, **une seule suite à la fois**.

## 1. Ce qui est à revoir

- Branche `feature/T-32-modifier`, base `develop` (`31c7a5c`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-32.md` (**v1.2**, décisions 1 à 8), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-32), revues du plan `docs/reviews/REVIEW-PLAN-T-32.md` et `CONTRE-REVUE-PLAN-T-32.md`. CDC : ENT-06, RG-EVA-05, 06, 09, 10, RG-PAS-10, 12, PC-41. Maquette : `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-06-modifier-evaluation.png`.
- Backend : `app/Services/Evaluations/EvaluationService.php` (retrait du refus `evaluation_locked`) ; tests `tests/Feature/Evaluations/EvaluationTest.php`, `EvaluationConcurrencyTest.php`.
- Frontend : `src/companies/useEvaluationAutosave.ts` (`flush` rend une issue `FlushResult`, option `strict`, copie synchrone des refus), `src/pages/CompanyInterviewPage.tsx` (modes, « Enregistrer les modifications », raison de fermeture et avertissement de relecture gardés à part), `src/companies/InterviewAction.tsx` (4 libellés), `src/companies/ui.tsx` (icône) ; tests `src/companies/evaluation.test.tsx`, `interview.test.tsx`.

## 2. Points à vérifier

1. **Conformité au plan v1.2** : seule l'évaluation change sur un passage « Évalué » (statut, heures, apprenant, entreprise, événement immuables) ; jour J après le dernier verrou ; journal ; aucun passage créé ; décisions 6 à 8.
2. **Concurrence** : sauvegarde et Terminer dans les deux ordres, sauvegarde et annulation dans les deux ordres ; pertinence des tests à deux connexions.
3. **Barrière de finalisation** : les trois issues (succès, erreur réparable, fermeture définitive) ; mode strict (refus reçu avant le clic, ou lors d'un essai précédent, non corrigé) ; aucune régression de « Terminer » (T-31), qui reste non strict ; aucune navigation avant la confirmation d'une sauvegarde en vol ; caches relus après succès (réouverture) ; confirmation de départ levée seulement après succès.
4. **Messages** : raison de fermeture jamais remplacée par l'échec d'une relecture ou d'une finalisation, aussi pour Terminer ; aucun message de succès trompeur.
5. **Modes de l'écran** : titres, bandeau de la maquette 06, lecture seule après le jour J (message explicite), changement de mode après une relecture (décision 7) sans réinitialiser la saisie ; libellé court « Enregistrer » sous 1280 px (nom accessible complet).
6. **Fiche** : 4 cas du tableau § 3.2, aucune écriture.
7. **Tests qui passeraient sans la protection qu'ils vérifient.**
8. Signale aussi **tout autre défaut évident**, même hors de cette liste, y compris les **enchaînements d'erreur** du frontend.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend (Docker, MySQL de test) : `docker compose run --rm -T php php artisan test tests/Feature/Evaluations tests/Feature/Passages`, puis si possible la suite rapide `--exclude-group=lent` ; PHPStan. Frontend : `npm run lint`, `npx vitest run src/companies`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-32-modifier.md`

Première ligne : `# Revue du code T-32 — Compléter, modifier, annuler un passage`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
