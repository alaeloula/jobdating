# Revue du plan T-23 — Liste des apprenants côté entreprise

Date : 30/11/2026. Plan examiné : version 1.0. Branche : `feature/T-23-apprenants-entreprise`. Base : `develop`, commit `51ae72d`, également HEAD. Documents T-23 non commités à la lecture.

## Références et périmètre

Revue du plan et de CURRENT_TASK avant implémentation, selon AGENTS.md et CLAUDE.md. Références examinées : CDC ENT-02, RG-ENT-01 à 05, ENT-04 étape 2, UX-04, PC-04 entreprise, PC-15, PC-38 ; décisions du 23/11 ; les deux maquettes mobile et ordinateur demandées ; backlog T-24/T-30/T-33/T-51.

Code de référence lu : `LearnerFilters`, `LearnerController` et sa ressource, `MyEventController`, `EventParticipationService::companyView`, modèles Learner/Event, permissions du rôle entreprise, routes et middleware de validité de session ; accueil, API événement, routes et mise en page React. Migrations des participants et configuration de collation également consultées.

Les décisions 1, 2, 4, 5, 6 et 7 sont conservées. Aucun fichier applicatif modifié, aucun commit ni push. Seul ce rapport est ajouté. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; exclusions respectées. Aucun appel partenaire.

## Avis sur la décision 3

**Avis favorable à la fermeture de la liste générale après le jour J.** RG-ENT-01 précise que l'accès après l'événement se fait depuis « Mes passages », uniquement pour les apprenants rencontrés. Il n'est donc pas nécessaire de maintenir ici un annuaire réduit ni d'introduire les passages avant T-30.

Il faut confirmer cette proposition avec le responsable technique et préciser la livraison progressive : tant que T-33 n'existe pas, afficher un message informatif sans lien cassé. T-24 devra refuser l'accès direct à la fiche d'un apprenant non rencontré après la clôture, même avec un ancien identifiant ; T-33 fournira ensuite l'entrée de lecture des apprenants rencontrés. La fermeture de l'écran T-23 ne remplace pas ce contrôle serveur futur.

La clôture doit utiliser `Event::isFinished()`, donc le changement de jour en `Africa/Casablanca`, sans dépendre de l'horloge du navigateur. Le lendemain, l'événement peut encore être courant : le code existant interdit de désigner un événement déjà terminé comme courant, mais ne retire pas automatiquement ce statut à minuit. La décision du 23/11 limite ensuite l'entreprise au seul événement courant, sans rétablir l'accès aux anciennes éditions.

## Constats

Les constats suivants sont des lacunes ou ambiguïtés du **plan**, pas des bugs d'une implémentation T-23 déjà écrite. Aucun défaut bloquant ou majeur établi.

### 1. Mineur — Préciser la cohérence entre l'événement du bandeau et celui des résultats

**Plan : § 2.4, § 3 et § 4** (`PLAN-T-23.md:39`, `:50`, `:52`). La liste renvoie seulement `event {name}`, tandis que l'en-tête et l'emplacement viennent de `useMyCompanyEvent`, une autre requête et un autre cache. Le plan prévoit aussi `keepPreviousData` sans préciser la frontière entre événements.

**Scénario :** l'en-tête charge l'événement A ; l'administration change le courant vers B ; une recherche retourne les apprenants de B alors que l'en-tête affiche toujours A et son emplacement. Inversement, une réponse lente d'A peut arriver après la mise à jour du contexte vers B. La clé fondée uniquement sur les filtres et la page n'identifie pas ce changement de contexte. Le contrôle serveur prévu peut rester correct à chaque requête ; le risque identifié est un écran mélangeant deux contextes, pas une fuite serveur démontrée.

**Correction minimale :** renvoyer l'identifiant de l'événement déduit par le serveur avec son nom ; soit fournir le contexte d'en-tête dans la même réponse, soit comparer cet identifiant à celui de l'en-tête et relire les données en cas de désaccord. Définir que les anciennes lignes ne sont conservées qu'au sein du même contexte connu. Cet identifiant sert à la cohérence du client, jamais à choisir le périmètre autorisé côté serveur. Réinitialiser la pagination lors du changement de contexte. Tester A → B, A → aucun courant et une réponse d'A retardée ; vérifier les états `not_participating` et `finished` sans anciennes cartes présentées comme résultat actuel.

**Fréquence et suites :** rare, mais touche la notion centrale d'événement et la future fiche T-24. À préciser avant développement plutôt qu'à reporter comme anomalie sans impact.

### 2. Mineur — Le chargement groupé annoncé omet la relation d'identité

**Plan : § 2.4 et § 4** (`PLAN-T-23.md:41`). Le plan cite le chargement des référentiels et `withExists('cv')`, mais pas `user`.

