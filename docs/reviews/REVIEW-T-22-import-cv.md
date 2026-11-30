# Revue du code T-22 — Import des CV depuis la plateforme CME

Date : 30/11/2026. Branche : `feature/T-22-import-cv`. Base : `develop`, commit `9991ca6` (également HEAD). Modifications T-22 non commitées.

## Périmètre

Revue indépendante du diff avec `develop` et des nouveaux fichiers T-22 : client HTTP, lecture ZIP, création et exécution des imports, garde transactionnelle, stockage/historique des CV, contrôleur, routes, migration, nettoyage, intégration React et tests. Références : plan T-22 **v1.2**, décisions 1 à 15, tâche courante, contrat API local, CDC CV-02/CV-04 et RG-CV-01 à 03, maquette `cme-01-cv-apprenants.png`, consignes AGENTS.md et CLAUDE.md.

Les décisions du plan sont conservées. Aucun code applicatif modifié, aucun commit ni push. Seul ce rapport est ajouté au dépôt. Les reproductions complémentaires sont placées dans un répertoire temporaire extérieur au dépôt.

Exclusions respectées : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, vrais CV, Téléchargements et classeur métier. Le contenu de `.env.example` n'a pas été ouvert non plus, conformément à l'interdiction stricte de lire un fichier susceptible de contenir le jeton. Ses valeurs ne sont donc pas certifiées par cette revue. Aucun appel à l'API CME réelle ; données, URL et jeton fictifs dans les simulations.

## Constats

### 1. Majeur — Une réponse trop volumineuse pendant la réception arrête tout l'import

**Bug confirmé par reproduction backend.** Fichiers : `backend/app/Services/Cv/CvImportRunner.php:149`, `:160` et `:83` ; émission de l'erreur dans `backend/app/Services/Cv/HttpCmeCvClient.php:125` et `:138`.

`fetchMany()` est exécuté avant le bloc qui transforme une réponse trop volumineuse en échecs individuels. Si le client détecte le dépassement par `Content-Length` ou pendant la copie du corps, son exception atteint le gestionnaire externe : `failOwned()` termine l'import, sans appeler `advance()`. Seul un dépassement détecté ensuite dans `reconcile()` bénéficie du traitement prévu pour le paquet.

**Reproduction :** sélectionner 101 apprenants fictifs ; abaisser temporairement `services.cme_cv.max_bytes` à 64 octets dans le test ; simuler un ZIP supérieur à cette limite pour le premier paquet. Rétablir la limite normale pour les appels suivants. Le premier appel arrête l'import : les 101 apprenants restent non traités, aucun échec individuel n'est enregistré et le deuxième paquet n'est pas appelé. Le seuil réduit exerce le même chemin que le dépassement de 300 Mo, sans gros fichier.

**Impact :** contradiction directe avec la décision 13 : les apprenants du paquet devraient être en échec « Réponse trop volumineuse », puis le paquet suivant devrait être traité. Le rapport et la poursuite du groupe sont affectés ; les CV existants restent conservés. Ce n'est pas seulement une limitation de performance.

**Correctif minimal :** intercepter spécifiquement `TOO_LARGE` autour de la réception du ZIP, enregistrer les échecs du paquet sous la garde et rendre la main à l'avancement normal. Les erreurs d'indisponibilité doivent continuer à arrêter l'import avec rapport partiel. Ajouter un test traversant réellement le client HTTP, sur au moins deux paquets, avec et sans `Content-Length`.

**Fréquence et suites :** condition rare, mais explicitement prévue ; ce défaut empêche de considérer T-22 conforme. Aucune régression démontrée des passages, évaluations ou exports ; les tâches consommatrices de CV peuvent néanmoins trouver des CV manquants après cet arrêt. À corriger avant fusion.

### 2. Mineur — Le résultat unitaire `invalid` produit un message vide

**Bug confirmé par reproduction React.** Fichiers : `frontend/src/cv/api.ts:105`, `frontend/src/cv/useCvOperations.ts:18` et `:84` ; contrat effectivement produit par `backend/app/Services/Cv/CvService.php:70`.

**Reproduction :** simuler un import unitaire dont la réponse est HTTP 200, `{ "status": "invalid", "data": null }`, cas déjà exercé côté backend lorsqu'un fichier reçu n'est pas un PDF acceptable. Cliquer sur « Importer (CME) ». Le bouton se réactive, mais aucun motif n'est affiché : le type `ImportOneResult` et `IMPORT_TEXT` omettent `invalid`, donc le texte vaut `undefined`. Le résultat est même classé `ok`, puisque seul `missing` est classé en erreur.

**Impact :** l'utilisateur ne sait pas pourquoi le CV n'a pas été importé ; le message annoncé est vide. Le CV courant est conservé et l'historique serveur contient bien l'échec. Le test frontend des résultats unitaires reste vert car il ne fournit pas `invalid`.

**Correctif minimal :** ajouter `invalid` au type et aux textes, afficher « Fichier reçu invalide » avec le style d'erreur et tester ce retour sur une ligne ayant déjà un CV.

