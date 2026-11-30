# Prompt de revue Codex — plan de T-22 (JD-24) : import du CV depuis la plateforme CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-22, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-22.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données et secrets :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`. **N'appelle jamais l'API réelle de la plateforme CME.** Le contrat est décrit dans `docs/reference/API-CV-PLATEFORME-CME.md`.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-22.md` (version 1.0), `docs/tasks/CURRENT_TASK.md` et `docs/reference/API-CV-PLATEFORME-CME.md`, branche `feature/T-22-import-cv` (base `develop`, `9991ca6`), documents non commités.
- Code de référence : `app/Services/Cv/*` (`CvService`, `CvStorage`, `PdfInspector`, `CvAccess`), `app/Http/Controllers/CvController.php`, `app/Models/CvHistoryEntry.php`, `app/Services/Learners/LearnerFilters.php`, `LearnerController` (sélection `ids` / `filters`), `app/Jobs/ProcessLearnerImport.php`, `ProcessCompanyImport.php`, `app/Console/Commands/CleanupImports.php`, `app/Support/PrivateTemp.php`, `config/queue.php` ; frontend `src/pages/CvPage.tsx`, `src/cv/*`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : CV-02, sections 7.1, 7.3 à 7.6, 11.6 ; maquette `C:\Users\Youcode\Desktop\jobdating\maquettes\cme-01-cv-apprenants.png`.
2. Plans T-20 v1.3 et T-21 v1.2 (contrat `CvService` hors transaction ; version du CV).
3. **Décisions 1 à 5 du plan : ne les remets pas en cause** (sélection ou filtre, import unitaire immédiat, bandeau en attendant T-41, CV conservé pour un apprenant absent, CNIE + e-mail). Les décisions 6 à 10 sont des **propositions** : donne ton avis.

## 3. Points à vérifier en priorité

- **Couverture** de CV-02, 7.3, 7.4 et des tests 11.6.
- **Client HTTP** : délais, nouvel essai, codes d'erreur, HTTPS, jeton (jamais dans un message, une exception, un journal, une réponse), données envoyées au service externe.
- **Réponses** : PDF unique, zip avec `manifest.json`, 404 ; correspondance CNIE + e-mail normalisés ; doublons ; réponse incomplète ou incohérente.
- **Lecture du zip** : limites (entrées, tailles, total), noms de fichiers, dossier temporaire, contrôle du PDF (`PdfInspector`, structure seulement, décision 9 de T-20).
- **Traitement en arrière-plan** : un paquet par tâche, reprise, indisponibilité au milieu, un seul import à la fois, interruption et nettoyage, concurrence avec un téléversement ou un retrait manuel du même apprenant, apprenant supprimé.
- **Historique, audit, rapport** : contenu, volume, absence de CNIE / e-mail / jeton.
- **Frontend : enchaînements d'erreur** — sélection et filtre, confirmation, double clic, 409, 422, 503, bandeau interrogé et réponses tardives, rapport.
- **Tests prévus** : cas importants manquants.
- **Découpage et risques** : la tâche tient-elle avant l'échéance du 25/12 ?
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-22.md`

Première ligne : `# Revue du plan T-22 — Import du CV depuis la plateforme CME`.

En-tête ; références et périmètre ; avis sur les décisions 6 à 10 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
