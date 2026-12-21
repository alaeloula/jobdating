# Prompt de contre-revue Codex — plan de T-32 (JD-29), version 1.1

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-32 (version 1.1), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-32.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-32.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-32-modifier` (base `develop`, `31c7a5c`), documents non commités.
- Première revue : `docs/reviews/REVIEW-PLAN-T-32.md` (« Plan validé après corrections mineures », 3 mineurs, 2 questions).
- Décisions **1 à 8 validées** par le responsable technique : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : `backend/app/Services/Evaluations/EvaluationService.php`, `backend/app/Services/Passages/PassageService.php`, `backend/tests/Feature/Evaluations/EvaluationConcurrencyTest.php` ; frontend `src/pages/CompanyInterviewPage.tsx` (finalisation, `write`, confirmation de départ, relectures), `src/companies/useEvaluationAutosave.ts` (`flush`, `onClosed`, `onRejected`), `src/companies/InterviewAction.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 3 constats de la première revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Les 2 questions** : réponses apportées (décisions 6, 7 et 8).
3. **Trois issues de « Enregistrer les modifications »** (§ 3.1) : faisables avec le hook et l'écran existants sans régression de « Terminer » (T-31) ; raison de fermeture conservée après une relecture en échec ; caches et contournement de la confirmation de départ après succès.
4. **Décision 8** (retour direct si rien en attente) : risque de message trompeur, cas d'une sauvegarde encore en vol ou d'une rubrique refusée non corrigée.
5. **Fiche** (§ 3.2) : les 4 cas, aucune écriture.
6. **Tests prévus** (§ 2 et § 3.3) : cas importants encore manquants.
7. Signale aussi **tout autre défaut évident** du plan, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-32.md`

Première ligne : `# Contre-revue du plan T-32 — Compléter, modifier, annuler un passage`.

En-tête (date, version du plan, branche, base) ; tableau de suivi des 3 constats et des 2 questions ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions éventuelles ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
