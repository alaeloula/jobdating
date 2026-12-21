# Revue du plan T-60 — Service de statistiques unique et filtres

Date : **07/12/2026**. Plan **v1.0**. Branche vérifiée : **`feature/T-60-statistiques`**. Base `develop` : **`2e1bc9502c6c75c3df4194b8b6503bf0fadcf427`**. Documents non commités ; code T-60 non écrit.

## Références et périmètre

Lecture du prompt, d'AGENTS.md, de CLAUDE.md, du plan, de CURRENT_TASK et du diff de replanification de BACKLOG. Comparaison au CDC **5.1 à 5.4, 5.6 à 5.8 et 11.4**, aux décisions des 16/11, 20/11, 23/11, 03/12 et 07/12, et aux trois maquettes `stats-01`, `stats-02`, `stats-03`, effectivement ouvertes.

Code de référence examiné : modèles Passage, Evaluation, Learner, EventLearner, EventCompany et Company ; CompanyPassageList ; LearnerFilters ; services de participation et de gestion des apprenants ; enums des permissions/rôles ; routes API et navigation. Les constats portent sur des ambiguïtés ou omissions du **plan**, pas sur des bugs d'une implémentation encore inexistante. Les scénarios ci-dessous sont des cas de référence proposés, sans interrogation de données locales.

Les décisions **1 à 8 sont conservées**, notamment le périmètre administrateur/CME, les trois vues, le report des exports/alertes/suivi/Direction et l'absence de période.

## Avis sur les décisions 9 et 10

**9 — Avis favorable au principe, sous réserve d'un contrat explicite.** Séparer les populations des passages correspondants permet de conserver les lignes à zéro conformément aux décisions 5 et 6. Je recommande la matrice suivante, commune aux vues :

| Filtre | Population d'apprenants | Population d'entreprises | Passages comptés |
| --- | --- | --- | --- |
| Événements | Inscrits des événements choisis | Participantes des événements choisis | Passages de ces événements |
| Apprenant, filière, campus, classe | Réduction de la population | Pas de réduction supplémentaire | Réduction aux apprenants correspondants |
| Entreprise | Pas de réduction supplémentaire | Réduction aux entreprises choisies | Réduction aux entreprises correspondantes |
| Suite, opportunité, statut | Inchangée | Inchangée | Réduction aux passages correspondants |

Les populations doivent compter des **identifiants distincts**, pas des inscriptions/participations additionnées entre événements. Les filtres démographiques doivent aussi s'appliquer aux passages, pas seulement aux lignes et dénominateurs. Un passage portant deux opportunités reste un seul passage après un filtre OU sur ces opportunités.

Les raccourcis « Sans passage » et « Retenus au moins une fois » doivent être définis sur la base de passages **déjà filtrée**, avant pagination. Avec Entreprise X sélectionnée, un apprenant rencontré seulement par Y est donc « sans passage correspondant chez X », pas « jamais rencontré ». Les libellés/résumés doivent rendre cette portée compréhensible. Faire valider cette matrice et cette définition dans la décision 9.

**10 — À reformuler avant validation.** Conserver les passages historiques des comptes désactivés/supprimés est cohérent avec T-33. En revanche, exclure leurs inscriptions sans passage change la décision 6 et rend le dénominateur dépendant du statut de connexion, comme détaillé au constat 2. Je recommande de partir des inscriptions non retirées pour le dénominateur « inscrits », indépendamment de l'activation du compte. Si le masquage de certaines lignes nominatives reste souhaité, distinguer explicitement cette population d'affichage du dénominateur, et faire valider l'exception à « tous les inscrits ».

Ne pas reprendre directement `Learner::participatingIn()` : ce scope exclut aussi les comptes désactivés et supprimés, alors que la proposition veut conserver au moins leurs passages. Le retrait d'événement est une autre opération : `EventParticipationService::removeLearner()` refuse actuellement le retrait dès qu'un passage existe, annulé compris. Un retrait avec passage n'est donc pas un cas nominal à créer artificiellement comme s'il était autorisé ; toute tolérance de données historiques irrégulières devra être annoncée séparément.

## Constats

### 1. Majeur — Les unités des colonnes par entreprise ne sont pas suffisamment définies

