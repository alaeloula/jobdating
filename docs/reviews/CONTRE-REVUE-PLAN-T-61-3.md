# Contre-revue du plan T-61 (3e passage) — Exports CSV et Excel, journal des exports

**8 décembre 2026 · Plan v1.3 · Branche `feature/T-61-export` · HEAD et base `develop` à `774cb82`.**

**Plan validé après corrections mineures.** Les quatre constats du deuxième passage sont traités. Dans les chemins de téléchargement décrits aux lignes 34 à 39, je n’ai identifié aucun cas où le corps du fichier peut être envoyé avant la validation durable de sa trace. Une réserve subsiste sur le **nombre** de traces si la connexion tombe pendant la confirmation de l’insertion.

## Suivi du deuxième passage

| Constat précédent | État | Vérification |
| --- | --- | --- |
| 1. Annulation de la trace par une transaction externe | **Traité** | Les décisions 11 et 13 refusent le téléchargement avant allocation si le niveau transactionnel est supérieur à zéro. La préparation seule reste utilisable dans un test transactionnel. La sonde de refus a laissé la transaction de l’appelant au niveau 1, son écriture invisible à la seconde connexion et le compteur d’allocations à zéro. |
| 2. Reconnexion après le réglage de l’instantané | **Traité** | La ligne 23 exige l’identité du PDO qui a reçu le réglage et de celui utilisé au début de la transaction. Le remplacement simulé avant le début de la transaction a déclenché le refus avant la lecture métier. Le descripteur a été libéré, le niveau est revenu à zéro et aucun journal supplémentaire n’a été écrit. |
| 3. Dossier abandonné lors d’un HEAD | **Traité** | Les lignes 35 et 91 placent le 405 avant toute préparation. C’est nécessaire car `Router::get()` enregistre aussi HEAD. Le test de route peut appeler `head()` avec un compte autorisé, vérifier 405 et `Allow: GET`, puis vérifier que l’allocateur n’a jamais été appelé et que le journal est vide. La sonde de la garde a donné 405 avant allocation. |
| 4. Taille indisponible côté navigateur | **Traité** | Les lignes 20 et 102 imposent un refus en cas d’en-tête absent, de lecture interrompue ou de longueur différente. En Chromium, le contrôle proposé a accepté 1 400 octets décodés annoncés à 1 400, refusé 12 octets annoncés à 1 400 et refusé un corps complet dont l’en-tête manquait. |

## Nouveau constat

**1. Mineur — Une confirmation d’insertion perdue peut produire deux traces pour un seul fichier.** Plan § 2.1, lignes 37–39, schéma § 2.3 ligne 59 et test § 2.5 ligne 93. Le plan demande une ligne par export et prévoit zéro ligne lors d’une erreur d’insertion. Il ne distingue pas un rejet par MySQL d’une perte de connexion après validation côté serveur.

**Scénario et impact.** L’insertion en autocommit réussit, puis la connexion tombe avant que le client reçoive sa confirmation. Hors transaction, Laravel peut se reconnecter et rejouer la requête (`backend/vendor/laravel/framework/src/Illuminate/Database/Connection.php:994`). Le schéma ne définit aucune clé unique par tentative. Sur MySQL jetable, après une insertion réelle, j’ai simulé la perte de confirmation à la sortie de `PDOStatement::execute()`. Un seul appel à `MySqlConnection::insert()` a produit **deux lignes validées**, comptées depuis un autre PDO. La reprise est confirmée par la sonde. Sa survenue en exploitation dépend d’une panne dans cette fenêtre. Le journal pourrait compter deux préparations pour un seul fichier.

**Correction minimale.** Placer l’insertion dans une courte transaction d’écriture Laravel avec une seule tentative, après fermeture de la transaction de lecture. Autoriser le flux uniquement après le retour réussi du commit. En cas de confirmation de commit perdue, libérer le fichier et ne rien envoyer. Préciser qu’une trace de préparation peut alors exister. Si une reprise de l’écriture est souhaitée, attribuer à la tentative un identifiant unique en base et le réutiliser lors de la reprise. Ajouter au test de rejet d’insertion un cas de perte de confirmation, avec au plus une trace et aucun envoi en cas d’issue incertaine.

**Rareté et report.** Panne rare, sans incidence sur les calculs ni sur l’absence de sortie non tracée. La précision concerne le journal commun aux futurs exports. Elle est assez localisée pour être intégrée à T-61.

## Points vérifiés sans remarque

- Le seul chemin de sortie prévu exige un GET autorisé, une entrée au niveau transactionnel zéro, un fichier fermé puis rouvert avec taille vérifiée, et une insertion validée avant la remise de la réponse. Les erreurs de préparation libèrent le temporaire. Une interruption de transport après validation conserve une trace dont le libellé « fichier préparé pour téléchargement » reste exact.
- Le test de durabilité est réalisable avec `DatabaseMigrations`, des fixtures validées et deux PDO distincts. Dans la sonde, après création d’une `TestResponse`, le second PDO voyait **une trace** alors que le callback avait été appelé **zéro fois**. `streamedContent()` a ensuite produit les six octets attendus et déclenché la libération. La vérification de visibilité doit précéder toute assertion qui consomme le flux.
- Pour simuler la reconnexion de façon déterministe, la sonde a utilisé `beforeStartingTransaction()` pour remplacer le PDO entre le réglage et l’ouverture de la transaction. Les assertions PHPUnit ont vérifié le rejet et le nettoyage. Le test concurrent prévu ligne 92 garde un objectif distinct et vérifie les valeurs visibles depuis l’instantané.
- La matrice de permissions, les filtres partagés, les oracles du Détail, la neutralisation et les cas des onglets Excel restent couverts par le plan. Le scénario entreprise prévoit toujours la vérification du CSV téléchargé depuis « Mes passages ».

## Portée des contrôles

Relecture du plan v1.3, du rapport du deuxième passage et des mécanismes installés de Laravel, PHPUnit et Symfony. Les sondes PHP ont exercé un modèle minimal du déroulement proposé sur **MySQL 8.0.46**, dans une base synthétique en conteneur jetable. Le conteneur a été supprimé. La sonde Chromium a utilisé une réponse gzip servie en boucle locale. Aucun accès aux bases du projet ni aux fichiers exclus. `git diff --check` a réussi avec l’avertissement LF/CRLF sur `CURRENT_TASK.md`.

Le verdict porte sur le plan. Les routes T-61, le nettoyage de leurs véritables dossiers et l’enregistrement des fichiers par leur interface devront être vérifiés sur l’implémentation.
