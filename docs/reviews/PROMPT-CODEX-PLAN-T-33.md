# Prompt de revue Codex — plan de T-33 (JD-30) : tableau de bord entreprise et « Mes passages »

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-33, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-33.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-33.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-33-mes-passages` (base `develop`, `8834ac5`), documents non commités.
- Code de référence : `backend/app/Services/Passages/PassageService.php` (`companyOf`, `isOpen`, `find`), `CompanyMeetings.php` (comptage, rang), `backend/app/Http/Resources/PassageResource.php`, `CompanyLearnerResource.php`, `backend/app/Services/Companies/CompanyLearnerDirectory.php` (état `not_participating`), `backend/routes/api.php` ; frontend `src/pages/CompanyHomePage.tsx`, `CompanyLearnersPage.tsx` (message de retour), `CompanyInterviewPage.tsx` (`listUrl`), `src/companies/passagesApi.ts` (`listUrlFrom`, `invalidateAfterPassage`), `InterviewAction.tsx` (libellés T-32), `src/layout/AppLayout.tsx` (menu entreprise).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : **ENT-01**, **ENT-07** (RG-ENT-07, RG-ENT-08, critères), RG-STAT-01, RG-STAT-02, ENT-06, ENT-09.
2. Maquettes : `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-01-accueil.png`, `entreprise-07-mes-passages.png`, `entreprise-09-apres-evenement.png`, `entreprise-ordi-01-accueil.png`, `entreprise-ordi-04-mes-passages.png`.
3. `docs/DECISIONS.md` : **23/11** (T-14, événement courant seul), 30/11, 03/12, 04/12.
4. Décisions du plan : 1 à 9 **validées** ; deux sous-points **proposés** (pas de recherche par nom, pas de compteur « retenu ») : donne ton avis.

## 3. Points à vérifier en priorité

- **Règles** : couverture d'ENT-01 et ENT-07 (et des critères d'acceptation), écarts avec les maquettes, cohérence avec la décision du 23/11.
- **Comptage** : RG-STAT-01 / 02, mêmes résultats entre liste, vue par apprenant, onglets, résumé, pastille et tableau de bord ; filtre « suite » (`none`) ; rang du passage.
- **Serveur** : périmètre (entreprise, événement courant, annulés exclus), liste blanche, droits, budget de requêtes, `not_participating`, après le jour J.
- **Frontend** : filtres dans l'adresse et retour depuis l'écran d'entretien (`listUrl`), invalidations après démarrage / Terminer / Annuler / sauvegarde, libellés d'action mis en commun avec la fiche, menu et barre du bas sur téléphone, états d'erreur et **enchaînements d'erreur**.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-33.md`

Première ligne : `# Revue du plan T-33 — Tableau de bord entreprise et « Mes passages »`.

En-tête ; références et périmètre ; avis sur les deux sous-points proposés ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
