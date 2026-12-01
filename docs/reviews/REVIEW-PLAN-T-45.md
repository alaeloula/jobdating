# Revue du plan T-45 — Suggestions d'entreprises aux apprenants

Date : **01/12/2026**. Plan examiné : **v1.0**. Branche : `feature/T-45-suggestions-entreprises`. Base : `develop`, commit `d2ac441`, également HEAD. Documents non commités.

## Références et périmètre

Revue avant implémentation de PLAN-T-45 et CURRENT_TASK, selon AGENTS.md et CLAUDE.md. Références : DECISIONS du 16/11, du 19/11 et nouvel ajout du 01/12 ; CDC APP-00/APP-01 ; maquettes `apprenant-01-ma-journee` et `apprenant-02-entreprises`, ouvertes pendant cette revue.

Code examiné : `EventParticipationService::learnerView`, `MyEventController`, relations de Company/Learner, référentiels actifs et migrations des associations ; test « Ma journée sans fuite » et tests de périmètre existants ; `LearnerDayPage`, types et requêtes de `events/api.ts`, tests frontend existants.

Les décisions 1 à 4 sont conservées. Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Exclusions respectées.

## Avis sur la décision 5

**Avis favorable à l'intersection seule.** Les raisons doivent présenter uniquement la filière actuelle active de l'apprenant et ses compétences actives effectivement recherchées par l'entreprise. Ne pas renvoyer les autres profils, même pour les masquer ensuite dans React.

Ce choix est cohérent avec la nouvelle décision du 01/12, qui précise déjà « sans montrer le reste du profil recherché ». Il explique la suggestion sans publier la liste complète des besoins d'une entreprise, ni les compétences d'autres apprenants. Une entreprise non suggérée doit rester dans la liste avec une structure de raisons vide mais typée : `{filiere: null, competences: []}`.

## Constats

Il s'agit de précisions à apporter au **plan**, pas de bugs confirmés dans une implémentation T-45 encore inexistante. Aucun constat bloquant ou majeur établi.

### 1. Mineur — Définir le départage des noms équivalents pour garantir l'ordre stable

**Plan : décision 2, § 3.2 et § 5** (`PLAN-T-45.md:14`, `:40`, `:62`). Le classement ignore accents et majuscules, mais aucun départage n'est défini lorsque deux noms deviennent équivalents.

**Scénario :** deux entreprises du même groupe portent les noms `École Conseil` et `ecole conseil`. Les doublons exacts ou simplifiés ne sont pas une unicité générale du nom affiché : les entreprises distinctes restent possibles. Après normalisation, leurs clés de tri sont identiques ; sans critère secondaire, leur ordre dépend de l'ordre reçu de la base. Le tri actuel de `learnerView` utilise seulement `mb_strtolower`, ce qui ne réalise pas non plus à lui seul le nouveau classement sans accents.

**Correction minimale :** préciser une clé de comparaison sans accents ni casse, puis l'identifiant d'entreprise comme départage stable à l'intérieur de chacun des deux groupes. Tester une entrée accentuée avant une entrée alphabétiquement suivante et deux noms équivalents fournis dans l'ordre inverse. Le frontend conserve l'ordre serveur.

**Impact :** évite un ordre variable entre chargements ; aucun effet sur l'autorisation ou la confidentialité. Cas occasionnel avec homonymes/variantes, sans impact structurel sur les tâches suivantes. Report possible comme mineur si accepté, mais le tri peut être précisé immédiatement avant réutilisation en T-40.

### 2. Mineur — Préciser les tests de désactivation pour préserver le « OU »

**Plan : § 2 et § 5** (`PLAN-T-45.md:21` à `:24`, `:59`). La règle nominale est correcte. En revanche, « compétence désactivée ; filière désactivée → plus de suggestion » ne distingue pas le cas où une autre correspondance active subsiste. La disparition doit concerner le critère désactivé, pas nécessairement la suggestion entière.

**Scénarios à expliciter :**

- Filière désactivée, compétence active commune : entreprise toujours suggérée, raison filière absente, compétence présente.
- Compétence désactivée, filière active commune : entreprise toujours suggérée, raison filière présente, compétence désactivée absente.
- Plusieurs compétences de l'apprenant, dont une commune active, une commune désactivée et une non recherchée : seule la première apparaît dans les raisons.
- Aucun critère actif restant : entreprise toujours présente, `suggested=false`, raisons vides ; associations conservées.

**Correction minimale :** reformuler le test de suppression de suggestion comme « aucun autre critère actif ne correspond », puis ajouter ces cas croisés avec assertions exactes sur le booléen et les raisons. Prévoir aussi la filière actuellement déduite de la classe après correction de son affectation, plutôt qu'une ancienne filière mémorisée.

**Impact :** ces tests empêchent une implémentation qui resterait verte sur les cas isolés tout en neutralisant à tort l'autre branche du « OU ». Ce n'est pas un bug déjà observé. Les valeurs désactivées sont un cas prévu, avec effet direct sur les suggestions futures de T-40 ; intégrer la précision maintenant plutôt que reporter un défaut sans impact.

### 3. Suggestion — Distinguer nombre constant et plafond de deux requêtes supplémentaires

**Plan : § 3.1, § 5 et § 6** (`PLAN-T-45.md:30` à `:33`, `:64`, `:74`). Le test proposé vérifie une constance entre 2 et 20 entreprises ; il ne démontre pas le budget annoncé de deux requêtes supplémentaires.

**Référence :** `MyEventController::learner` charge actuellement la fiche sans précharger `schoolClass.filiere` ni `competences`. Une implémentation lisant ces relations séparément, puis exécutant les deux requêtes de correspondance, peut rester constante tout en ajoutant plus de deux requêtes. Deux requêtes peuvent être obtenues avec des jointures/sous-requêtes appropriées : aucun dépassement effectif n'est affirmé avant code.

