# Prompt de 2e contre-revue Codex — code de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du code** de T-44, après corrections. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-44-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests. N'appelle jamais l'API réelle de la plateforme CME. Tests backend uniquement sur la base de test, **une seule suite à la fois**. `npm run e2e` seulement si aucune autre exécution n'est en cours. Dans un navigateur, uniquement des données **fictives**, jamais le serveur local branché sur `jobdating`.

**Rappel du point de prudence (décision 15)** : le recruteur est **facultatif** ; un passage « Concluant » sans recruteur ne doit jamais être perdu, masqué ni déformé.

## 1. Ce qui est à revoir

- Branche `feature/T-44-suivi-passages`, base `develop` (`dc20353`), **non commitée**. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.
- Revues précédentes : `docs/reviews/REVIEW-T-44-suivi.md`, `docs/reviews/REVIEW-T-44-contre-revue.md` (« À fusionner après corrections mineures » : 3 nouveaux constats mineurs, constat initial 2 partiel). Corrections décrites dans `docs/PROGRESS.md` (fin de l'entrée T-44) ; contrat pour T-41 complété dans `docs/tasks/PLAN-T-44.md` (décision 17, ajout du 15/12).
- Fichiers corrigés ou ajoutés :
  - nouveau constat 1 (et constat initial 2) : `frontend/src/pages/FollowUpsPage.tsx` (`StatusEditor` : instant de réception du 409, relecture relancée avec annulation de la lecture en cours, déblocage seulement par une lecture réussie postérieure) ;
  - nouveau constat 2 : même composant (choix en cours gardé si l'état enregistré change, avertissement « modifié par quelqu'un d'autre », boutons « Garder mon choix » et « Voir le nouvel état », aucun envoi avant le choix) ;
  - nouveau constat 3 : `backend/tests/Feature/FollowUps/FollowUpExportDownloadTest.php` (fichier temporaire renommé puis supprimé) ;
  - conseils sur les rappels : `backend/tests/Feature/FollowUps/FollowUpConcurrencyTest.php` (deux tests à deux connexions : commande pendant un report, report pendant la commande ; jalons des autres événements mémorisés la veille pour isoler l'événement reporté).
- Tests modifiés : `frontend/src/followups/followups.test.tsx` (lecture terminée avant le 409, choix en cours gardé puis envoyé avec la nouvelle révision, « Voir le nouvel état »).

## 2. Points à vérifier

1. **Les 3 nouveaux constats et le constat initial 2** : corrigé / partiel / non corrigé. Rejoue tes sondes Chromium (lecture intercalée avant le 409 puis 500 ; choix « Abandonné » non enregistré pendant qu'une collègue enregistre « Concluant / CDD », puis ajout d'un commentaire) et vérifie qu'aucun fichier `t44-csv*` ne reste.
2. **Choix en cours** : l'avertissement est-il clair et accessible (annonce, focus, clavier) ? « Garder mon choix » envoie-t-il bien la révision et le statut que l'utilisateur vient de voir ? Le formulaire repart-il sans bruit de l'état relu quand il n'a pas été modifié, ou après son propre enregistrement ? Cas d'un nouveau changement distant pendant que l'avertissement est affiché.
3. **Relecture après 409** : la relance avec annulation de la lecture en cours peut-elle laisser le bouton bloqué à tort (relecture réussie mais non prise en compte), ou se combiner mal avec la relecture générale lancée après chaque essai ?
4. **Tests de concurrence des rappels** : prouvent-ils vraiment l'attente du verrou de l'événement dans les deux ordres (une mutation retirant le verrou de la commande doit les faire échouer) ?
5. **Tests qui passeraient sans la protection qu'ils vérifient.**
6. Signale aussi **tout autre défaut évident**.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Backend : `docker compose run --rm -T php php artisan test tests/Feature/FollowUps tests/Feature/Events tests/Feature/Exports tests/Feature/Authorization tests/Unit`, PHPStan (`--memory-limit=1G`), `vendor/bin/pint --test`. Frontend (dans `frontend/`) : `npm run lint`, `npx vitest run`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-44-contre-revue-2.md`

Première ligne : `# 2e contre-revue du code T-44 — Suivi des passages par l'équipe CME`.

En-tête (date, branche, base) ; tableau des constats suivis (corrigé / partiel / non corrigé, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
