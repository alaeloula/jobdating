# Prompt de contre-revue Codex — plan de T-24 (JD-26) : fiche apprenant côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-PLAN-T-24.md` (« Plan à revoir » : 1 majeur, 3 mineurs, compléments de validation, 2 questions). Claude a corrigé le plan : tu fais une **contre-revue limitée du plan**, avant le code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-24-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

## 1. Périmètre

- `docs/tasks/PLAN-T-24.md` **v1.1**, `docs/tasks/CURRENT_TASK.md`, lignes du 30/11 de `docs/DECISIONS.md` ; branche `feature/T-24-fiche-apprenant-entreprise` (base `develop`, `0f0295c`), documents non commités.
- Code de référence : comme pour ta revue (T-21 : `CvAccess`, `CvConsultationController`, `CvViewer`, `pdf.ts` ; T-23 : annuaire, ressource, page et API entreprise).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Réponses du responsable technique (à ne pas remettre en cause)

- **Décision 5 confirmée** : même 404 générique pour un apprenant inexistant ou hors périmètre ; 401 / 403 globaux inchangés.
- **Décision 6 confirmée** : entreprise (identifiant et nom) dans la même ligne du journal ; aucune ligne à l'émission du lien.
- Décisions 1 à 4 inchangées.

## 3. Ce qu'il faut vérifier

**A. Tes constats** : corrigé / partiel / non corrigé, avec la section du plan.

| # | Correction annoncée | Section |
|---|---|---|
| 1 | Pile de couches modales partagée (`src/lib/modalLayers.ts`) : seule la couche du dessus traite Échap et le focus ; `CvViewer` adapté ; ordre de restauration d'`inert` et du focus ; démontage pendant le plein écran ; tests avec le **vrai** `CvViewer` | § 3.3, § 4 |
| 2 | État de la liste dans les paramètres d'URL ; retour mobile, retour navigateur, arrivée directe ; largeur choisie au clic, une seule présentation montée | § 3.4, § 4 |
| 3 | `owner` primitif (`event:${id}`), clé `${id}:${version}`, `onOutdated` → relecture de la fiche et de la liste, pas de boucle sur un 404 | § 3.5, § 4 |
| 4 | `CompanyLearnerSheetResource` distincte ; liste T-23 inchangée (clés, nombre de requêtes) ; compétences triées de façon stable | § 2.4, § 4 |

**B. Compléments de validation** de ta revue : matrice 404 / `no_cv` ; refus après émission du lien (désactivation, suppression, retrait, courant changé, permission retirée, compte entreprise désactivé, session) sans ligne de journal ; aperçu et téléchargement distincts ; fichier illisible et panne du journal ; 401 et 404 côté interface ; « non participante » obtenue par la relecture de la liste.

**C.** Signale aussi tout défaut évident du plan v1.1, même hors de cette liste (notamment les effets de la pile de couches sur les autres usages de `CvViewer` et de l'état dans l'URL sur la page T-23). Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport

Première ligne : `# Contre-revue du plan T-24 — Fiche apprenant côté entreprise`. Puis : en-tête (date, branche, version du plan), tableau des constats rejoués, compléments, nouveaux constats éventuels (gravité, section, problème, correction proposée, rare ou non), **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