**Fréquence et suites :** dépend de fichiers partenaires invalides, donc occasionnel ; aucun impact établi sur les tâches suivantes ou les droits. Report possible comme défaut mineur si explicitement accepté, mais le retour utilisateur demandé reste incomplet.

### 3. Mineur — Une ancienne réponse de création peut remplacer un import plus récent dans le bandeau

**Bug confirmé par reproduction React.** Fichier : `frontend/src/pages/CvPage.tsx:145`.

**Reproduction :** laisser une réponse de POST de création/rejeu idempotent en attente, fermer la confirmation avec « Annuler », puis lancer une nouvelle demande. La nouvelle demande affiche l'import 42 en attente. Livrer ensuite l'ancienne réponse contenant l'import 41 terminé : le bandeau revient au 41 et ne présente plus le groupe actif. Le scénario est possible quand l'ancien import a terminé côté serveur pendant que sa réponse, ou une réponse de rejeu, reste retardée ; il ne suppose pas deux imports actifs simultanés.

`setQueryData(LATEST_IMPORT_KEY, ...)` est exécuté **avant** le contrôle de génération `id !== request.current`. La protection du GET dans `useLatestImport` ne protège pas cette écriture directe du POST.

**Impact :** perte du suivi du groupe actuel, présentation d'un ancien rapport et arrêt possible de son interrogation automatique puisque le cache indique un état final. Le traitement serveur reste intact.

**Correctif minimal :** vérifier la génération avant l'écriture et empêcher toute régression de l'identifiant connu dans le cache. Si une création acceptée après fermeture doit être découverte, invalider la lecture du dernier import plutôt que remplacer aveuglément sa valeur. Ajouter une réponse de POST retardée au test existant des réponses tardives, qui ne couvre que le GET.

**Fréquence et suites :** rare, liée à une réponse lente et à l'enchaînement des confirmations ; aucun impact démontré sur les tâches suivantes. Report envisageable comme mineur, mais l'exigence explicite d'ignorer les anciennes réponses n'est pas satisfaite dans ce chemin.

### 4. Mineur — Les protections de configuration ne sont pas relues avant le second envoi

**Écart confirmé dans la configuration courante du processus ; occurrence en exploitation conditionnelle.** Fichier : `backend/app/Services/Cv/HttpCmeCvClient.php:53`.

**Reproduction isolée :** activer le client avec URL et jeton fictifs ; simuler une première réponse 503 dont le callback passe `services.cme_cv.enabled` à `false` ; fournir ensuite un PDF simulé. Résultat : **deux appels**, PDF retourné, configuration finale désactivée. `guard()` est appelé une fois avant la boucle ; URL et jeton sont également capturés une fois.

**Impact :** écart avec le contrôle « à chaque envoi » demandé par le plan et annoncé dans le commentaire du client. Une modification effective de la configuration du processus entre tentatives n'empêche pas le second envoi. Cette reproduction ne prétend pas qu'éditer `.env` recharge automatiquement un worker en cours, ni qu'un secret réel a été divulgué.

**Correctif minimal :** appeler `guard()` dans la boucle, après l'attente éventuelle et juste avant chaque requête ; tester la désactivation et la suppression du jeton entre tentatives.

**Fréquence et suites :** rare et dépendant d'un changement de configuration effectivement visible du processus ; pas d'impact identifié sur les tâches suivantes. Peut être reporté comme écart mineur si accepté.

### 5. Mineur — Une rupture réseau après les en-têtes ne bénéficie pas du nouvel essai

**Bug confirmé par simulation de flux.** Fichier : `backend/app/Services/Cv/HttpCmeCvClient.php:95` ; conversion de l'erreur de lecture en `CmeUnavailable` à `:144`.

**Reproduction isolée :** retourner une réponse 200 avec un flux PSR dont `read()` lève une exception de lecture, comme lors d'une rupture ou d'un délai dépassé pendant la réception. Prévoir un second envoi simulé valide. Résultat : **un seul appel**, erreur interne `indisponible`. Le traitement des erreurs réseau réessayables entoure uniquement `post()`, alors que `stream: true` reporte la lecture du corps à `copyBody()`, hors de ce traitement.

**Impact :** un incident transitoire en cours de téléchargement fait échouer immédiatement l'import unitaire ou arrête le groupe, au lieu de bénéficier de l'unique nouvel essai prévu. Aucun fichier partiel n'est adopté ; les CV actuels sont préservés.

**Correctif minimal :** inclure les erreurs transitoires de réception dans le même budget de deux tentatives, distinguer celles-ci des erreurs locales de disque, nettoyer le fichier partiel et ne pas réessayer `TOO_LARGE`, les erreurs de configuration ou les refus d'accès. Ajouter un flux qui échoue à la première lecture puis réussit au second envoi.

**Fréquence et suites :** occasionnel sur réseau instable ; aucun impact structurel établi sur les tâches suivantes. Report possible comme mineur, avec une robustesse inférieure au plan.

## Points vérifiés sans autre remarque

