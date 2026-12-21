# Prompt de revue Codex — plan de T-40b (JD-46) : espace apprenant, « Mes passages »

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-40b, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-40b.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-40b.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` (9 points validés le 18/12) ; branche `feature/T-40b-mes-passages` (base `develop`, `7c90c55`), documents non commités.
- Code de référence :
  - passages : `backend/app/Models/Passage.php` (statuts, portée `counted`), `app/Services/Passages/CompanyPassageList.php` (rang des rencontres, T-33), `app/Models/Learner.php` ;
  - espace apprenant (T-40) : `app/Http/Controllers/MyEventController.php`, `app/Services/Events/EventParticipationService.php` (`learnerView`), `routes/api.php` ;
  - écran : `frontend/src/pages/LearnerDayPage.tsx`, `LearnerCompaniesPage.tsx`, `frontend/src/learner/*`, `frontend/src/layout/AppLayout.tsx`, `frontend/src/AppRoutes.tsx`, `frontend/src/lib/api.ts` (numéro de session, T-62).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Références

1. CDC V2 : **APP-02**, APP-00, **RG-EVA-04**, **PC-04 (apprenant)**, **PC-12**, matrice des droits, RG-ACC-01 à 04.
2. `docs/DECISIONS.md` : 01/12 « Espace apprenant (T-40) » (« Rencontrée / Pas encore rencontrée » avec « Mes passages »).
3. `docs/ERREURS_A_CORRIGER.md` : cas E-01 à E-18 connus et acceptés.

## 3. Points à vérifier en priorité

- **Confidentialité** (le point le plus sensible) : aucune donnée d'évaluation, ni directe ni déduite (statut, heure de fin, champ dérivé, nombre…), dans la réponse de l'API ou à l'écran ; isolation entre apprenants ; refus des autres rôles.
- **Règles** : passages annulés, rang « 2e passage », tri, entreprise désactivée, compte apprenant sans fiche, apprenant retiré d'un événement, plusieurs événements.
- **« Rencontrée »** : périmètre (événement courant), passages annulés, cohérence avec « Mes passages ».
- **Écran** : états vide / chargement / erreur, heure du Maroc, navigation et onglet, 375 px.
- **Tests** : couverture et sensibilité (passeraient-ils sans la protection visée ?).
- Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-40b.md`

Première ligne : `# Revue du plan T-40b — Espace apprenant, « Mes passages »`.

En-tête ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