**Plan :** § 2.2, lignes 32–36, notamment `byCompany` ; § 2.4, lignes 50–52. **Références :** RG-STAT-04 à 06 et 10 ; CDC 5.3.

**Problème confirmé dans la spécification :** `overview` distingue apprenants retenus et passages correspondants. `byCompany` énumère seulement « retenus, à l'étude, non retenus, non renseignés », puis précise « intéressants (apprenants distincts) ». L'unité de « retenus » et des autres suites reste indéterminée. Le tableau de la maquette ne suffit pas à trancher : ses nombres ne constituent pas la définition des indicateurs du CDC.

**Scénario :** A a trois passages Retenu chez X. Pour X, cela représente **3 passages Retenu, 1 apprenant retenu**. Si A est également retenu chez Y, le total global des apprenants retenus reste **1**, alors que les deux lignes entreprises indiquent chacune 1. Une interprétation différente entre les vues ou T-61 rendrait les résultats contradictoires malgré un service partagé.

Autre distinction nécessaire : un passage À évaluer peut déjà avoir une suite sauvegardée ; un passage Évalué peut avoir tous ses champs vides. « Non renseignée » n'est donc pas synonyme de « À évaluer ». Le nombre d'évalués vient du **statut du passage**, pas de l'existence d'une ligne `evaluations` ou d'une suite.

**Correction minimale :** fixer les unités dans le contrat de chaque champ et dans les libellés : apprenants distincts retenus/intéressants d'une part, passages par suite et passages correspondants d'autre part. Prévoir les deux mesures requises par RG-STAT-06, sans les confondre dans une colonne. Ajouter des attendus manuels pour répétitions Retenu/À l'étude, retenu par deux entreprises, évaluation en cours renseignée et évaluation terminée vide ; recalculer les distincts du total global.

**Rareté / report :** cas ordinaires et structurants pour les exports et le suivi. À préciser dans T-60 ; non reportable comme cas rare.

### 2. Majeur — La décision 10 proposée contredit « tous les inscrits » et modifie le dénominateur après une désactivation

**Plan :** décision 6, ligne 16 ; proposition 10, ligne 20 ; § 2.2, lignes 32 et 36–37. **Code :** `LearnerService::deactivate()` / `delete()` et `EventLearner`.

**Contradiction confirmée :** la décision 6 validée annonce tous les inscrits, même sans passage. La proposition 10 exclut ceux dont le compte est désactivé ou supprimé s'ils n'ont pas de passage. Ces opérations conservent pourtant la fiche et l'inscription ; elles ne constituent pas un retrait de l'événement.

**Scénario :** deux apprenants inscrits non retirés, A rencontré une fois et B sans passage. L'affichage est « 1 rencontré sur 2 inscrits ». Désactiver B, sans changer les inscriptions ou passages, conduirait avec la proposition 10 à ne garder qu'A dans la population : « 1 sur 1 ». Le raccourci Sans passage et la liste changeraient aussi, malgré la décision 6.

**Impact :** indicateurs de couverture et historique sensibles à une opération de compte, avec conséquence sur T-61 et les consommateurs futurs. L'exclusion des retirés peut être un choix métier distinct ; celle des comptes sans passage doit être explicitement arbitrée.

**Correction minimale :** définir séparément inscription, population affichée et conservation des passages historiques. Recommandation : conserver les inscriptions non retirées dans le dénominateur, indépendamment du statut du compte. Si l'exclusion proposée est retenue, acter la modification de la décision 6 et nommer le dénominateur en conséquence. Préciser aussi si « a des passages » signifie non annulés, dans les événements sélectionnés, et avant les filtres de suite/entreprise : ne pas faire varier silencieusement l'éligibilité au gré de ces filtres.

Ajouter les cas désactivation/suppression/restauration avec et sans passage, compte ayant seulement un passage annulé, et même apprenant inscrit à deux événements sans double comptage.

**Rareté / report :** désactivation et absence de passage sont normales. Arbitrage nécessaire avant le code, pas un report sans impact.

### 3. Mineur — Le nombre de passages par événement d'une entreprise est absent des résultats prévus

**Plan :** § 2.2, lignes 31–37 ; décision 5 et détail décrit dans CURRENT_TASK. **Référence :** CDC 5.3, « Nombre de passages par événement ».

