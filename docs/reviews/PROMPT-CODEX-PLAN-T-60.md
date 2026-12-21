# Prompt de revue Codex — plan de T-60 (JD-40) : service de statistiques unique et filtres

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-60, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-60.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-60.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-60-statistiques` (base `develop`, `2e1bc95`), documents non commités (`docs/BACKLOG.md` modifié par la replanification du 07/12).
- Code de référence : `backend/app/Models/Passage.php` (`counted`), `Evaluation.php`, `Learner.php` (`participatingIn`), `EventLearner.php` (`removed_at`), `backend/app/Services/Passages/CompanyPassageList.php` (T-33 : comptage, fenêtre), `backend/app/Enums/Permission.php` et `Role.php` (`dashboard.global`, `stats.companies`, `stats.learners`, `evaluations.view`), `backend/routes/api.php`, `frontend/src/layout/AppLayout.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : **5.1** (RG-STAT-01 à 10, exemple de référence), **5.2**, **5.3**, **5.4**, **5.6** (RG-FIL-01 à 06), 5.7 (RG-EXP-01), **5.8**, **11.4**.
2. Maquettes : `C:\Users\Youcode\Desktop\jobdating\maquettes\stats-01-vue-globale.png`, `stats-02-par-entreprise.png`, `stats-03-par-apprenant.png`.
3. `docs/DECISIONS.md` : 16/11, 20/11, 23/11, 03/12, 07/12.
4. Décisions du plan 1 à 8 **validées** ; 9 (filtres de population / de passage) et 10 (apprenants retirés ou désactivés) **proposées** : donne ton avis.

## 3. Points à vérifier en priorité

- **Règles de calcul** : conformité exacte à RG-STAT-01 à 10 (distincts, totaux recalculés, taux, niveaux, intéressants / retenus, annulés, absence de données) ; exemple de référence de 5.1.
- **Filtres** : RG-FIL-01 à 06, cohérence de la décision 9, opportunités sans multiplication, « Non renseignée », écart « pas de période » avec 5.6.
- **Réutilisation par T-61, T-44, T-62** : le service est-il bien la source unique (RG-EXP-01) ?
- **Droits** : 5.8, RG-FIL-04, Direction reportée à T-62, entreprise et apprenant refusés.
- **Performance** : budget de requêtes, agrégats, pagination.
- **Frontend** : filtres dans l'adresse, résumé, réinitialisation, ancien filtre jamais affiché comme nouveau, volet de détail, états d'erreur et **enchaînements d'erreur**.
- **Tests prévus** : couverture de 11.4 ; cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-60.md`

Première ligne : `# Revue du plan T-60 — Service de statistiques unique et filtres`.

En-tête ; références et périmètre ; avis sur les décisions 9 et 10 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
