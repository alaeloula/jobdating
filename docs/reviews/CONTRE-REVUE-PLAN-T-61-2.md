# Contre-revue du plan T-61 (2e passage) — Exports CSV et Excel, journal des exports

**8 décembre 2026 · Plan v1.2 · `feature/T-61-export` · HEAD et base `develop` à `774cb82`.**

**Plan à revoir.** Au niveau transactionnel zéro, le déroulement proposé fonctionne sur MySQL 8 avec le connecteur Laravel installé. La branche prévue pour une transaction externe permet toutefois d’envoyer les données avant que la ligne du journal soit durable. Ce cas touche directement la garantie RG-EXP-06. La correction peut rester limitée au point d’entrée du téléchargement.

## Suivi des corrections

Lecture du plan au regard de la tâche courante, des deux rapports précédents, d’AGENTS.md, de CLAUDE.md et des règles du CDC sur les exports, leur traçabilité et les comparaisons écran/fichier.

| Constat de la contre-revue v1.1 | État dans le plan | Motif |
| --- | --- | --- |
| 1. Accès aux commentaires du CSV Détail | Traité | Les lignes 67, 85 et 95 exigent aussi `stats.learners`, prévoient son retrait isolé et conditionnent le menu aux droits. Le serveur cumule les permissions du volet apprenant avec celles de l’export. |
| 2. Instantané Laravel et concurrence | Partiel | La décision 13 place les lectures, y compris la résolution de l’événement courant, les relations Eloquent et les morceaux, sur la connexion par défaut dans la même transaction. Le test à deux connexions avec `DatabaseMigrations` est réaliste. Restent les transactions externes et la reconnexion entre le réglage et le début de la transaction (constats 1 et 2). |
| 3. Dossier supprimé avant le callback | Traité pour le GET normal | La décision 11 prévoit une allocation explicite et le transfert au callback. La ligne 87 teste la consommation après le retour du contrôleur. La trace signifie désormais « fichier préparé pour téléchargement ». Le cas où le framework saute le callback est décrit au constat 3. |
| 4. Faux rejet des CSV compressés | Traité | La décision 10 compare le Blob décodé à `X-Export-Size`. La sonde Chromium confirme que cet en-tête est lisible sur la même origine. En son absence, le plan autorise explicitement un téléchargement sans cette vérification (constat 4). |
| 5. Nom de feuille invalide après troncature | Traité | Les lignes 24 et 84 valident le nom final, réservent la place du suffixe et comparent sans distinction de casse avec l’ensemble des feuilles, y compris les feuilles fixes. Le test vise aussi l’apostrophe à la limite des 31 caractères. |
| 6. Détail incomplet dans la fixture | Traité | La ligne 79 ajoute dans les tests d’export un passage compté de D désactivé et un passage compté sans évaluation de F supprimé. Le passage annulé de F reste le témoin d’exclusion. Les valeurs attendues sont écrites à la main pour les deux formats. |

**Points encore partiels de la première revue.** Pour le flux, l’ordre et le sens du journal sont désormais explicites, avec la réserve sur sa durabilité au constat 1. Pour les noms de feuilles, la correction est complète. Pour les oracles et la cohérence, la couverture des données est précisée et le scénario de concurrence est vérifiable sur des données validées. Les réserves restantes portent sur les conditions d’ouverture de la transaction. Les deux questions initiales ont une réponse, y compris l’unité de `row_count` qui exclut mentions, en-têtes et lignes Total.

## Constats

**1. Majeur — Une transaction externe peut annuler la trace après la sortie du fichier.** Décisions 11 et 13, lignes 21 et 23, § 2.1 lignes 35–37 et § 2.5 ligne 88. À un niveau supérieur à zéro, la v1.2 exécute la préparation dans la transaction de l’appelant et lui laisse la responsabilité du commit. L’insertion suivante sur la même connexion reste donc sous son contrôle. Un savepoint ou la réussite de l’INSERT ne rend pas la trace durable. L’isolement des lectures dépend aussi de la transaction héritée.

**Scénario vérifié sur les dépendances.** Une connexion Laravel ouvre une transaction, insère une trace, puis une réponse Symfony émet six octets. L’appelant annule ensuite sa transaction. La seconde connexion compte **zéro ligne** dans le journal. C’est une contradiction du contrat proposé pour ce chemin, sans indication qu’une route actuelle de production soit déjà enveloppée de cette manière.

**Correction minimale.** Exiger le niveau zéro à l’entrée du téléchargement HTTP, avant l’allocation du dossier. En présence d’une transaction externe, refuser la sortie sans valider ni annuler la transaction de l’appelant. La préparation seule peut rester testable sous `RefreshDatabase`. Tester les téléchargements réels avec des fixtures validées et vérifier, depuis une seconde connexion, que la trace est visible **avant** la consommation du premier octet. Retester également le refus sous transaction externe. Cas rare en production, courant avec les fixtures transactionnelles, à régler dans T-61 pour tous les futurs utilisateurs du runner.

**2. Mineur — Une reconnexion au démarrage perd les caractéristiques de la prochaine transaction.** Décision 13 ligne 23. `SET TRANSACTION` configure une session MySQL. Dans `ManagesTransactions.php:185`, Laravel peut se reconnecter après une perte de connexion au début de la transaction et rejouer le début sur un nouveau PDO. Ce chemin ne rejoue pas le réglage précédent.