**Référence vérifiée :** `LearnerFilters.php:75` sélectionne `learners.*`. Sa jointure sur `users` permet recherche et tri, mais n'hydrate pas la relation `Learner::user`. La ressource existante lit les noms et l'e-mail via cette relation (`LearnerResource.php:35`).

**Scénario :** une nouvelle ressource suivant cet usage, avec les seuls chargements décrits, déclenche une lecture utilisateur par apprenant. Une page de 50 entraîne alors jusqu'à 50 requêtes supplémentaires, malgré la promesse de nombre constant. Il s'agit d'un risque concret de mise en œuvre, non d'une mesure effectuée sur T-23.

**Correction minimale :** nommer explicitement `user`, `campus`, `promotion` et `schoolClass.filiere` dans les relations chargées, ou prévoir une projection explicite des seules colonnes d'identité nécessaires. Conserver une ressource entreprise distincte à liste blanche. Le test de nombre de requêtes doit couvrir la sérialisation complète de la réponse, pas seulement la construction de la requête, pour 10 puis 60 inscrits avec pagination à 50.

**Fréquence et suites :** fréquent si la relation est oubliée ; impact sur la recherche pendant la frappe et réutilisation possible en T-24. Correction simple à intégrer maintenant.

### 3. Mineur — Définir le sort des référentiels inactifs encore utilisés

**Plan : § 2.5 et § 4** (`PLAN-T-23.md:45`). L'appel proposé à `/referentials/{type}/options` ne précise pas `inactives=1`. Or `ReferentialController::options` masque les valeurs inactives par défaut. Les fiches existantes peuvent conserver de tels référentiels ; la ressource actuelle le documente explicitement.

**Scénario :** une classe ou un campus est désactivé après l'inscription d'un apprenant dont le compte reste actif. L'apprenant figure légitimement dans la liste prévue, mais l'entreprise ne peut pas sélectionner sa classe ou son campus dans le filtre, faute d'option. Ce cas n'est pas couvert par les tests de filtres annoncés.

**Correction minimale :** demander les options avec `inactives=1` pour ces filtres et conserver une présentation claire de leur état, ou limiter les options aux valeurs utilisées par les participants visibles, valeurs inactives comprises. Choisir explicitement l'une des solutions et tester un inscrit lié à un référentiel inactif. Aucun changement du choix de masquer les **comptes apprenants** désactivés n'est demandé.

**Fréquence et suites :** occasionnel lors d'une modification des référentiels ; pas d'impact structurel sur les tâches suivantes ni sur les droits. Report possible si cette limitation est acceptée, mais elle se corrige directement dans le contrat des filtres.

### 4. Mineur — Compléter la matrice de tests de périmètre et de confidentialité

**Plan : § 2.1, § 2.2 et § 4** (`PLAN-T-23.md:23`, `:65`). Les tests prévus couvrent bien les rôles et les inscriptions statiques. Ils n'explicitent pas l'entreprise désactivée, le changement de courant entre requêtes, les identifiants parasites ou la recherche par téléphone.

**Scénarios à ajouter :**

- Après une première réponse autorisée, désactiver le compte entreprise et refaire une requête : refus par `session.valid` (401 dans le middleware actuel). Placer la nouvelle route dans le groupe existant `auth:sanctum` + `session.valid`, en plus du rôle et de la permission.
- Une entreprise inscrite seulement à A tente d'imposer A ou une autre entreprise par paramètres `event_id`/`company_id` alors que B est courant : paramètres rejetés ou ignorés, jamais utilisés pour élargir le périmètre. Tester aussi une entreprise participante à A puis à B, avec des inscrits distincts.
- Envoyer `status=desactive` ou un filtre hors liste : ne jamais remplacer le statut actif imposé ni ouvrir d'autre champ de recherche. Construire le service avec les seuls paramètres validés.
- Rechercher une CNIE **et** un téléphone sentinelles absents des noms/e-mails : aucune correspondance via ces champs. Ajouter une combinaison recherche + filière + inscription pour vérifier que l'ajout du second `CONCAT` reste dans le groupe de conditions de recherche et ne contourne pas le périmètre.
- Vérifier l'accès négatif aux routes CME `/learners/search` et `/learners/{id}` avec l'entreprise, même si elle a `learners.view` ; la nouvelle route ne doit pas conduire à ouvrir les anciennes routes.

**Impact et correction minimale :** ces ajouts rendent vérifiables les garanties de sécurité déjà annoncées ; aucun contournement existant n'est affirmé. Ajouter les cas au plan avant l'implémentation et conserver les assertions de liste blanche sur la réponse sérialisée.

