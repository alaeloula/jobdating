# Prompt de revue Codex — code de T-66 (JD-53) : conventions de partenariat

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-66. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-66-conventions.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. Ne lance pas `npm run e2e`. Ne te connecte à aucun serveur. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue** : l'événement a lieu le 25/12 ; **une seule revue** est prévue. Indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). Les cas **E-01 à E-21** sont connus et acceptés.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS 16/12 et 21/12) : la Direction ajoute, corrige et supprime les conventions ; suppression définitive avec confirmation ; une convention par entreprise et par événement ; l'entreprise d'une convention ne change pas ; recherche dans la liste affichée ; pas de statistiques, d'export ni de fichier signé.

## 1. Ce qui est à revoir

- Branche `feature/T-66-conventions`, base `develop` (`fcd431e`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `docs/captures/`, `frontend/recette-t*/`.
- Références : `docs/tasks/PLAN-T-66.md` (**v1.1**), `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (16/12 et 21/12), `docs/PROGRESS.md` (entrée T-66).
- Serveur : `app/Services/Agreements/PartnershipAgreementService.php`, `app/Http/Controllers/PartnershipAgreementController.php`, `app/Models/PartnershipAgreement.php`, migration `2026_12_21_100000_*` (nouveaux) ; `app/Enums/{Permission,Role,AuditAction}.php`, `app/Services/Events/EventService.php` (suppression d'un événement), `routes/api.php` ; tests `tests/Feature/Agreements/`, `PermissionMatrixTest.php`.
- Écran : `frontend/src/agreements/` et `pages/AgreementsPage.tsx` (nouveaux), `AppRoutes.tsx`, `layout/AppLayout.tsx`, `companies/ui.tsx` (icônes).
- Mise à jour : `deploy/deploy.sh` (droits des rôles après les migrations).

## 2. Points à vérifier

1. **Droits** : administrateur, CME et Direction seulement, côté serveur ; entreprise, apprenant et visiteur refusés sur les quatre routes ; la Direction n'obtient **aucun autre** droit d'écriture.
2. **Règles** : doublon (y compris simultané), entreprise hors de l'événement, date future ou impossible à l'heure du Maroc, événement non courant ou archivé, changement d'événement courant pendant une saisie.
3. **Concurrence** : verrous et leur ordre par rapport aux autres services (`EventService`, `EventParticipationService`), correction et suppression périmées, reprises de transaction.
4. **Confidentialité** : la remarque n'apparaît jamais dans le journal d'audit ; aucune donnée du compte de l'entreprise dans la réponse.
5. **Écran, états d'erreur** : chargement, vide, échec et « Réessayer », relecture en échec, refus 401, 403, 404, 409 et 422, réponse perdue puis nouvel essai, double envoi, changement de compte pendant un envoi ; aucune saisie perdue ou envoyée pour une autre entreprise ; passage ordinateur ↔ téléphone pendant une saisie ; focus et lecteur d'écran.
6. **Mise à jour** : `deploy.sh` accorde bien le nouveau droit, sans toucher aux référentiels ; site fermé en cas d'échec.
7. **Tests qui passeraient sans la protection qu'ils vérifient.**
8. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Agreements tests/Feature/Authorization tests/Feature/Events` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-66-conventions.md`

Première ligne : `# Revue du code T-66 — conventions de partenariat`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
