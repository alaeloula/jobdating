# Prompt de contre-revue Codex — plan de T-60 (JD-40), version 1.1

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-60 (version 1.1), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-60.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-60.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-60-statistiques` (base `develop`, `2e1bc95`), documents non commités.
- Première revue : `docs/reviews/REVIEW-PLAN-T-60.md` (« Plan à revoir » : 2 majeurs, 3 mineurs, 3 questions).
- Décisions **1 à 13 validées** (dont 9 : matrice des filtres ; 10 : toutes les inscriptions non retirées, quel que soit l'état du compte ; 11 : vue croisée dans l'export de T-61 ; 12 : unités des indicateurs ; 13 : frontière avec T-44). Ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : comme pour la première revue (`Passage`, `Evaluation`, `Learner`, `EventLearner`, `EventCompany`, `CompanyPassageList`, `Permission`, `Role`, `routes/api.php`, `AppLayout.tsx`).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 5 constats et les 3 questions de la première revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Matrice des filtres** (décision 9) : cohérente pour les trois vues, le détail d'un apprenant, les raccourcis et les dénominateurs ; aucun double comptage entre événements.
3. **Population** (décision 10) : dénominateur stable après désactivation, suppression ou restauration ; affichage des comptes désactivés et supprimés ; droits respectés.
4. **Unités** (décision 12) : chaque champ de `overview`, `byCompany`, `byLearner` a une unité non ambiguë ; total recalculé.
5. **Lecture complète** (`all()`) pour T-61, avec le même calcul que la page.
6. **Tests prévus** : cas importants encore manquants (dont enchaînements d'erreur du frontend).
7. Signale aussi **tout autre défaut évident** du plan.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-60.md`

Première ligne : `# Contre-revue du plan T-60 — Service de statistiques unique et filtres`.

En-tête (date, version du plan, branche, base) ; tableau de suivi des 5 constats et des 3 questions ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions éventuelles ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