**Fréquence et suites :** manipulations rares, changement de courant normal entre éditions ; impact potentiel sur confidentialité et future T-24. Les tests de ces frontières ne devraient pas être reportés comme défaut sans impact.

## Points vérifiés sans autre remarque

- Le serveur déduit entreprise et événement courant, contrôle `event_companies` et réutilise `participatingIn` pour les inscrits non retirés et comptes actifs/non supprimés. Les deux restrictions de rôle et permission sont appropriées ; une permission seule serait insuffisante, ce que le plan évite.
- Les identités et le CV sont représentés par une ressource dédiée et une liste blanche. Le booléen `has_cv` suffit en T-23 ; aucun lien, chemin, version ou contenu CV n'est nécessaire. T-24 prendra la fiche et la consultation autorisée.
- L'ajout de l'ordre « nom prénom » au groupe de recherche commun est cohérent avec RG-ENT-05 et profite à la CME. Les `LIKE` existants sont paramétrés et échappent `%`, `_` et l'antislash ; conserver ce comportement. Les recherches par CNIE de la CME et ses compteurs doivent rester couvertes par les tests de non-régression.
- La configuration MySQL déclare `utf8mb4_unicode_ci` par défaut et les migrations consultées ne fixent pas une autre collation pour ces colonnes. Cela ne certifie pas la collation d'une base déjà déployée : le test MySQL « ELODIE » → « Élodie », prévu au plan, reste nécessaire, y compris pour les noms concaténés.
- Pagination fixe à 50, tri stable nom/prénom/identifiant et index unique `(event_id, learner_id)` existant : choix cohérents. Les recherches partielles et concaténations ne deviennent pas indexées par cet index ; le nombre constant de requêtes ne prouve pas leur durée. La mesure de charge globale reste en T-51 comme prévu.
- Reports cohérents : badge et filtres « rencontré » en T-30, fiche/CV en T-24, passages et compteurs en T-30/T-33. Ne pas introduire de compteur d'apprenants distincts à la place du nombre de passages futurs : plusieurs rencontres du même couple restent légitimes.
- Maquettes examinées. Cartes mobiles, tableau ordinateur, navigation basse et initiales sont cohérents avec les choix validés. Expliciter l'e-mail dans la cellule « Apprenant » du tableau également : les homonymes doivent pouvoir être distingués dès T-23, sans ouvrir une fiche encore indisponible. Préserver l'accès existant au profil entreprise lors de l'ajout du menu.
- États chargement, erreur/Réessayer, absence de résultat, non-participation et clôture prévus. Prévoir aussi l'indication d'actualisation lorsque `keepPreviousData` montre une ancienne page, des libellés de filtres et une annonce du compteur ; vérifier réellement le débordement et les noms/e-mails longs à 375 px, une simulation de largeur en test DOM ne certifiant pas le rendu CSS.

## Validation et limites

Lectures locales du plan, des références et du code existant ; comparaison des deux maquettes et vérification de la branche/base. **Aucun test T-23 exécuté : son code et ses tests n'existent pas encore.** Aucune mesure de requêtes, interrogation de données métier ou vérification directe des métadonnées de la base déployée.

Résultats locaux **communiqués dans PROGRESS, non rejoués pour cette revue du plan** : dernier état fonctionnel, lint frontend, **161 tests** et build réussis ; suite backend complète **643 tests, 3 472 assertions**, code de sortie 0. Entrée d'outillage du 30/11 : suite rapide 617 tests, groupe lent 26 tests et suite complète 643 tests réussis en 12 min 21. Ces résultats constituent une référence de départ, pas une validation de T-23.

Après implémentation : tests entreprise nouveaux, non-régression de recherche CME, tests frontend et rendu mobile, puis contrôles complets demandés par le plan. Une seule suite backend à la fois ; conserver la suite complète avant PR, y compris le groupe lent.

## Questions au responsable technique

1. Confirmez-vous la décision 3 : liste générale fermée après le jour J, accès ultérieur aux seuls apprenants rencontrés depuis T-33, avec message sans lien avant la livraison de cet écran ? Avis de cette revue : favorable.
2. Pour le constat 3, retenir les options incluant les référentiels inactifs ou des options limitées aux participants visibles ? La première solution utilise déjà le contrat existant et demande le moins de changement.

Les autres constats relèvent de précisions techniques et de tests, sans nouvelle décision métier nécessaire.

## Verdict

**Plan validé après corrections mineures.** Le périmètre et les choix d'autorisation sont cohérents avec ENT-02 et les décisions validées. Préciser les quatre points ci-dessus, puis confirmer la décision 3 avant l'implémentation. Ce verdict porte sur le plan et ne vaut pas approbation d'un code T-23 ni autorisation de fusion.
