# Revue du code T-62 — Espace Direction et actualisation automatique

**17 décembre 2026** · `feature/T-62-direction` · base `develop` (`e309979`) · modifications locales, y compris les fichiers non suivis de T-62.

La revue s’appuie sur le CDC (§ 3.1, 3.2 et 5.2), la tâche JD-42, le plan T-62 v1.3 et ses revues. Les cas E-01 à E-17 restent acceptés. La décision du 17/12 réserve l’actualisation automatique du suivi à la liste.

## Constats

### 1. Bloquant — Une écriture différée peut partir avec la session suivante

**Bug confirmé avec un faux serveur.** L’appel retient le numéro de session avant d’attendre le jeton CSRF, puis lit le cookie et lance la requête. Le contrôle du numéro intervient après l’envoi. La relance sur 419 conserve le numéro d’origine mais reprend le même chemin sans le contrôler avant l’envoi. [api.ts:128](../../frontend/src/lib/api.ts#L128) · [api.ts:150](../../frontend/src/lib/api.ts#L150) · [api.ts:165](../../frontend/src/lib/api.ts#L165)

Deux sondes retiennent la réponse du renouvellement CSRF pendant un changement de session. La première observe l’envoi du PATCH initial, la seconde observe un deuxième PATCH après le 419. Dans les deux cas, la promesse finit bien en `stale_session`. Si le compte suivant a le droit d’effectuer l’écriture et que les cookies correspondent à sa session, le serveur peut l’enregistrer à son nom alors que l’interface abandonne la réponse. Le test existant vérifie le numéro de la réponse tardive mais laisse passer une nouvelle requête. [session.test.ts:77](../../frontend/src/lib/session.test.ts#L77)

**Correction minimale.** Vérifier le numéro juste avant chaque envoi, après toute attente du jeton CSRF. Tester le nombre d’appels HTTP dans les deux cas, ainsi que la relance normale lorsque le numéro est inchangé.

**À corriger dans T-62.** Course rare qui touche aux écritures et à leur attribution. Le client est partagé avec les autres écrans, notamment ceux que T-40b peut retoucher.

### 2. Majeur — La fin d’une ancienne opération relit le suivi de la nouvelle session

**Bug confirmé.** L’enregistrement du statut traite `stale_session` comme une erreur d’enregistrement, puis invalide les requêtes du suivi dans `finally`, y compris après la purge du cache. [FollowUpsPage.tsx:697](../../frontend/src/pages/FollowUpsPage.tsx#L697) · [FollowUpsPage.tsx:710](../../frontend/src/pages/FollowUpsPage.tsx#L710)

Sur un scénario fictif, une CME enregistre un statut et sa réponse reste en attente. Une seconde CME ouvre le même suivi et commence un commentaire. La réponse du premier enregistrement arrive après le changement de session. Elle déclenche un GET de la liste et un GET de la fiche pendant la saisie de la seconde CME. Le brouillon reste présent si la fiche répond 200 dans ce scénario. L’ancienne opération pilote tout de même les lectures de la nouvelle session.

**Correction minimale.** Traiter les abandons de session et les annulations comme des fins silencieuses. Conditionner les effets de fin d’opération à la session qui les a lancés, y compris l’invalidation et la relecture. Conserver les relectures pour un enregistrement ou un 409 de la session courante.

**À corriger dans T-62.** Course rare qui touche à l’isolation des sessions et à la protection d’une saisie.

### 3. Majeur — La fiche de suivi ouverte se relit automatiquement à la reconnexion

**Bug confirmé.** La requête du détail hérite de la relecture à la reconnexion de TanStack Query. Les options qui désactivent cette relecture et les nouvelles tentatives sont actuellement limitées à la liste. La fiche masque le formulaire si le détail répond 404. [followups/api.ts:251](../../frontend/src/followups/api.ts#L251) · [followups/api.ts:260](../../frontend/src/followups/api.ts#L260) · [FollowUpsPage.tsx:524](../../frontend/src/pages/FollowUpsPage.tsx#L524)

Dans la sonde, une CME tape un commentaire puis le réseau revient. Le détail repart automatiquement, la liste ne repart pas et une réponse fictive 404 fait disparaître le champ contenant le brouillon avant tout envoi. La perte se reproduit par reconnexion, alors que le cas E-17 accepté porte sur une relecture demandée.

**Correction minimale.** Désactiver la relecture à la reconnexion et les tentatives automatiques de la requête de détail. Garder la lecture à l’ouverture, les relectures après écriture ou conflit et le bouton de nouvel essai. Ajouter un test de reconnexion avec un brouillon et décompter les GET.

**À corriger dans T-62.** Une reconnexion peut survenir pendant une saisie. Elle peut effacer un brouillon et enfreint la décision sur la fiche ouverte.

### 4. Majeur — Le tableau de bord lance des requêtes dépendantes quand l’onglet est masqué

**Bug confirmé par deux sondes.** Le cycle explicite vérifie la visibilité après chaque réponse, mais les requêtes TanStack Query s’activent aussi directement via `noCurrent` et `latest`. Le catalogue utilisé par le tableau de bord conserve en plus les réglages par défaut de nouvelle tentative et de reconnexion. [DashboardPage.tsx:52](../../frontend/src/pages/DashboardPage.tsx#L52) · [DashboardPage.tsx:71](../../frontend/src/pages/DashboardPage.tsx#L71) · [statsApi.ts:358](../../frontend/src/stats/statsApi.ts#L358) · [App.tsx:5](../../frontend/src/App.tsx#L5)

- Masquer l’onglet pendant la relecture du courant puis répondre sans événement courant. Le GET du catalogue et le GET des chiffres de repli partent alors que l’onglet reste masqué.
- Partir d’un repli déjà affiché et masquer l’onglet pendant la relecture du catalogue. Si sa réponse désigne un nouvel événement, le GET de ce nouveau repli part avant le retour. Le test existant maintient le même événement de repli, donc il ne déclenche pas cette activation. [stats.test.tsx:802](../../frontend/src/stats/stats.test.tsx#L802)

**Correction minimale.** Faire partir les lectures dépendantes d’un cycle périodique depuis ce cycle. Vérifier la visibilité, la saisie et la validité du cycle avant chaque envoi, puis reprendre une seule fois au retour. Désactiver les tentatives et la relecture à la reconnexion du catalogue lorsqu’il est utilisé par le tableau de bord. Tester les deux bascules avec décompte des appels.

**À corriger dans T-62.** Le défaut se reproduit à chaque bascule de ce type pendant une interruption. Il expose des lectures et une mise à jour de l’affichage hors des conditions d’actualisation convenues.

### 5. Majeur — Le tableau de bord peut conserver un événement périmé sans avertissement

**Bugs confirmés.** Un échec de la relecture du catalogue est ignoré quand des chiffres sont déjà affichés. Le cycle peut repartir des options en cache, relire l’ancien repli et avancer son heure de mise à jour. Lorsque le catalogue répond avec succès sans aucun événement, l’affichage ne retire pas non plus l’ancien repli car `shown` n’est mis à jour qu’en présence d’un candidat. [DashboardPage.tsx:59](../../frontend/src/pages/DashboardPage.tsx#L59) · [DashboardPage.tsx:77](../../frontend/src/pages/DashboardPage.tsx#L77) · [DashboardPage.tsx:141](../../frontend/src/pages/DashboardPage.tsx#L141) · [DashboardPage.tsx:160](../../frontend/src/pages/DashboardPage.tsx#L160)

Deux sondes partent d’un repli affiché. Avec un 503 sur le catalogue, aucun avertissement n’apparaît. Avec un catalogue vide reçu avec succès, l’événement reste affiché au lieu de l’état vide. Cette seconde transition est possible après la suppression du dernier événement, s’il est non courant, non archivé et sans passage. [EventService.php:196](../../backend/app/Services/Events/EventService.php#L196)

**Correction minimale.** En cas d’échec d’une étape nécessaire, conserver la dernière réponse complète et son heure avec le bandeau d’actualisation. Quand les deux lectures réussies confirment l’absence de tout événement, passer à l’état vide et retirer le lien de l’ancien événement.

**À corriger dans T-62.** Le défaut porte sur la fraîcheur et le périmètre des chiffres de pilotage.

### 6. Mineur — Le lien détaillé peut ouvrir un autre événement que celui affiché

**Bug confirmé par inspection et par l’assertion existante sur l’adresse.** Lorsque le tableau de bord affiche l’événement courant A, son lien ouvre `/statistiques` sans identifiant. Si l’administrateur rend B courant avant le clic et avant la prochaine relecture, les statistiques s’ouvrent sur B alors que le tableau de bord présente encore A. Le lien en mode repli porte déjà un identifiant. [DashboardPage.tsx:88](../../frontend/src/pages/DashboardPage.tsx#L88) · [stats.test.tsx:720](../../frontend/src/stats/stats.test.tsx#L720) · [CURRENT_TASK.md:23](../tasks/CURRENT_TASK.md#L23)

**Correction minimale.** Construire le lien à partir des identifiants de la réponse affichée dans les deux modes. Couvrir un changement de courant entre l’affichage et le clic.

**À corriger dans T-62.** La fenêtre de concurrence est courte, mais elle peut conduire à consulter ou exporter les données d’un autre événement.

## Points vérifiés sans remarque

- **Autorisations Laravel.** La Direction accède aux vues statistiques selon leurs permissions et à l’export selon les droits cumulés applicables. L’entreprise et l’apprenant restent exclus de ces routes. La suite couvre les permissions retirées, les écritures refusées et la matrice des cinq rôles. [routes/api.php:259](../../backend/routes/api.php#L259) · [StatsAccessTest.php:28](../../backend/tests/Feature/Stats/StatsAccessTest.php#L28) · [StatsExportAccessTest.php:62](../../backend/tests/Feature/Exports/StatsExportAccessTest.php#L62)
- **Confidentialité des entreprises.** La liste et la fiche de consultation utilisent une liste blanche, avec les contacts et le carnet des recruteurs. Le nom est le seul champ recherché, un filtre d’état de compte est refusé et la clé du cache de gestion est distincte. Les tests vérifient les clés exactes et forcent une entrée de gestion préexistante dans le cache client. [CompanyReadResource.php:24](../../backend/app/Http/Resources/CompanyReadResource.php#L24) · [CompaniesDirectionTest.php:54](../../backend/tests/Feature/Companies/CompaniesDirectionTest.php#L54) · [companies.test.tsx:311](../../frontend/src/companies/companies.test.tsx#L311)
- **Lecture seule.** Les routes, le menu et les permissions d’écran ont été relus pour le tableau de bord, les statistiques, les entreprises, les apprenants et CV, le programme et le suivi. Les commandes d’écriture restent réservées aux permissions de gestion. Les exports et la consultation documentaire suivent leurs permissions dédiées.
- **Contrôles nominaux.** Les tests couvrent l’échéance, le focus, les éditions déclarées, l’arrêt sur 401 ou 403, le démontage, le courant à zéro, le repli sur une archive et l’ouverture sans événement. La purge de session, les anciennes réponses HTTP et l’abandon d’un export pendant la lecture de son fichier sont également couverts. [autoRefresh.test.tsx:42](../../frontend/src/lib/autoRefresh.test.tsx#L42) · [stats.test.tsx:733](../../frontend/src/stats/stats.test.tsx#L733) · [session.test.ts:39](../../frontend/src/lib/session.test.ts#L39)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Stats tests/Feature/Companies tests/Feature/Exports tests/Feature/Authorization` | 358 réussis, 2 234 assertions, 482,44 s, code 0 |
| PHPStan (`--memory-limit=1G`) | Aucune erreur, code 0 |
| Pint (`--test` sur les 9 fichiers PHP de T-62) | 9 fichiers conformes, code 0 |
| `npm run lint` | Code 0 |
| `npx vitest run` | 29 fichiers, 482 tests réussis, 72,63 s, code 0 |
| `npm run build` | TypeScript et Vite réussis, code 0. Avertissement de taille du bundle |
| Sondes Vitest ponctuelles avec faux serveur | 8 scénarios reproduits, hors des 482 tests de la suite |
| Chromium avec données fictives, à 375 et 1 280 px | Liste et fiche Entreprises sans débordement horizontal. Focus à l’ouverture, boucle Tab, fermeture par Échap et retour au bouton vérifiés. Erreur 404 de fiche et absence de requête d’écriture vérifiées |

La recette de cette revue a porté sur la liste et la fiche Entreprises avec une API simulée dans Chromium. La suite `npm run e2e` n’a pas été lancée. Le contrôle `git diff --check` global signale une ligne vide en fin de `docs/PROGRESS.md` (ligne 1176).

## Verdict

**À reprendre.** La possibilité de transmettre une écriture sous la session suivante justifie à elle seule de différer la fusion. Les relectures hors des conditions convenues et les états périmés du tableau de bord demandent aussi une correction dans T-62.
