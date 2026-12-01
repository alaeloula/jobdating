# Prompt de revue Codex — code de T-15 (JD-20) : programme de l'événement

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-15. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-15-programme.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois. Commande : `docker compose run --rm -T php php artisan test <chemin>`. Les tests de concurrence (`ProgramConcurrencyTest`, groupe « lent ») durent environ 1 min 30.

## 1. Ce qui est à revoir

- Branche `feature/T-15-programme`, base `develop` (`c179972`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-15.md` **v1.1**, `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (deux lignes du 01/12 sur le programme), `docs/PROGRESS.md` (entrée T-15), ta revue du plan `docs/reviews/REVIEW-PLAN-T-15.md` ; CDC ADM-08 (RG-PRG-01 à 03), APP-00, ENT-01, matrice des droits ; maquette `C:\Users\Youcode\Desktop\jobdating\maquettes\admin-02-evenement-programme.png`.

Fichiers principaux :
- backend : migration `database/migrations/2026_12_01_100000_create_event_program_items_table.php`, `app/Models/EventProgramItem.php`, `app/Services/Events/ProgramService.php`, `app/Http/Controllers/EventProgramController.php`, `app/Http/Controllers/MyEventController.php`, `app/Enums/AuditAction.php`, `app/Models/Event.php`, `routes/api.php` ; tests `tests/Feature/Events/ProgramTest.php`, `tests/Feature/Events/ProgramConcurrencyTest.php` ;
- frontend : `src/events/program.ts`, `src/events/ProgramPanel.tsx`, `src/pages/ProgramPage.tsx`, `src/pages/EventsPage.tsx`, `src/pages/LearnerDayPage.tsx`, `src/pages/CompanyHomePage.tsx`, `src/events/api.ts`, `src/AppRoutes.tsx`, `src/layout/AppLayout.tsx` ; tests `src/events/program.test.tsx`, `src/layout/navigation.test.tsx`, `src/events/events.test.tsx`, `src/events/suggestions.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Décisions 1 à 9 du plan v1.1 (champs avec salle et intervenants ; « Veille » hors programme ; page « Programme » pour la CME et la Direction, « Événements » pour l'administrateur ; programme **indicatif** ; heures sans date ; ordre par heure de début sans déplacement manuel ; créneaux contigus permis ; archivé en lecture seule, terminé modifiable). Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Règles** : RG-PRG-01 (chevauchement strict, contigus permis, créneau modifié exclu, même événement seulement), RG-PRG-02 (sur la paire **obtenue** après une modification partielle), RG-PRG-03 ; validation stricte des heures (`HH:MM`, 00:00 à 23:59) et des longueurs ; messages.
- **Concurrence** : verrou de l'événement en premier pour ajout, modification et suppression, relecture de l'archivage et du créneau après le verrou ; journal dans la même transaction ; reprise des interblocages (409).
- **Droits côté serveur** : lectures limitées aux rôles administrateur, CME, Direction (en plus de `program.view`) ; gestion `program.manage` ; entreprise et apprenant refusés même inscrits ; créneau d'un autre événement → 404 ; `event_id` du corps ignoré ; menu et route `/programme` selon le rôle.
- **Données exposées** : `/me/learner-event` et `/me/company-event` reçoivent le programme du **courant** seulement, après les vérifications d'inscription / de participation ; la fiche de connexion (même contexte `credentialsContext`) ne change pas.
- **Journal d'audit** : trois actions, champs changés seulement en modification, lisible après suppression, aucune trace sur refus.
- **Frontend : enchaînements d'erreur** — chargement, erreur complète et Réessayer, « dernières informations connues » exclusif de l'erreur complète (y compris après `null`), écriture réussie puis relecture en échec, 422 / 409 avec saisie conservée, double clic, changement d'événement pendant la saisie (formulaire remis à zéro, réponse tardive ignorée), lecture seule (Direction, archivé), accueil entreprise (qui gardait auparavant l'erreur complète même avec des données) ; textes longs et mobile (375 px).
- **Tests** : cas importants manquants ; tests qui passeraient sans la protection qu'ils prétendent vérifier.
- **Hors programme, même branche** : latitude et longitude retirées du formulaire des événements (`src/pages/EventsPage.tsx`, DECISIONS du 01/12 « Coordonnées de l'événement masquées ») ; vérifie qu'une modification n'efface pas des coordonnées existantes et que rien d'autre ne dépendait de ces champs.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-T-15-programme.md`

Première ligne : `# Revue du code T-15 — Programme de l'événement`.

En-tête (date, branche, base) ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario reproductible, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés par toi et résultats exacts (ne jamais prétendre avoir lancé un test qui n'a pas tourné) ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