**Précision proposée :** soit décrire ces jointures pour inclure l'identification de la filière, le filtre actif et les libellés dans le budget, soit annoncer un budget constant réaliste comprenant les chargements préparatoires. Mesurer la réponse HTTP sérialisée, après échauffement identique des droits/caches, avec le même jeu de compétences pour comparer 2 et 20 entreprises. Ne pas construire le test avec des relations préchargées artificiellement alors que la route réelle ne le fait pas.

**Fréquence et suites :** point de conception, pas incident rare ou fuite ; sans blocage pour les tâches suivantes. Peut être traité lors de l'implémentation et confirmé par les mesures, avant la charge globale T-51.

## Points vérifiés sans autre remarque

- La règle suit DECISIONS du 16/11 : entreprise participante et filière **ou** compétence commune, sans condition de passage, de secteur ou de rencontre préalable. Les profils restent facultatifs : une entreprise sans profil n'est pas suggérée, mais demeure rencontrable et présente dans la liste autorisée.
- Le 19/11 remplace explicitement PC-14 ; l'ajout du 01/12 écarte les filières désactivées comme les compétences désactivées, en conservant les associations. Le plan ne contredit pas ces décisions. L'absence des textes V2 RG-ENTR-08/RG-APP-01/RG-APP-02 dans le CDC est correctement signalée, sans leur inventer un contenu.
- La filière de référence est celle de `schoolClass`, pas une filière reçue du client. Le schéma actuel impose une classe et sa filière par clés étrangères non nulles ; le cas « sans filière » est donc défensif, tandis que la filière inactive est un vrai cas fonctionnel. Le plan ne prévoit pas de désactiver les associations ni d'exclure une classe simplement parce que sa valeur de référentiel est inactive.
- `MyEventController` déduit l'apprenant du compte connecté et vérifie le rôle ; `learnerView` vérifie le courant et `participatingIn` avant de renvoyer les entreprises. Le calcul doit recevoir uniquement les identifiants de cette liste déjà autorisée. Aucune nouvelle route ni permission n'est nécessaire ; ne pas ouvrir un accès aux suggestions d'un autre apprenant.
- La projection de réponse existante est explicite : identifiant et nom d'entreprise, secteur, étage et table. Ajouter `suggested`/`reasons` sans sérialiser les modèles ou leurs profils complets préserve la confidentialité. Le test de sentinelles doit porter sur tout le JSON reçu, pas seulement sur le DOM.
- Les migrations possèdent les clés primaires composites `(company_id, filiere_id)`, `(company_id, competence_id)` et `(learner_id, competence_id)`, avec clés étrangères. Elles assurent l'unicité des associations et conviennent aux recherches limitées aux entreprises de la liste et à l'apprenant courant. Aucun besoin de migration démontré à ce stade.
- Le calcul groupé évite les accès par entreprise ; les raisons doivent utiliser des identifiants pour les intersections, puis les libellés pour l'affichage. Des libellés ressemblants ne doivent pas créer une correspondance entre référentiels distincts.
- La page T-40 et ses recherches/filtres restent hors périmètre. La maquette APP-00 sert de référence de présentation ; le badge rouge et son texte/raison sont la décision validée, pas une obligation de reproduire les écrans futurs. Aucun changement des passages légitimes multiples, évaluations, statistiques ou exports n'est nécessaire ici.
- Le plan prévoit un badge textuel et un contraste AA, donc pas une information par couleur seule. La recette à 375 px est pertinente ; inclure noms longs, plusieurs raisons et emplacement pour vérifier les retours à la ligne sans débordement.

## Validation et limites

Lectures locales du plan, des références, des modèles/migrations et des tests existants, comparaison des deux maquettes, contrôle de branche/base et diff de DECISIONS. **Aucun test T-45 exécuté : son code n'est pas encore écrit.** Aucune mesure de requêtes, interrogation de données métier ou recette navigateur réalisée.

Référence de départ **communiquée dans PROGRESS, non rejouée ici** : backend complet **684 tests réussis, 3 682 assertions**, code de sortie 0 ; derniers contrôles frontend, lint, **187 tests** et build réussis. Ces résultats portent sur l'existant, pas sur T-45.

Après implémentation : nouveaux tests de suggestions et non-régression « Ma journée », dont rôles, apprenant retiré/non inscrit, entreprise supprimée/désactivée et changement de courant. Ajouter les états « événement présent mais zéro entreprise » et « entreprises présentes mais zéro suggestion », ainsi que l'erreur puis Réessayer ; ils sont distincts de l'absence d'événement. La liste doit rester complète quand aucune suggestion n'existe. Prévoir le contrôle des raisons vides et de l'absence de données sensibles sur toutes les branches.

La recette utilisant un compte de démonstration est annoncée par le plan, mais cette revue n'accède pas à ce compte ni à la base locale. Les vérifications du relecteur restent sur données fictives isolées. Conserver les contrôles complets prévus, une seule suite backend à la fois.

## Questions au responsable technique

Confirmez-vous formellement la proposition 5 : seules les correspondances de l'apprenant connecté sont renvoyées comme raisons, jamais le reste du profil recherché ? Avis favorable ; cette proposition est déjà alignée avec la décision écrite du 01/12. Aucune autre décision métier bloquante identifiée.

## Verdict

**Plan validé après corrections mineures.** La règle et le périmètre sont cohérents avec DECISIONS. Préciser le départage du tri et la matrice des désactivations avant implémentation ; clarifier le budget de requêtes pendant sa préparation. Ce verdict porte sur le plan, pas sur le code ni sur une autorisation de fusion.
