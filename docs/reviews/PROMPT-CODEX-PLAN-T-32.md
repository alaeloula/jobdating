# Prompt de revue Codex — plan de T-32 (JD-29) : compléter, modifier, annuler un passage

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-32, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-32.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-32.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-32-modifier` (base `develop`, `31c7a5c`), documents non commités.
- Code de référence : `backend/app/Services/Evaluations/EvaluationService.php` (refus `evaluation_locked`, verrous, jour J), `backend/app/Services/Passages/PassageService.php` (`finish`, `cancel`), `frontend/src/pages/CompanyInterviewPage.tsx` (modes, finalisation, confirmation de départ), `frontend/src/companies/useEvaluationAutosave.ts`, `frontend/src/companies/InterviewAction.tsx` (fiche : « Reprendre »).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : **ENT-06** (scénarios compléter / modifier / annuler, RG-EVA-05, 06, 09, 10, critères d'acceptation), RG-PAS-07, 10, 12, PC-06, **PC-41**.
2. Maquette : `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-06-modifier-evaluation.png`.
3. `docs/DECISIONS.md` : 03/12 (T-30), 04/12 (T-31).
4. Décisions **1 à 5** du plan : **validées** (ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique). Décisions **6 et 7** : **proposées**, donne ton avis. La décision 1 tranche un écart entre le CDC (« Enregistrer les modifications valide ») et la maquette (sauvegarde automatique) : vérifie qu'elle est cohérente avec les deux.

## 3. Points à vérifier en priorité

- **Règles** ENT-06 et PC-41 : couverture, écarts, cas oubliés (passage terminé ailleurs pendant une modification, annulation pendant une modification, fin du jour J pendant une modification).
- **Serveur** : suppression du refus `evaluation_locked` ; aucun champ autre que l'évaluation modifiable ; journal (RG-EVA-06) ; concurrence avec `finish` et `cancel`.
- **Frontend** : modes de l'écran, finalisation sans `finish`, confirmation de départ, réconciliation (T-31) réutilisée sans régression, fiche (« Compléter », « Modifier l'évaluation », « Voir l'évaluation »), mode lecture après le jour J ; **enchaînements d'erreur**.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-32.md`

Première ligne : `# Revue du plan T-32 — Compléter, modifier, annuler un passage`.

En-tête ; références et périmètre ; avis sur les décisions 6 et 7 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