**Omission confirmée :** `byCompany` renvoie un total par entreprise ; `overview` détaille filière/campus et évaluations, mais aucun regroupement par événement. Filtrer la vue globale sur une entreprise, comme proposé pour son détail, ne restitue donc pas cette répartition quand plusieurs événements sont choisis.

**Scénario :** X a 3 passages à E1 et 1 à E2. Le total 4 est correct, mais le résultat attendu 3/1 par événement n'a aucun emplacement dans le contrat actuel. L'utilisateur doit refaire des sélections séparées pour le reconstruire.

**Correction minimale :** ajouter un résultat groupé par événement dans le détail obtenu en filtrant l'entreprise, sans imposer une nouvelle page. Ajouter l'attendu 3/1, le total 4 et un événement sans passage au jeu de référence.

**Rareté / report :** usage prévu par la sélection multiple et les statistiques historiques. Complément limité de T-60, utile à T-61 ; ne pas le considérer comme livré par le seul filtre d'événement.

### 4. Mineur — Les raccourcis et l'ensemble exportable ne sont pas complètement intégrés au contrat partagé

**Plan :** § 2.1, ligne 26 ; `byLearner`, ligne 36 ; frontend, lignes 57–60 ; réutilisation, ligne 67. **Références :** RG-FIL-03/05 et RG-EXP-01.

**Lacune du contrat :** `quick` est un argument séparé de `StatsFilters`. Il n'est pas explicitement inclus dans la clé annoncée « filtres + onglet + tri + page », l'adresse ou `summary()`. De plus, la seule consommation par apprenant décrite est paginée à 50, alors que T-61 doit obtenir tous les résultats filtrés avec le même calcul.

**Scénario à verrouiller :** page 1, mêmes filtres/tri, bascule entre tous, Sans passage et Retenus. Ces trois requêtes doivent avoir des identités de cache et des adresses distinctes ; recharger doit conserver le raccourci. Pour 61 lignes correspondantes, l'export doit ensuite obtenir les 61 avec la même sélection, pas uniquement les 50 visibles ni toutes les inscriptions en oubliant `quick`.

**Correction minimale :** inclure `quick` dans le contrat de sélection, le résumé, l'adresse et la clé de requête ; réinitialiser la page lors de son changement. Définir dès T-60 la sélection/agrégation commune utilisée par la pagination et par une lecture complète ou itérable en T-61. L'export lui-même reste hors T-60. Prévoir un tri stable avec départage par identifiant et des tests de raccourci/rechargement/plusieurs pages.

**Rareté / report :** interactions normales ; impact immédiat sur T-61. À cadrer maintenant, sans réaliser l'export en avance. Une collision de cache n'est pas affirmée sur du code inexistant : c'est le contrat qui doit l'exclure explicitement.

### 5. Mineur — Les enchaînements d'erreur du frontend ne sont pas couverts par les tests annoncés

**Plan :** § 3, lignes 57–60.

**Lacune de validation :** chargement, erreur, Réessayer et absence de données sont prévus, ainsi que l'interdiction d'afficher l'ancien filtre comme nouveau. Les tests restent génériques (« erreurs, navigation ») et ne définissent pas les transitions qui ont déjà posé problème sur des données conservées en cache.

**Scénarios à ajouter :** succès A → changement B → erreur B → nouvel échec → reprise réussie ; réponse A tardive après B ; options ou recherche d'apprenants en échec alors que l'URL contient déjà une sélection ; volet A ouvert puis sélection de B dont le détail échoue.

**Impact potentiel :** anciens chiffres ou ancien détail montrés sous le nouveau résumé, faux état vide, ou suppression de filtres faute de libellés chargés. Aucun de ces bugs n'est encore reproduit : il s'agit des régressions que le plan doit faire détecter.

**Correction minimale :** ajouter ces séquences aux tests et définir les états attendus : identité du résultat liée à ses paramètres, erreurs distinctes d'un résultat vide, aucune ancienne donnée présentée comme celle de B, reprise conservant l'URL et la sélection. L'échec des options ne doit pas retirer un identifiant sélectionné et élargir le périmètre. Un identifiant explicitement demandé mais inconnu ne doit pas être transformé en absence de filtre ou en retour à l'événement courant.

