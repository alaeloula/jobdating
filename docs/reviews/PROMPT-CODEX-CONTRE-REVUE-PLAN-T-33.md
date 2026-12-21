# Prompt de contre-revue Codex — plan de T-33 (JD-30), version 1.1

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-33 (version 1.1), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-33.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-33.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-33-mes-passages` (base `develop`, `8834ac5`), documents non commités.
- Première revue : `docs/reviews/REVIEW-PLAN-T-33.md` (« Plan validé après corrections mineures », 2 mineurs, 1 suggestion, 3 questions).
- Décisions **1 à 12 validées** par le responsable technique : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : `backend/app/Services/Passages/PassageService.php` (`isOpen`, `companyOf`), `CompanyMeetings.php`, `backend/app/Services/Companies/CompanyLearnerDirectory.php`, `backend/routes/api.php` ; frontend `src/pages/CompanyHomePage.tsx`, `CompanyInterviewPage.tsx` (`onSaved`, `listUrl`), `src/companies/passagesApi.ts`, `src/layout/AppLayout.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 3 constats et les 3 questions de la première revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Rang** (décision 10) : faisabilité de la fenêtre sur MySQL 8 dans la requête externe filtrée, budget de requêtes, égalité avec `CompanyMeetings::number`.
3. **Vue par apprenant** (décision 4) : regroupement filtré par l'onglet, cohérence avec les compteurs d'onglets.
4. **Phase** (décision 12) : définition `before` / `day` / `after` cohérente avec `PassageService::isOpen` et la fermeture à minuit (heure du Maroc) ; cas d'un événement courant changé.
5. **Invalidations et erreurs** : `onSaved`, résumé jamais lu comme zéro, réponse retardée d'un ancien filtre.
6. **Profil sur téléphone** (décision 11).
7. **Tests prévus** : cas importants encore manquants.
8. Signale aussi **tout autre défaut évident** du plan, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-33.md`

Première ligne : `# Contre-revue du plan T-33 — Tableau de bord entreprise et « Mes passages »`.

En-tête (date, version du plan, branche, base) ; tableau de suivi des 3 constats et des 3 questions ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions éventuelles ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
