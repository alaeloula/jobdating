# Prompt de revue Codex — plan de T-30 (JD-27) : démarrer et terminer un entretien

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-30, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-30.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-30.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-30-entretien` (base `develop`, `d48dff7`), documents non commités.
- Code de référence : `backend/app/Contracts/EventUsage.php` (protocole de verrous), `backend/app/Services/Events/NoEventUsage.php`, `EventService.php`, `EventParticipationService.php` (verrous, `lockWritable`, retraits), `backend/app/Services/Companies/CompanyLearnerScope.php`, `backend/app/Models/Learner.php` (`participatingIn`), `backend/app/Http/Resources/CompanyLearnerResource.php` et `CompanyLearnerSheetResource.php`, `backend/app/Enums/Permission.php`, `Role.php`, `AuditAction.php`, `AuditCategory.php`, `backend/routes/api.php`, `backend/tests/Feature/Events/*` ; frontend `src/companies/CompanyLearnerSheet.tsx` (`InterviewAction`), `src/pages/CompanyLearnersPage.tsx`, `src/pages/CompanyLearnerPage.tsx`, `src/companies/api.ts`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : ENT-03 (scénario « déjà évalué », RG-ENT-06), **ENT-04**, **RG-PAS-01 à 12**, RG-STAT-04, matrice des droits, modèle `passages` (8.2, 8.4), PC-03, PC-06, PC-07, PC-42.
2. Maquettes : `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-03-fiche-apprenant.png`, `entreprise-04-fiche-deja-rencontre.png`, `entreprise-05-entretien-en-cours.png`, `entreprise-ordi-03-entretien.png`.
3. `docs/DECISIONS.md` : 23/11 (événement courant seulement), 30/11 (liste et fiche après le jour J).
4. Les **décisions 1 à 7** du plan sont des **propositions** du responsable technique, à confirmer : donne ton avis sur chacune (notamment le jour J seulement, la fenêtre de 10 s, l'annulation possible sur un passage « Évalué », l'écran sans grille avant T-31).

## 3. Points à vérifier en priorité

- **Règles** RG-PAS-01 à 12 : couverture, écarts, cas oubliés (événement terminé, apprenant retiré entre la fiche et le démarrage, entreprise retirée, passage d'une autre entreprise).
- **Concurrence** : respect du protocole d'`EventUsage` (verrou partagé de l'événement, relecture, création) face aux retraits, suppressions, changements de date et archivages de T-14 ; anti-doublon sûr à deux connexions ; ordre des verrous et interblocages.
- **Droits côté serveur** : rôle, permissions (`passages.create`, `passages.cancel`), périmètre (404 identiques), aucune fuite des passages d'une autre entreprise dans la liste et la fiche.
- **Comptage** `EventUsage` : annulés exclus ; effets sur les règles des événements.
- **Journal d'audit** : actions, contenu, aucune donnée d'évaluation.
- **Frontend : enchaînements d'erreur** — démarrage refusé (409, 404), double clic, réponse tardive, perte de réseau, passage annulé ailleurs, retour arrière depuis l'écran d'entretien, état « déjà rencontré » après une annulation ; mobile.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-30.md`

Première ligne : `# Revue du plan T-30 — Démarrer et terminer un entretien`.

En-tête ; références et périmètre ; avis sur les décisions 1 à 7 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
