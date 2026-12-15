# 2e contre-revue du code T-44 — Suivi des passages par l'équipe CME

15 décembre 2026 · Branche `feature/T-44-suivi-passages` · Base `develop` `dc20353` · Corrections non commitées.

Revue des corrections de `REVIEW-T-44-contre-revue.md`, du formulaire de statut, des tests de concurrence et du contrat de rappel complété dans la décision 17 du plan.

## Suivi des constats

| Constat suivi | État | Vérification |
| --- | --- | --- |
| Contre-revue 1 — Une lecture antérieure au 409 pouvait débloquer le formulaire | **Partiel.** | Dans Chromium, une réponse de détail intercalée avant le 409, puis des 500, laisse le bouton désactivé et ne déclenche aucun renvoi périmé. La relance réussie permet ensuite de soumettre la révision 1 et le statut attendu « Concluant ». Deux horodatages égaux réintroduisent toutefois le défaut, voir le constat 1 ci-dessous. |
| Contre-revue 2 — Le choix de statut en cours disparaissait silencieusement | **Corrigé pour les données.** | « Abandonné » reste sélectionné lorsque le suivi passe à « Concluant / CDD ». Le message a le rôle `alert` dans l'arbre d'accessibilité. Aucun PATCH avant le choix. « Garder mon choix » permet l'envoi de la révision et du statut lus. « Voir le nouvel état » affiche le CDD et abandonne le brouillon sans PATCH. Un deuxième changement vers le CDI est affiché et l'envoi qui suit porte la révision 2. Le constat 3 concerne le focus après ces actions. |
| Contre-revue 3 — Fichier vide laissé par le test CSV | **Corrigé.** | Le fichier créé par `tempnam()` est renommé, puis le chemin `.csv` est supprimé dans le `finally`. Le test compare les fichiers `t44-csv*` avant et après la lecture. Inspection de `/tmp` dans le conteneur après les deux tests de téléchargement : aucun fichier de ce préfixe. |
| Revue initiale 2 — Révision périmée renvoyée après un 409 puis un 500 | **Partiel.** | Le serveur continue de refuser les anciennes révisions. Le scénario simple et la lecture intercalée passent lorsque les horodatages diffèrent. La relance après erreur fonctionne. Il reste une ambiguïté sur l'origine de la lecture réussie et un double départ après 409, reproduits dans les constats 1 et 2. |

**Recruteur facultatif.** Les changements portent sur la gestion du statut et ses tests. Les jointures de lecture et la position des cellules d'export sont conservées. Dans Chromium, le passage sans recruteur affiche le contact de l'entreprise et peut être relu en « Concluant / CDD » ou « Concluant / CDI ». Les tests de liste et d'export portent également sur un passage Concluant sans recruteur, y compris en CSV et Excel.

## Nouveaux constats

1. **Mineur — Une lecture de la même milliseconde que le 409 est traitée comme postérieure.** Reproduit dans Chromium avec une horloge déterministe. Faire réussir la lecture du détail après un commentaire, encore en révision 0, puis rendre le 409 de la sauvegarde avec le même horodatage et faire échouer toutes les nouvelles lectures. L'écran affiche que l'état actuel est disponible. Entrée produit un deuxième PATCH en révision 0. Le test `updatedAt < conflictAt` accepte l'égalité sans connaître l'ordre réel des réponses. **Correctif.** Autoriser le prochain envoi après le succès de la lecture lancée à la réception du 409 ou d'une relance explicite, en suivant cette lecture par son résultat. La comparaison des heures ne suffit pas à distinguer deux événements de la même milliseconde. **Rare et sans incidence sur T-41.** Le contrôle serveur empêche l'écriture périmée. `frontend/src/pages/FollowUpsPage.tsx:668` et `:683`.

2. **Mineur — La relecture générale écarte la première relecture du détail après le 409.** Reproduit dans Chromium. Le premier GET du détail après le 409 reçoit 200 avec la révision 1. Le GET suivant et ses relances reçoivent 500. L'écran ne prend pas en compte la réponse 200 et laisse Enregistrer désactivé jusqu'à une nouvelle relance manuelle. Le `refetchQueries` ciblé du `catch` est suivi directement par `invalidateQueries` dans le `finally`, qui relance le même détail et écarte le résultat du premier GET. La fonction de lecture ne passe pas de signal d'annulation à `fetch`, ce qui laisse partir le premier appel HTTP. **Correctif.** Déclencher une seule relecture du détail pour le conflit et, si elle est ciblée, exclure ce détail de la relecture générale du même essai. Tester le cas 200 suivi d'un 500 ou vérifier qu'un seul GET du détail part après le 409. **Conditionnel à un conflit et à un échec du deuxième appel, sans impact sur T-41.** `frontend/src/pages/FollowUpsPage.tsx:684` et `:690`, `frontend/src/followups/api.ts:256`.

3. **Mineur — Les deux actions de l'avertissement font sortir le focus de la fenêtre.** Reproduit dans Chromium. Aller au clavier sur « Garder mon choix » ou « Voir le nouvel état », puis valider avec Entrée. Le retrait de l'avertissement démonte le bouton actif et `document.activeElement` devient `BODY`. La fenêtre reste ouverte, mais le contrôle de Tab ne reçoit plus les touches depuis ce bouton. **Correctif.** Transférer le focus vers un contrôle stable de la fenêtre après le choix, par exemple la sauvegarde après « Garder mon choix » et le groupe de statut après « Voir le nouvel état ». Vérifier les deux actions au clavier. **Systématique pour ces actions quand le focus est sur le bouton, sans impact sur T-41.** `frontend/src/pages/FollowUpsPage.tsx:494` et `:740`.

