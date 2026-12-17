# Prompt de revue Codex — plan de T-65 (JD-52) : opportunité à choix unique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-65, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-65.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-65.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` (11 points validés le 16/12, avec la précision du point 3) ; branche `feature/T-65-opportunite-unique` (base `develop`, `3b8b2b2`), documents non commités (`DECISIONS.md` et `BACKLOG.md` modifiés le 16/12).
- Code de référence :
  - données : `backend/database/migrations/2026_11_16_170000_create_referentials_tables.php`, `2026_12_04_100000_create_evaluations_tables.php`, `database/seeders/ReferentialsSeeder.php` ;
  - évaluation : `app/Models/Evaluation.php`, `Models/Referentials/OpportunityType.php`, `Services/Evaluations/EvaluationService.php`, `EvaluationLabels.php`, `Http/Controllers/MyEvaluationController.php`, `Http/Resources/EvaluationResource.php` ;
  - lecture : `Http/Resources/MyPassageRowResource.php`, `Services/Passages/CompanyPassageList.php`, `Services/FollowUps/FollowUpService.php`, `FollowUpStatusService.php` ;
  - statistiques et exports : `Services/Stats/StatsService.php`, `StatsFilters.php`, `Services/Exports/StatsExport.php`, `CompanyPassagesExport.php`, `FollowUpExport.php`, `tests/Fixtures/StatsReference.php` ;
  - écran : `frontend/src/companies/EvaluationGrid.tsx`, `useEvaluationAutosave.ts`, `evaluationApi.ts`, `myPassagesApi.ts`, `frontend/src/pages/CompanyPassagesPage.tsx`, `FollowUpsPage.tsx`, `StatsPage.tsx`, `frontend/src/stats/*`, `frontend/e2e/parcours-entreprise.spec.ts`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Références

1. `docs/DECISIONS.md` : **16/12 « Opportunité : un seul choix »** ; 16/11 « Référentiels » (aucune valeur supprimée) ; 04/12 « Grille d'évaluation : effets automatiques » (T-31) ; 15/12 « Suivi des passages (T-44) ».
2. CDC V2 : **ENT-05** rubrique 2 (choix multiple — remplacé par la décision du 16/12), **RG-EVA-02**, **RG-EVA-07**, **RG-EVA-08**, ADM-09, modèle 8.2, statistiques (répartition des opportunités), PC-23.
3. `docs/ERREURS_A_CORRIGER.md` : cas E-01 à E-12 connus et acceptés.

## 3. Points à vérifier en priorité

- **Conformité à la décision du 16/12** : un seul choix parmi trois, texte « Autre » facultatif (150 caractères) vidé au changement, Alternance et Freelance désactivées, type final du suivi limité aux valeurs actives.
- **Migration** : reprise sûre (une opportunité gardée, ordre `position` puis `id`), suppression de la table, désactivation ciblée par clé, `down()`, comportement sur une base neuve (seeder) et sur une base existante (aucune réactivation).
- **Règles d'écriture** : ordre des effets automatiques, refus 422 sans écriture, opportunité désactivée (nouvelle refusée, ancienne gardée), empreinte et renvoi du `save_id`, journal d'audit.
- **Sauvegarde automatique** (`useEvaluationAutosave.ts`) — partie la plus sensible : le groupe `outcome` / `opportunity_id` / `opportunity_other` fusionné comme un tout, le délai du texte « Autre » calé sur le commentaire, une réponse tardive qui n'écrase pas une saisie plus récente, le départ de la page avec un texte en attente.
- **Lecture et statistiques** : un seul libellé « Autre : texte » partout (« Mes passages », fiche du suivi, exports) ; répartition et filtre des statistiques ; aucune fuite vers l'apprenant.
- **Contrat d'API modifié** (`opportunity_ids` → `opportunity_id`) : risque d'une page ouverte avant la mise à jour.
- **Tests** : couverture et sensibilité (passeraient-ils sans la protection visée ?), dont l'e2e.
- Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-65.md`

Première ligne : `# Revue du plan T-65 — Opportunité à choix unique`.

En-tête ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
