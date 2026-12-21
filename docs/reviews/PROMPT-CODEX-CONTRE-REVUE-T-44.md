# Prompt de contre-revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-44, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des données **fictives** (comme dans ta première revue), jamais le serveur local branché sur `jobdating`.

**Rappel du point de prudence (décision 15)** : le recruteur est **facultatif** ; un passage « Concluant » sans recruteur ne doit jamais être perdu, masqué ni déformé. Vérifie que les corrections n'ont rien changé à cela.

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Première revue : `docs/reviews/REVIEW-T-44-suivi.md` (« À reprendre » : 1 majeur, 5 mineurs, 1 suggestion). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-44). Décision « pas d'e-mail pour les rappels, notification interne avec T-41 » confirmée par l'utilisateur le 15/12.
- Fichiers corrigés ou ajoutés :
  - constat 1 : `backend/app/Services/Events/EventService.php` (retrait des jalons lors d'un changement de date, sous le verrou de l'événement), `backend/app/Services/FollowUps/FollowUpReminderService.php` (une transaction par événement sous ce même verrou, date relue, jalon périmé non notifié remplacé, jalon notifié jamais touché) ;
  - constats 2 et 3 : `frontend/src/pages/FollowUpsPage.tsx` (`StatusEditor` n'est plus recréé ; `aria-disabled` ; enregistrement bloqué après un 409 tant que le détail n'est pas relu avec succès ; messages distincts) ;
  - constat 4 : même fichier (colonnes `minmax(0,1fr)`, `[overflow-wrap:anywhere]`, `min-w-0`) ;
  - constat 5 : même fichier (message « Ce passage n'apparaît plus sur cette page de la liste… ») ;
  - constat 6 : `backend/app/Services/FollowUps/FollowUpStatusService.php` (forme de la demande validée avant le non-changement) ;
  - constat 7 : `backend/tests/Feature/FollowUps/FollowUpExportDownloadTest.php` (nouveau, groupe « lent »), `frontend/src/followups/followups.test.tsx`.
- Tests ajoutés ou modifiés : `backend/tests/Feature/FollowUps/FollowUpReminderTest.php` (report de date, jalon périmé / notifié), `FollowUpWriteTest.php` (type fourni avec « En cours » inchangé), `FollowUpExportDownloadTest.php`, `frontend/src/followups/followups.test.tsx` (409 puis relecture en échec, focus après enregistrement, export indisponible).

## 2. Points à vérifier

1. **Les 7 constats** : corrigé / partiel / non corrigé. Rejoue tes sondes : report d'un événement vide du 1er janvier au 1er février avec la commande avant et après ; 409 suivi d'une relecture en 500 ; focus après un enregistrement au clavier ; texte de 300 caractères sans espace à 375 px (largeur de la fenêtre ET de la couche modale) ; liste de 51 passages triée par statut ; type final envoyé avec « En cours » déjà enregistré ; mutation de l'indisponibilité de l'export.
2. **Rappels** : la commande et la modification d'un événement peuvent-elles encore se croiser (ordre des verrous, interblocage, transaction longue) ? Un jalon déjà notifié peut-il être perdu ou dupliqué ? Le contrat pour T-41 (décision 17) reste-t-il tenu ?
3. **Fenêtre** : le bouton `aria-disabled` est-il annoncé correctement et jamais actionnable (clic, Entrée, Espace) ? Les valeurs du formulaire repartent-elles bien de l'état relu sans écraser un choix en cours d'une manière trompeuse ?
4. **Tests qui passeraient sans la protection qu'ils vérifient.**
5. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/FollowUps tests/Feature/Events tests/Feature/Exports tests/Feature/Authorization tests/Unit`, PHPStan (`--memory-limit=1G`), `vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-contre-revue.md`

Première ligne : `# Contre-revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; tableau des 7 constats (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
