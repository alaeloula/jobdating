# Prompt de revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-44. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-suivi.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (elle contient des données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Si tu vérifies l'écran, utilise uniquement des données fictives (jamais le serveur local branché sur `jobdating`).

**Point de prudence de l'utilisateur (décision 15)** : le **recruteur est facultatif**. Une entreprise peut demander un entretien complémentaire, et un apprenant peut être pris (par exemple en CDD) sans qu'aucun recruteur ne soit désigné : seule l'entreprise connectée a agi. Vérifie qu'aucune lecture, aucun compteur, aucun filtre, aucun export et aucun écran ne perd, ne masque ni ne déforme un tel passage (jointure interne, nom déduit, colonne décalée, ligne absente).

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Référence : `docs/tasks/PLAN-T-44.md` (**v1.2**, décisions 1 à 17), `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` et `docs/DECISIONS.md` (entrées T-44), revues du plan `docs/reviews/REVIEW-PLAN-T-44.md`, `CONTRE-REVUE-PLAN-T-44.md`, `-2.md`. CDC **4.7** ; présentation `docs/reference/PRESENTATION_FONCTIONNELLE_V3.pdf` (Figure 7). **Écarts validés par l'utilisateur** : le détail s'ouvre dans une **fenêtre modale à deux colonnes** (et non un volet) ; un **menu unique « Exporter »** au lieu de deux boutons.
- Serveur : migration `2026_12_14_100000_create_follow_up_tables.php` ; modèles `PassageFollowUp`, `PassageFollowUpChange`, `PassageFollowUpComment`, `FollowUpReminder`, `ExportLog` ; `app/Enums/Permission.php`, `Role.php`, `AuditAction.php` ; `app/Services/FollowUps/*` (`FollowUpFilters`, `FollowUpQuery`, `FollowUpService`, `FollowUpStatusService`, `FollowUpCommentService`, `FollowUpReminderService`) ; `app/Services/Exports/FollowUpExport.php` ; `app/Services/Stats/StatsService.php` (`passageDetail` rendu public) ; `app/Http/Controllers/FollowUpController.php`, `app/Http/Requests/FollowUpRequest.php` ; `routes/api.php`, `routes/console.php` (commande `follow-ups:reminders`).
- Tests serveur : `backend/tests/Feature/FollowUps/*` (dont `FollowUpConcurrencyTest`, groupe « lent »), `tests/Feature/Authorization/PermissionMatrixTest.php`, `tests/Feature/Exports/ExportLogTest.php`.
- Écran : `frontend/src/followups/api.ts`, `frontend/src/pages/FollowUpsPage.tsx`, `frontend/src/AppRoutes.tsx`, `frontend/src/layout/AppLayout.tsx`, `frontend/src/audit/api.ts` ; tests `frontend/src/followups/followups.test.tsx`.

## 2. Points à vérifier

1. **Recruteur facultatif (décisions 9, 13, 15)** : voir le point de prudence ci-dessus ; « Dernière modification par » = compte qui a enregistré l'évaluation, jamais le recruteur ; contact de l'entreprise seulement si l'entretien est demandé sans recruteur.
2. **Statut effectif et compteurs (décisions 4 et 8)** : même expression partout (liste, filtres, compteurs, bandeau, export) ; passage annulé sans suivi = « Abandonné » ; « Passages » hors annulés, « dont annulés » à part ; choix du jour J « Abandonné (annulé) » prioritaire ; entretien complémentaire jamais compté pour un annulé.
3. **Écriture du statut (décisions 5 et 12)** : verrou du passage puis du suivi, comparaison de `expected_revision` ET, sans ligne, de `expected_status` ; 409 sans aucune écriture ; non-changement ; type final obligatoire pour « Concluant », type inactif refusé seulement s'il est nouvellement affecté ; historique et audit dans la même transaction ; l'évaluation de l'entreprise n'est jamais touchée.
4. **Commentaires (décision 6)** : 1 à 2 000 caractères après nettoyage, auteur ou administrateur, 404 si le commentaire appartient à un autre passage ou a disparu, relecture sous verrou, suppression définitive, **texte jamais dans `audit_logs`**, transaction commune avec l'audit (panne d'audit → rien d'écrit).
5. **Droits** : `follow_up.view` (administrateur, CME, Direction) et `follow_up.manage` (administrateur, CME) sur chaque route ; entreprise et apprenant refusés partout ; export soumis à `exports.create` ; la Direction ne peut rien écrire, ni côté serveur ni à l'écran.
6. **Rappels (décisions 7, 16, 17)** : jalons J+7, J+30, J+90 calculés en heure du Maroc ; rattrapage sans doublon ; bandeau indépendant des filtres autres que l'événement ; `notified_at` jamais renseigné (contrat pour T-41).
7. **Export (décision 10)** : même sélection et même ordre que la liste, toutes pages ; commentaires limités à la sélection ; neutralisation ; refus 409 si l'événement courant implicite a changé ; mentions et journal des exports.
8. **Écran — états d'erreur en priorité** : chargement, erreur avec « Réessayer », réponse tardive ou ancienne jamais montrée sous d'autres filtres, liste vide ; 403 / 404 / 409 / 422 lisibles ; relectures réellement faites après chaque écriture et après un 409, prochain essai avec la nouvelle révision ; mention « Ce passage ne correspond plus aux filtres » ; export indisponible tant que la liste n'est pas à jour ; fenêtre modale accessible (focus retenu, Échap, focus rendu, page inactive derrière) ; 375 px sans débordement.
9. Requêtes en **nombre constant** pour la liste et le détail ; index utiles pour les filtres et les tris.
10. Les tests passeraient-ils **sans** la protection qu'ils vérifient (sensibilité) ?
11. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/FollowUps tests/Feature/Exports tests/Feature/Authorization tests/Unit`, `docker compose run --rm -T php vendor/bin/phpstan analyse --memory-limit=1G`, `docker compose run --rm -T php vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-suivi.md`

Première ligne : `# Revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
