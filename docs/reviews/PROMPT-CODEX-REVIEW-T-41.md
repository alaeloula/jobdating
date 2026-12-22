# Prompt de revue Codex — code de T-41 (JD-33) : notifications internes

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-41. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-41-notifications.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. Tests backend uniquement sur la base de test, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Si tu vérifies l'écran, uniquement avec des données fictives.

**Règle de revue** : indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou **fréquent / touchant aux données ou aux droits** (à corriger). Les cas **E-01 à E-22** sont connus et acceptés. L'événement a lieu en **janvier 2027**.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS 16/12 et 22/12, fiche validée) : compteur relu toutes les 60 s, Reverb reporté en T-41b ; **aucune limite d'envoi** ; un message envoyé ne se rappelle pas ; deux tables au lieu d'une ; l'administrateur ne voit pas les messages des entreprises ; un compte pas encore activé reçoit le message ; rien n'est supprimé avec le temps ; rappels J+7, J+30 et J+90 en T-42.

## 1. Ce qui est à revoir

- Branche `feature/T-41-notifications`, base `develop` (`80b9e23`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `docs/captures/`, `frontend/recette-t*/`.
- Références : `docs/tasks/PLAN-T-41.md` (**v1.1**), `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (16/12 et 22/12), `docs/PROGRESS.md` (entrée T-41), CDC NOTIF-01, RG-NOT-01 à 03, 3.2, PC-12.
- Serveur : `app/Services/Notifications/`, `app/Jobs/DeliverNotification.php`, `app/Http/Controllers/NotificationController.php`, `app/Models/Notification*.php`, `app/Enums/Notification*.php`, migration `2026_12_22_100000_*` (nouveaux) ; `app/Enums/{AuditAction,AuditCategory}.php`, `routes/api.php` ; tests `tests/Feature/Notifications/`.
- Écran : `frontend/src/notifications/`, `pages/NotificationsPage.tsx` (nouveaux), `layout/AppLayout.tsx`, `layout/icons.tsx`, `AppRoutes.tsx`, `cv/viewer.test.tsx`.
- Test de charge : `loadtest/charge.mjs`.

## 2. Points à vérifier

1. **Droits** : les cinq rôles et le visiteur sur les huit routes ; l'entreprise n'atteint que l'équipe CME, y compris pour le nombre de destinataires ; personne ne lit ni ne marque la notification d'un autre compte.
2. **Destinataires** : chaque cible atteint exactement les bonnes personnes ; comptes désactivés ou supprimés, apprenants retirés, expéditeur, autre édition.
3. **Envoi unique** : double clic, réponse perdue puis nouvel essai, deux requêtes simultanées, texte modifié après une réponse perdue.
4. **Remise en arrière-plan** : tâche créée dans la même transaction que le message, reprise après un arrêt, échec définitif visible, relance sans doublon ; état du message si les destinataires changent entre l'envoi et la remise.
5. **Événement** : changement d'événement courant pendant la saisie ou entre l'envoi et la remise ; suppression d'un événement.
6. **Confidentialité** : ni titre ni message dans le journal d'audit ; jamais le nom de la personne qui envoie ; aucune notification lors d'une évaluation (PC-12).
7. **Cloche** : jamais un faux 0 ; relecture pendant une saisie ou un entretien ; changement de compte ; 401 et 403 ; coût d'une requête par personne et par minute.
8. **Écran, états d'erreur**, sur toute la séquence « erreur → correction par l'utilisateur → nouvel essai » : le message d'erreur disparaît-il dès la correction ? Chargement, vide, échec et « Réessayer », 403, 409 et 422, brouillon gardé après fermeture, liste paginée pendant une arrivée ; focus et lecteur d'écran ; 375, 820 et 1 280 px.
9. **Tests qui passeraient sans la protection qu'ils vérifient.**
10. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Notifications tests/Feature/Authorization tests/Feature/Audit` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-41-notifications.md`

Première ligne : `# Revue du code T-41 — notifications internes`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **rare et sans impact ou non**) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
