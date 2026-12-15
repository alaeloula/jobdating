# Prompt de revue Codex — plan de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-44, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-44.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-44.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` (points 1 à 11 validés le 14/12, avec leurs précisions) ; branche `feature/T-44-suivi-passages` (base `develop`, `dc20353`), documents non commités.
- Maquette : `docs/reference/PRESENTATION_FONCTIONNELLE_V3.pdf` (« Évolution 3 – Commentaires de l'équipe CME dans le suivi des passages », Figure 7, règles et droits des commentaires, « Reste à préciser »).
- Code de référence : `backend/app/Models/Passage.php`, `Evaluation.php`, `CompanyRecruiter.php`, `Company.php`, `Referentials/OpportunityType.php` ; `backend/app/Services/Stats/StatsFilters.php` et `StatsService.php` (T-60 : filtres, événement courant implicite / choisi) ; outillage d'export de T-61 (`backend/app/Services/Exports/*`, `ExportLog`, `ExportOutdated`) ; `backend/app/Services/AuditLogger.php`, `backend/app/Enums/AuditAction.php`, `Permission.php`, `Role.php`, `database/seeders/RolesAndPermissionsSeeder.php` ; `backend/routes/api.php`, `routes/console.php` ; `frontend/src/pages/StatsPage.tsx` (filtres, volets), `frontend/src/stats/MultiSelect.tsx`, `frontend/src/exports/ExportMenu.tsx`, `frontend/src/layout/AppLayout.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Références

1. `docs/DECISIONS.md` : 16/11 « Suivi des passages (équipe CME) », 16/11 « Rappels J+7, J+30, J+90 », 20/11 « Commentaires de l'équipe CME », 14/12 « Exports (T-61) ».
2. CDC V2 : **5.5** (suivi des passages), **5.6** (RG-FIL-01 à 06), **5.7** (RG-EXP-01 à 06), **4.7** (NOTIF-01 : notifications internes uniquement), matrice des droits, **PC-09** (Direction en lecture seule, export).
3. Décisions du plan 1 à 11 **validées** ; 12 (concurrence du statut), 13 (affichage de l'entretien complémentaire), 14 (choix du jour J) **proposées** : donne ton avis.

## 3. Points à vérifier en priorité

- **Conformité aux décisions des 16/11 et 20/11 et à la V3** : colonnes, volet, statut et type final, passages annulés, historique, commentaires (droits, « corrigé », suppression définitive, journal sans texte), filtres (dont « Avec commentaires »), compteurs, export, lecture par la Direction, jamais par l'entreprise ni l'apprenant.
- **Statut effectif** (décision 4) : une seule définition en SQL pour la liste, les compteurs, les filtres, le bandeau et l'export ? Cas limites : passage annulé puis remis « En cours », type final désactivé, passage sans évaluation.
- **Concurrence et intégrité** : deux membres CME changent le même statut ; commentaire corrigé pendant sa suppression ; contrainte type final / « Concluant » ; l'évaluation de l'entreprise jamais modifiée.
- **Rappels** (décision 7) : jalons à la date de l'événement à l'heure du Maroc, rattrapage sans doublon, bandeau ; la séparation T-44 / T-41 respecte-t-elle CDC 4.7 et la décision du 16/11 ?
- **Droits** : nouvelles permissions et leur déploiement (seeder à relancer sur les bases existantes), Direction en lecture seule, correction / suppression par l'auteur ou un administrateur, aucune fuite vers l'entreprise ou l'apprenant (y compris coordonnées des recruteurs).
- **Export** : même requête et mêmes filtres que l'écran (RG-EXP-01), commentaires, neutralisation, refus 409 de T-61.
- **Frontend** : volet, états d'erreur et réponses tardives, Direction sans action, 375 px.
- **Tests** : couverture et sensibilité (passeraient-ils sans la protection visée ?).
- Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-44.md`

Première ligne : `# Revue du plan T-44 — Suivi des passages par l'équipe CME`.

En-tête ; références et périmètre ; avis sur les décisions 12, 13 et 14 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
