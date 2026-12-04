# Prompt de contre-revue Codex — plan de T-31 (JD-28), version 1.1

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-31 (version 1.1), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-31.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-31.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-31-evaluation` (base `develop`, `ba6f769`), documents non commités.
- Première revue : `docs/reviews/REVIEW-PLAN-T-31.md` (« Plan à revoir », 4 majeurs, 3 mineurs, 3 questions).
- Décisions **1 à 13 validées ou confirmées** par le responsable technique : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : `backend/app/Services/Passages/PassageService.php`, `backend/app/Services/Referentials/ReferentialService.php` (`update`, `reorder`), `backend/app/Contracts/TagUsage.php`, migrations des référentiels et des entreprises, `backend/routes/api.php` ; frontend `src/pages/CompanyInterviewPage.tsx`, `src/AppRoutes.tsx` (routeur utilisé, pour le blocage de navigation).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 7 constats de la première revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Identifiant de sauvegarde** (décision 10) : renvoi reconnu même si la première sauvegarde n'a rien changé, atomicité avec l'évaluation et le journal, collisions, réponse `replayed`, contenu figé de la requête en vol, réponse qui n'écrase pas une saisie plus récente.
3. **422 par rubrique** (décision 11) : effets automatiques avant validation, distinction avec une demande explicitement incompatible, reprise des autres rubriques, valeur du serveur rétablie seulement si non modifiée.
4. **Finalisation et départ** (décision 12) : barrière avant Terminer, grille figée, échec, Terminer par une autre session ; faisabilité du blocage de navigation avec le routeur du projet.
5. **Recruteurs** : contrôles (jour J, participation, courant), sérialisation par la participation, doublon avec identifiant existant, `companies.last_recruiter_id` (décision 13) et son verrou.
6. **Ordre des verrous** : cohérence complète (événement, passage, évaluation, sauvegardes, référentiels par identifiant, recruteur, entreprise) avec T-30, T-02 (`reorder` modifié, `update`) et T-11 / T-14 (écritures sur `companies`, `event_companies`) ; risques d'interblocage restants.
7. **Tests prévus** : cas importants encore manquants.
8. Signale aussi **tout autre défaut évident** du plan, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-31.md`

Première ligne : `# Contre-revue du plan T-31 — Grille d'évaluation avec sauvegarde automatique`.

En-tête (date, version du plan, branche, base) ; tableau de suivi des 7 constats ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions éventuelles ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
