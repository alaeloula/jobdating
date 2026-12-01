# Prompt de revue Codex — plan de T-40 (JD-32) : espace apprenant

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-40, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-40.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-40.md` (version 1.0), `docs/tasks/CURRENT_TASK.md` et la ligne du **01/12** de `docs/DECISIONS.md` « Espace apprenant : page « Entreprises » et « Ma journée » (T-40) » ; branche `feature/T-40-espace-apprenant` (base `develop`, `921d105`), documents non commités.
- Code de référence : backend `app/Services/Events/EventParticipationService.php` (`learnerView`), `app/Http/Controllers/MyEventController.php`, `app/Http/Controllers/CvConsultationController.php` (`mine`), `routes/api.php`, `tests/Feature/Events/*` ; frontend `src/pages/LearnerDayPage.tsx`, `src/pages/MyCvPage.tsx`, `src/events/api.ts`, `src/events/ProgramPanel.tsx`, `src/layout/AppLayout.tsx`, `src/AppRoutes.tsx`, `src/companies/learners.test.tsx` (état des filtres dans l'adresse, T-23), `src/events/suggestions.test.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : APP-00, APP-01, APP-03 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\apprenant-01-ma-journee.png` et `apprenant-02-entreprises.png`.
2. `docs/DECISIONS.md` : 23/11 (événement courant seulement) ; 01/12 (T-45, T-15, T-40).
3. **Décisions 1 à 4 du plan : ne les remets pas en cause** (dont l'écart avec APP-01 : pas de description ni de site web). Les **décisions 5 à 8** (aucune route nouvelle, filtrage côté navigateur avec état dans l'adresse, valeurs des filtres déduites de la liste, état du CV sans événement courant) sont des **propositions** : donne ton avis.

## 3. Points à vérifier en priorité

- **Périmètre et confidentialité** : la page « Entreprises » ne montre que les entreprises de l'événement courant auquel l'apprenant est inscrit (APP-01, critère d'acceptation) ; aucune donnée nouvelle exposée ; tests existants suffisants ou à compléter.
- **Recherche et filtres** : comparaison sans accents ni majuscules, valeurs « Secteur non renseigné » et « Sans emplacement », combinaison, état dans l'adresse (valeurs inconnues ou obsolètes dans l'adresse).
- **Frontend : enchaînements d'erreur** — deux requêtes indépendantes dans « Ma journée » (événement, CV) : chargement, erreur de l'une sans masquer l'autre, Réessayer, « dernières informations connues » exclusif de l'erreur complète (y compris après `null`), aucun événement, aucune entreprise, aucun résultat ; mobile.
- **Tests prévus** : cas importants manquants ; adaptation des tests T-45 / T-15 existants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-40.md`

Première ligne : `# Revue du plan T-40 — Espace apprenant`.

En-tête ; références et périmètre ; avis sur les décisions 5 à 8 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