## Rappels, concurrence et couverture

Les tests mémorisent la veille les jalons dus des autres événements pour faire porter l'essai sur l'événement reporté. Le helper `release` vérifie dans `performance_schema.data_lock_waits` que la connexion de l'enfant attend celle du parent. Il observe le couple de connexions sans identifier la ligne SQL verrouillée. Les assertions de fin complètent cette preuve en contrôlant l'absence de l'ancien jalon. La décision 17 prévoit maintenant que T-41 reprenne le verrou de l'événement et vérifie la date théorique du jalon avant de l'envoyer ou de le classer.

La mutation retirant le `lockForUpdate()` de la commande est détectée dans l'ordre **report puis commande**. L'attente est encore observée, mais l'assertion finale échoue car la commande recrée le J+7 du 8 octobre après le report. Voir une attente ne suffit donc pas à prouver que la date a été relue sous verrou avant l'insertion. Dans l'ordre **commande puis report**, le test reste vert avec la mutation. Dans cet ordre, la commande a déjà inséré son jalon quand le report commence. Le test vérifie que le report attend et retire ce jalon. La paire détecte la suppression du verrou explicite grâce au premier ordre. `backend/tests/Feature/FollowUps/FollowUpConcurrencyTest.php:190` et `:213`.

L'écran suit la dernière révision affichée lorsque le formulaire est propre. Un état qui correspond à l'écriture réussie remet lui aussi le formulaire en état propre sans avertissement distant. Les sondes Chromium ont vérifié ces deux transitions, les deux actions de confirmation et un changement distant supplémentaire pendant l'avertissement. Elles ont relevé la structure d'accessibilité du message sans lancer de lecteur d'écran.

Une sonde complémentaire a maintenu la lecture déclenchée par le commentaire en attente jusqu'après la relecture du 409. L'ancien GET a pu répondre, mais sa révision 0 a été ignorée. L'écran a gardé l'état relu et le nouvel envoi a porté la révision 2. L'annulation logicielle protège donc le cache des réponses tardives de cet ancien GET.

Le test de lecture intercalée détecte le retour à l'heure de lecture capturée au départ de la sauvegarde. Il ne fixe pas une horloge commune aux deux réponses, ce qui laisse passer le cas d'égalité du constat 1. Les tests de confirmation déclenchent les boutons au clic et vérifient les valeurs et le PATCH. Ils ne vérifient pas où va le focus après que le bouton actif disparaît.

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T -v /app/storage/app/private/tmp -e APP_ENV=testing -e DB_DATABASE=jobdating_test php php artisan test tests/Feature/FollowUps tests/Feature/Events tests/Feature/Exports tests/Feature/Authorization tests/Unit` | **415 tests réussis, 2 083 assertions**, 746,78 s. Les deux nouveaux tests de concurrence des rappels et les téléchargements HTTP réels ont réussi. |
| Mutation PHP en mémoire retirant le verrou de la commande et ne lançant que les deux tests de rappel, après la suite | **2 tests, 12 assertions, 1 échec attendu et 1 réussite**, 32,418 s. Échec à la ligne 210 pour la recréation de l'ancien jalon. Exécution séparée sur `jobdating_test`. |
| PHPStan `analyse --memory-limit=1G` en Docker | **213 fichiers analysés**, aucune erreur. |
| Pint `--test` en Docker | **342 fichiers conformes.** |
| `npm run lint` | Réussi. |
| `npx vitest run --maxWorkers=2` | **424 tests réussis dans 27 fichiers**, 129,77 s. |
| `npm run build` | Réussi. Vite signale un fragment de 931,52 kB après minification. |
| Mutations Vitest en mémoire | Retour à l'heure capturée au départ de la sauvegarde avec le comparateur d'origine : **1 échec attendu**, 16 tests ignorés. Suppression du `refetchQueries` ciblé, en laissant `invalidateQueries` relire le détail : **17 tests réussis**, ce qui confirme que l'appel ciblé est redondant dans ces scénarios. |
| Chromium avec build local, API fictive et largeur de 375 px | **Huit scénarios aboutis**. Lecture intercalée et reprise après erreur, horodatages égaux, premier GET 200 puis deuxième GET 500, « Garder mon choix », « Voir le nouvel état », formulaire propre, deuxième changement distant et réponse tardive après annulation. Trois défauts reproduits. Le premier lancement de la sonde complémentaire a été arrêté, puis rejoué après correction de l'interception des requêtes. |
| `git diff --check develop` | Réussi. Avertissement de conversion future LF/CRLF sur `CURRENT_TASK.md`. |

Le volume Docker a isolé la racine temporaire des exports pendant les tests backend. `npm run e2e` n'a pas été lancé.

## Verdict

**À fusionner après corrections mineures.** Le choix de statut est conservé, le test CSV nettoie son fichier et la couverture détecte la suppression du verrou des rappels. Il reste à prendre en compte le résultat d'une seule relecture déclenchée après le 409 et à rendre le focus à un contrôle stable après les deux actions de confirmation.
