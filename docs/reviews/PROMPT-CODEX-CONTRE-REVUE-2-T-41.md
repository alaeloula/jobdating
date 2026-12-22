# Prompt de contre-revue Codex n° 2 — code de T-41 (JD-33) : notifications internes

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **deuxième et dernière contre-revue du code** de T-41. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-2-T-41-notifications.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni `docs/captures/`, ni `deploy/out/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests, **une seule suite à la fois**. Ne lance ni `npm run e2e`, ni `loadtest/`. Ne te connecte à aucun serveur. Écran : données fictives seulement.

**Règle** : c'est la dernière relecture. Indique pour chaque constat s'il est **rare et sans impact** (il ira dans `docs/ERREURS_A_CORRIGER.md`) ou s'il **touche aux données ou aux droits, ou se produit souvent** (à corriger avant la fusion). E-01 à E-22 sont acceptés.

**Décisions acceptées, à ne pas remettre en cause** (DECISIONS 16/12 et 22/12) : destinataires enregistrés directement à l'envoi (écart avec RG-NOT-01) ; envois traités l'un après l'autre ; compteur relu toutes les 60 s ; aucune limite d'envoi ; un message envoyé ne se rappelle pas ; l'administrateur ne voit pas les messages des entreprises ; rappels en T-42 ; Reverb en T-41b.

## 1. Ce qui est à revoir

- Branche `feature/T-41-notifications`, base `develop` (`80b9e23`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `docs/captures/`, `frontend/recette-t*/`.
- Ta contre-revue n° 1 : `docs/reviews/CONTRE-REVUE-T-41-notifications.md` (N1 à N5, et les constats 2, 3 et 8 « partiels »). Corrections : `docs/PROGRESS.md`, fin de l'entrée T-41. Plan : `docs/tasks/PLAN-T-41.md` (**v1.3**).
- Fichiers changés depuis : `app/Services/Notifications/NotificationSender.php` ; migration `2026_12_22_100000_*` (table `notification_send_locks`) ; `frontend/src/notifications/` (`api.ts`, `Compose.tsx`, tests) ; `pages/NotificationsPage.tsx` ; `loadtest/charge.mjs` ; `tests/Feature/Notifications/NotificationConcurrencyTest.php`.

## 2. Points à vérifier

1. **N1 à N5 et constats 2, 3 et 8** : corrigé / partiel / non corrigé, avec preuve. Rejoue tes sondes : retrait de l'événement pendant l'envoi, dans les deux ordres ; deux expéditeurs validés dans l'ordre inverse ; `503 → Modifier → autre édition → fermer → rouvrir` ; réouverture au clavier.
2. **Verrous** : ordre `notification_send_locks` → événement → lignes ; interblocage possible avec la désignation ou le retrait de l'événement courant, une inscription, une connexion ou une désactivation de compte ?
3. **Tentative déjà enregistrée**, cherchée après le verrou et avant les contrôles : un 409 ou un 422 prouve-t-il toujours que l'envoi n'existe pas ?
4. **Version modifiée gardée** après la reprise d'un envoi : jamais un second message sans confirmation, jamais un texte perdu.
5. **Test de charge** : une annonce absente, en double, en trop ou chez l'expéditeur est-elle toujours comptée comme une erreur ?
6. Signale aussi **tout défaut évident** que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/Notifications tests/Feature/Authorization tests/Feature/Audit` (une seule suite à la fois), PHPStan (`vendor/bin/phpstan analyse --memory-limit=1G --no-progress app/`), Pint (`--test`) sur les fichiers modifiés. Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue n° 2 du code T-41 — notifications internes`. En-tête (date, branche, base) ; tableau de N1 à N5 et des constats 2, 3 et 8 ; nouveaux constats du plus grave au moins grave (fichier et ligne, problème, scénario, correction, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