- Routes protégées par authentification et `cv.upload`, réservées aux rôles administrateur/CME ; traitement distinct des comptes supprimés ; auteur du groupe relu avant traitement du paquet.
- Création sous verrou nommé, y compris table vide ; `request_key` lié à l'auteur et à la demande normalisée ; liste d'identifiants figée, plafond de 2 000 et paquets de 100.
- Réservation exclusive par état et UUID ; vérifications de propriété dans les transactions d'adoption, de résultat et d'avancement ; refus des écritures après abandon et des anciens messages. Nettoyage sans reprise automatique, conforme à la décision 12.
- ZIP réconcilié avec le manifeste ; identités demandées contrôlées, noms sûrs et uniques, refus des entrées chiffrées, limites du manifeste/des entrées/des lectures. Aucun rattachement du CV déduit du seul nom du fichier partenaire.
- Réponses 404 unitaires et de lot, conservation du CV en cas d'absence/erreur, détection d'un contenu identique sans nouvelle version, historique avec motif, stockage privé chiffré réutilisant le service CV et ses verrous. Référence partenaire laissée vide.
- Redirections désactivées, vérification TLS maintenue, réception en flux bornée, erreurs externes remplacées par des motifs internes sans chaîne d'exception partenaire. Nouvel essai borné sur les statuts configurés et les erreurs de connexion initiales, sous les réserves 4 et 5.
- Actions manuelles permises pendant le groupe, conformément au plan ; protections de consultation T-21 exercées par les tests CV. Aucun changement des passages légitimes multiples, des évaluations ou de leurs exports dans ce périmètre.
- Interface : masquage des actions si désactivé, comptage avant confirmation, clé conservée après erreur, sélection réinitialisée au changement de filtre/page, gestion 409/422, rapport paginé, interrogation du bandeau et libellés accessibles. Les exceptions identifiées sont les constats 2 et 3. Maquette examinée ; aucune recette visuelle navigateur complète effectuée.

## Validation et limites

### Exécuté pendant cette revue

- Vérification `docker ps` avant la suite backend : seuls MySQL et Mailpit étaient actifs. Une seule suite backend à la fois. Interrupteur forcé à `false`, jeton vide et URL fictive dans l'environnement de la commande ; les tests d'import utilisent ensuite leur configuration fictive et interdisent les requêtes non simulées. Stockage CV simulé par le socle de tests.
- `docker compose run --rm -e CME_CV_IMPORT_ENABLED=false -e CME_CV_API_TOKEN= -e CME_CV_API_URL=https://cme.example.test/api/jobdating/cvs php php artisan test tests/Feature/Cv` : **83 tests réussis, 518 assertions**, code de sortie 0, 440,75 s. Avertissement PHPUnit sur les métadonnées de fournisseur de données en commentaire, sans échec.
- `npm.cmd run test -- src/cv` : **36 tests réussis, 3 fichiers**, code de sortie 0.
- Deux reproductions React temporaires ciblées : **2 réussies, 14 tests existants désélectionnés**, code de sortie 0 ; elles démontrent les comportements erronés des constats 2 et 3, et ne constituent pas des tests de correction.
- Deux sondes PHP isolées sans démarrage de l'application ni lecture de `.env`, avec HTTP entièrement simulé : confirmation des constats 4 et 5, code de sortie 0.
- Reproduction backend temporaire sur deux paquets, exécutée après nouvelle vérification `docker ps` et fin de la suite précédente : **1 test, 4 assertions**, code de sortie 0, 43,43 s. Résultat observé : import en échec, **0 échec individuel, 101 non traités, 1 seul appel**. Ce test affirme le comportement erroné pour le démontrer ; il ne valide pas une correction. Une première exécution n'avait pas démarré les tests à cause d'un BOM dans le fichier temporaire ; encodage corrigé hors dépôt, puis exécution réussie. Une dépréciation PHPUnit concernant les métadonnées existantes est signalée.

### Communiqué dans PROGRESS, non rejoué intégralement

Pint et PHPStan sans erreur ; suite backend complète **638 tests réussis, 3 440 assertions**, code de sortie 0 ; derniers contrôles frontend de recette du 30/11 : lint, **158 tests** et build réussis. Ces résultats sont ceux communiqués par l'implémenteur, pas une exécution de ces contrôles complets par cette revue. La recette contre le partenaire n'a pas été reproduite.

Les tests existants verts ne couvrent pas les chemins des constats : rejet à la réception avant réconciliation, résultat unitaire `invalid` côté interface, POST ancien, changement de configuration entre tentatives et rupture du flux après en-têtes. Aucune mesure de charge à 300 Mo ni certification de la plateforme partenaire. La confirmation écrite « uniquement les CV validés » et les limites partenaires restent des prérequis externes ; l'interrupteur désactivé par défaut demeure la décision retenue.

## Verdict

**À corriger avant fusion.** Le constat 1 enfreint la décision 13 et interrompt indûment le reste d'un groupe. Corriger ce chemin et ajouter son test de non-régression avant fusion ; traiter aussi les quatre défauts mineurs, ou consigner explicitement ceux acceptés pour report. Aucun défaut bloquant de confidentialité ou d'autorisation confirmé dans le périmètre examiné.