**Scénario vérifié.** Avec un défaut de session `READ COMMITTED` sur l’instance jetable, l’expiration de la connexion entre le `SET` et le début de la transaction a entraîné un changement de PDO. Deux lectures entrecoupées d’une écriture validée ont renvoyé **3 puis 4**. Une écriture témoin dans la transaction a réussi. Avec un défaut serveur `REPEATABLE READ`, la perte du mode lecture seule peut subsister même si les deux lectures restent cohérentes.

**Correction minimale.** Retenir le PDO sur lequel le réglage a effectivement réussi, puis vérifier son identité en entrant dans la closure transactionnelle, avant la première lecture métier. En cas de remplacement, annuler la tentative, libérer le temporaire et renvoyer l’erreur prévue, ou reprendre depuis le réglage sur la nouvelle connexion. Éviter qu’une reprise automatique commence directement à `beginTransaction()` sans cette vérification. Fenêtre rare, mais elle concerne tous les exports et mérite un test ciblé dans T-61.

**3. Mineur — Un HEAD peut laisser le dossier préparé jusqu’au balayage.** § 2.1 lignes 34–38 et § 2.4 lignes 66–71. Laravel enregistre HEAD avec GET (`Router.php:158`). Pour HEAD, Symfony prépare une réponse sans corps. Dans la sonde locale, `prepare(HEAD)` suivi de `sendContent()` a exécuté le callback **zéro fois**. Si le runner se déclenche, il peut donc préparer un fichier et insérer sa trace, puis laisser le dossier privé au balayage après 55 minutes. Aucun contenu n’est envoyé dans ce cas.

**Correction minimale.** Traiter HEAD avant la préparation, avec une réponse sans fichier, sans ligne de journal et sans allocation. Conserver le nettoyage de préparation jusqu’au transfert effectif de responsabilité, fermer le descripteur avant de libérer le dossier, et garder le balayage pour les interruptions. Ajouter un test HTTP HEAD qui vérifie dossier et journal. Cas occasionnel, sans incidence sur le calcul T-60, commun aux trois routes d’export.

**4. Mineur — L’en-tête absent réduit la garantie de détection d’un fichier incomplet.** Décision 10 ligne 20 et § 3 ligne 98. Le comportement prévu est déterminé. Quand `X-Export-Size` manque, le navigateur avertit dans la console et enregistre le Blob. Si un intermédiaire présente un corps raccourci comme un HTTP 200 correctement terminé, la lecture peut réussir. L’application ne connaît alors plus la longueur du fichier préparé. Le texte « fichier incomplet » laisse attendre une détection plus large que celle possible.

**Correction minimale.** Aligner le contrat et le test sur la décision validée en distinguant « taille vérifiée », « lecture interrompue » et « taille indisponible ». Si l’intégrité vérifiée est obligatoire pour autoriser l’enregistrement, faire échouer ce dernier cas dans la page. En même origine, une absence de l’en-tête attendu est exceptionnelle. La précision peut être reportée sans incidence sur les autres tâches si le téléchargement sans vérification est accepté.

## Points vérifiés sans remarque

- Le connecteur du projet hérite de `PDO::ATTR_EMULATE_PREPARES = false` et sa configuration MySQL ne le remplace pas. Sur MySQL **8.0.46**, la commande exacte `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY` a réussi avec `statement()` et `unprepared()`. Pour chaque essai, le premier PDO a lu deux fois la même valeur malgré un commit intermédiaire sur le second PDO (**1/1**, puis **2/2**). MySQL a refusé l’écriture témoin avec le code **1792**. Le réglage fonctionne donc avec la préparation native sur la version testée.
- À l’entrée au niveau zéro, le séquencement du runner permet de fermer le writer, rouvrir le fichier, mesurer sa taille, valider le journal puis donner le descripteur au callback. Un échec de préparation ou d’insertion intervient avant la réponse fichier. Une coupure après commit laisse une trace dont le libellé reste exact, même si le navigateur n’a reçu aucun octet.
- Sur une page servie en boucle locale, Chromium a reçu un corps gzip de **33 octets**, lu `X-Export-Size: 1200` et produit un Blob de **1 200 octets**. Avec le même corps et sans cet en-tête, `headers.get()` a renvoyé `null`. Le chemin d’API relatif du projet permet cette lecture en même origine.
- La matrice distingue les CSV agrégés, le CSV Détail et le classeur complet. Les tests prévus couvrent le retrait de permission, le périmètre de l’entreprise, les mentions sur les six combinaisons, les passages répétés et la neutralisation des textes. La recette prévoit la consultation TRA-01/TRA-02 et l’ouverture des fichiers fictifs dans Excel et LibreOffice.

## Contrôles et verdict

Les sondes ont utilisé les dépendances PHP installées, Chromium et un conteneur MySQL 8 jetable avec une base synthétique `review_scratch` en mémoire temporaire. Le conteneur a été arrêté et supprimé. Aucun accès aux bases du projet, au classeur réel ni aux fichiers exclus. `git diff --check` a réussi avec l’avertissement LF/CRLF sur `CURRENT_TASK.md`. Les sondes vérifient les mécanismes dont dépend le plan. Les suites applicatives T-61 et la recette des fichiers relèvent de la future implémentation.

**Plan à revoir.** Le point déterminant est la durabilité du journal avant la remise de la réponse. Une garde au niveau transactionnel zéro et un contrôle depuis une seconde connexion rendent cette garantie vérifiable.