**Rareté / report :** pannes transitoires et réponses désordonnées plausibles pendant l'utilisation ; corrections limitées, utiles aux écrans et exports suivants. À intégrer à la validation de T-60.

## Points vérifiés sans remarque

- L'exemple 5.1 est correctement repris : X **4/2/1**, Y **1/1/1**, A **4/1/2**, B **1/1/1**, global **5/2/2**. La distinction occurrence/apprenant/entreprise et le total recalculé respectent RG-STAT-01/02/03/10.
- `Passage::counted()` exclut les annulés, sans effacer les rencontres répétées. Une évaluation au plus par passage est garantie par une contrainte unique. Filtrer les opportunités avec `EXISTS` évite la multiplication de la base des passages. Les niveaux nuls doivent rester exclus du calcul de chaque critère, conformément au plan.
- Le taux d'évaluation annoncé utilise les passages au statut Évalué ; moyenne vide `null` et affichage « — », compteurs vides à 0 : cohérents avec le CDC. Les répartitions multi-opportunités ne sont pas une partition des passages : leur somme peut dépasser le nombre de rencontres.
- Le groupe administrateur/CME est nécessaire en plus des permissions : Entreprise possède déjà `stats.companies` et `evaluations.view`, et Direction plusieurs permissions globales. Le plan conserve bien une barrière de rôle pour ces nouvelles routes. La consultation propre à l'entreprise de T-33 reste distincte.
- L'absence de période est une **dérogation validée par la décision 2** à CDC 5.6 / RG-STAT-08 ; je ne rouvre pas ce choix. Ne pas annoncer pour autant une couverture des bornes de dates de 11.4 : ces tests deviennent sans objet tant qu'aucun intervalle n'est livré. L'affichage des dates reste en heure du Maroc.
- Agrégats SQL, chargements groupés, limites de classement et pagination des apprenants sont adaptés au volume annoncé. Les tests prévus de budget constant et le jeu fictif versionné avec résultats manuels vont dans le bon sens. Aucune migration d'agrégats ni nouvelle dépendance n'est justifiée à ce stade.
- L'ordre backend → aperçu visuel → frontend et les reports T-61/T-42/T-44/T-62 sont explicites. Les maquettes sont des références d'interface ; leurs mentions « Non évalué » ou leurs nombres ne remplacent pas les définitions de calcul du CDC.

## Questions au responsable technique

1. Valider la matrice proposée pour la décision 9, y compris les raccourcis sur les passages correspondants et les populations distinctes entre événements ; reformuler la décision 10 ou acter explicitement son exception à la décision 6.
2. Pour les routes d'options et de recherche d'apprenants, préciser les permissions requises en plus du rôle. Le test « permission retirée » doit aussi couvrir ces routes ; leur autorisation n'est pas indiquée comme celle des quatre routes chiffrées.
3. Confirmer la frontière de réutilisation avec T-44 : ses décisions des 16/11 et 20/11 incluent les passages annulés dans le suivi, avec son statut propre et ses commentaires CME. La base statistique `counted()` ne peut donc pas constituer telle quelle toute sa liste ou tous ses compteurs. Réutiliser les critères communs et les indicateurs statistiques, en gardant explicite la sélection spécifique du suivi, sans réintroduire les annulés dans les statistiques.

## Contrôles et limites

Contrôle documentaire et lecture statique uniquement ; `git diff --check` **réussi**, avec avertissement LF/CRLF sur CURRENT_TASK. Branche et base vérifiées. Aucun test backend, frontend ou e2e lancé pour ce plan ; aucun résultat d'implémentation T-60 prétendu ni déduit des tests des tâches précédentes.

Aucun serveur ou conteneur lancé, aucune dépendance installée, aucune requête SQL. Aucun vrai CV, fichier de Téléchargements, classeur ou `backend/.env` ouvert. Aucun fichier source, plan ou backlog modifié, aucun commit ni push. Seul fichier ajouté : ce rapport.

## Verdict

**Plan à revoir.** L'architecture générale est cohérente, mais les unités des indicateurs et la population d'inscrits doivent être arrêtées avant le code. Compléter ensuite le regroupement par événement, le contrat des raccourcis et de lecture complète, et les tests d'erreurs successives. Les décisions 1 à 8 ne sont pas remises en cause.
