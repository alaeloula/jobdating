# Prompt de revue Codex — code de T-22 (JD-24) : import des CV depuis la plateforme CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-22. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-22-import-cv.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Règles de confidentialité (strictes) :**
- n'ouvre **jamais** `backend/.env` ni aucun fichier qui pourrait contenir le jeton de l'API ;
- n'appelle **jamais** l'API réelle de la plateforme CME (aucune requête réseau vers elle) : les tests utilisent une API simulée ;
- n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni le classeur `JobDating 2027 YouCode .xlsx`. Données fictives uniquement (`backend/tests/Support/FakePdf.php`, `backend/tests/Support/FakeCmeZip.php`).

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois.

## 1. Ce qui est à revoir

- Branche `feature/T-22-import-cv`, base `develop` (`9991ca6`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-22.md` **v1.2** (décisions 1 à 15), `docs/tasks/CURRENT_TASK.md`, `docs/reference/API-CV-PLATEFORME-CME.md` (contrat de l'API, sans secret), `docs/PROGRESS.md` (entrée T-22), CDC CV-02, CV-04, RG-CV-01 à 03 ; maquette `C:\Users\Youcode\Desktop\jobdating\maquettes\cme-01-cv-apprenants.png`.

Fichiers principaux :
- backend : `config/services.php` (`cme_cv`), `.env.example`, migration `2026_11_28_100000_create_cv_imports.php`, `app/Models/CvImport.php`, `CvImportResult.php`, `CvHistoryEntry.php` ; `app/Services/Cv/` : `HttpCmeCvClient.php`, `CmeCvClient.php`, `CmeUnavailable.php`, `CmeZipReader.php`, `CvImportService.php`, `CvImportRunner.php`, `CvImportGuard.php`, `DbCvImportGuard.php`, `CvImportStopped.php`, `CvImportConflict.php`, `CvService.php` (`storeCv`, `import`, `recordImportFailure`) ; `app/Jobs/ProcessCvImportBatch.php` ; `app/Http/Controllers/CvImportController.php` ; `routes/api.php` ; `AuditAction` ; `AppServiceProvider` ; `CleanupImports` (`abandonStale`) ;
- tests : `tests/Feature/Cv/CvImportTest.php`, `CvConcurrencyTest.php` (création verrouillée sur table vide), `tests/Support/FakeCmeZip.php` ;
- frontend : `src/cv/api.ts` (import), `src/cv/useCvOperations.ts` (`importOne`), `src/cv/CvActions.tsx`, `src/cv/CvImportBanner.tsx`, `src/pages/CvPage.tsx`, `src/pages/LearnersPage.tsx` (panneau CV), `src/cv/import.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Décisions 1 à 15 du plan v1.2 (dont : interrupteur `CME_CV_IMPORT_ENABLED` désactivé par défaut, pas de reprise d'un import arrêté, paquets de 100 et 300 Mo au plus, 2000 apprenants au plus, un seul import de groupe actif, CV conservé si absent sur la plateforme, actions manuelles permises pendant un import). Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Droits** : administrateur et CME seulement (`cv.upload`) sur toutes les routes ; apprenant supprimé (404 pour la CME, refus pour l'administrateur) ; auteur relu par la tâche.
- **Client HTTP** : interrupteur, jeton et HTTPS vérifiés à chaque envoi ; redirections jamais suivies ; TLS vérifié ; corps borné pendant la réception ; un seul nouvel essai sur les bons codes ; aucun contenu externe ni secret dans les réponses, l'historique ou le journal d'audit.
- **Lecture du zip** : correspondance stricte avec le manifeste, noms sûrs, tailles bornées, réponses incohérentes ou incomplètes.
- **Import de groupe** : création idempotente (`request_key` : même auteur et même demande → même import ; sinon 422), un seul actif (verrou nommé), réservation exclusive d'un paquet, écritures tardives refusées par la garde, avancement et fin écrits une seule fois, abandon des imports sans progression (15 min), compteurs cohérents avec les résultats, échec de l'import avec rapport partiel.
- **CV** : ordre des verrous (compte → fiche → CV), historique `importe` / `inchange` / `echec` avec motif, CV identique sans nouvelle version, CV conservé en cas d'absence ou d'erreur.
- **Frontend : enchaînements d'erreur** — interrupteur désactivé (boutons masqués, mention), 503 sur un import unitaire, double clic, comptage serveur avant confirmation, réponse perdue puis nouvel essai (même `request_key`), 409, 422 sans perte de la sélection, sélection vidée au changement de filtre ou de page, bandeau (interrogation toutes les 3 s, arrêt à l'état final, réponse tardive d'un import précédent ignorée, liste relue à la fin), rapport paginé.
- **Accessibilité** : libellés des cases à cocher et des boutons, messages annoncés.
- **Tests** : cas importants manquants ; tests qui resteraient verts malgré un défaut.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Contrôles

Tu peux relancer, **seul sur la base de test**, `tests/Feature/Cv` et `src/cv`. Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 5. Format du rapport `docs/reviews/REVIEW-T-22-import-cv.md`

Première ligne : `# Revue du code T-22 — Import des CV depuis la plateforme CME`.

En-tête (date, branche, base) ; périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, scénario reproductible, correctif minimal, rare ou non) ; points vérifiés sans remarque ; validation et limites ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
