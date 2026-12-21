# Prompt de revue Codex — plan de T-24 (JD-26) : fiche apprenant côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-24, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-24.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-24.md` (version 1.0), `docs/tasks/CURRENT_TASK.md` et les **deux nouvelles lignes du 30/11** de `docs/DECISIONS.md` (fiche et CV après le jour J ; compétences visibles par l'entreprise) ; branche `feature/T-24-fiche-apprenant-entreprise` (base `develop`, `0f0295c`), documents non commités.
- Code de référence : T-21 — `app/Services/Cv/CvAccess.php`, `app/Http/Controllers/CvConsultationController.php`, `frontend/src/cv/CvViewer.tsx`, `frontend/src/cv/pdf.ts` ; T-23 — `app/Services/Companies/CompanyLearnerDirectory.php`, `app/Http/Controllers/CompanyLearnerController.php`, `app/Http/Resources/CompanyLearnerResource.php`, `frontend/src/pages/CompanyLearnersPage.tsx`, `frontend/src/companies/learnersApi.ts` ; `app/Models/Learner.php` (`participatingIn`, `competences`), `routes/api.php`, `app/Services/AuditLogger.php`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : ENT-03 (RG-CV-01 à 04, exceptions), RG-ENT-01, PC-15, CV-03, UX-09 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-03-fiche-apprenant.png` et `entreprise-ordi-02-apprenants-fiche.png`.
2. Plans `PLAN-T-21.md` v1.2 et `PLAN-T-23.md` v1.1.
3. **Décisions 1 à 4 du plan : ne les remets pas en cause** (fiche et CV ouverts après le jour J comme la liste ; fenêtre modale sur ordinateur et page sur mobile ; « Démarrer l'entretien » désactivé ; compétences affichées). Les **décisions 5 et 6** (404 hors périmètre ; entreprise dans le journal) sont des **propositions** : donne ton avis.

## 3. Points à vérifier en priorité

- **Droits côté serveur** : `CvAccess` pour l'entreprise, relu à l'émission du lien et au service du fichier ; périmètre perdu entre les deux ; routes du personnel toujours fermées ; énumération d'identifiants ; `session.valid`.
- **Extraction de `CompanyLearnerScope`** : aucun changement de comportement de la liste T-23 ; une seule règle pour la liste, la fiche et le CV.
- **Données exposées** : liste blanche de la fiche (dont `cv.version`, `source`, `added_at`) ; compétences inactives ; PC-15.
- **Journal** (RG-CV-02) : utilisateur, entreprise, apprenant, version, date ; une ligne par service, aucune sur échec.
- **Frontend : enchaînements d'erreur** — chargement, erreur et Réessayer, 404 (apprenant devenu indisponible), CV absent ou inaccessible, lien expiré (T-21), session expirée ; fenêtre modale (Échap, focus, arrière-plan inerte) **combinée au plein écran de `CvViewer`** ; page mobile et retour qui garde recherche et filtres ; liste cliquable au clavier.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-24.md`

Première ligne : `# Revue du plan T-24 — Fiche apprenant côté entreprise`.

En-tête ; références et périmètre ; avis sur les décisions 5 et 6 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
