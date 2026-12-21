# Contre-revue du plan T-60 — Service de statistiques unique et filtres

Date : **07/12/2026**. Plan **v1.1**. Branche vérifiée : **`feature/T-60-statistiques`**. Base `develop` : **`2e1bc9502c6c75c3df4194b8b6503bf0fadcf427`**. Documents non commités ; code T-60 non écrit.

Comparaison au rapport `REVIEW-PLAN-T-60.md`, à CURRENT_TASK, au CDC 5.1–5.4, 5.6–5.8 et 11.4, et au code de référence existant. AGENTS.md et CLAUDE.md appliqués. Les décisions **1 à 13 validées sont conservées**. La vérification porte sur le contrat du plan ; elle ne prouve pas l'exécution d'une implémentation future.

## Suivi des cinq constats et des trois questions

| Point de la première revue | État | Traitement dans le plan v1.1 |
| --- | --- | --- |
| 1. Majeur — unités des colonnes par entreprise | **Corrigé** | Décision 12 ; § 2.2, lignes 35–39 : passages par suite, apprenants distincts retenus/intéressants et passages correspondants ; évalués/à évaluer définis par le statut. § 2.4, ligne 53 : répétitions Retenu, retenu chez deux entreprises, passage en cours renseigné et passage terminé vide. |
| 2. Majeur — exclusion des comptes désactivés sans passage | **Corrigé** | Décision 10 : toutes les inscriptions non retirées, comptes actifs/désactivés/supprimés inclus, avec mention de l'état ; identifiants distincts entre événements. § 2.4, ligne 55 : désactivation, suppression, restauration, passage annulé seul et inscription multiple. |
| 3. Mineur — absence de répartition par événement pour une entreprise | **Corrigé** | § 2.2, ligne 36 : répartition par événement dans `overview`, utilisable avec le filtre entreprise. § 2.4, ligne 53 : 3 passages à E1, 1 à E2, événement sans passage. |
| 4. Mineur — raccourcis et lecture complète hors du contrat partagé | **Corrigé** | § 2.1 : `quick` inclus dans `StatsFilters` et `summary()`. § 2.2 : `page(n)` et `all()`/itération issus du même calcul, tri avec départage par identifiant. § 3 : clé de requête complète, adresse, retour à la page 1 et rechargement ; tests de plusieurs pages au § 2.4. |
| 5. Mineur — enchaînements d'erreur insuffisamment testés | **Corrigé** | § 3, ligne 65 : succès A → erreur B → nouvel échec → reprise, réponse A tardive, options/recherche en échec avec sélection dans l'adresse, volet A puis erreur du détail B, erreur distincte d'un résultat vide. |
| Question 1 — matrice et population à valider | **Répondue** | Décisions 9 et 10 désormais validées, matrice explicite et dénominateur indépendant de l'état du compte. La précision technique ci-dessous concerne les identifiants inconnus, sans modifier cette matrice. |
| Question 2 — droits des routes d'options/recherche | **Répondue** | § 2.3, ligne 48 : `dashboard.global` en plus du groupe administrateur/CME ; § 2.4, ligne 57 : retrait de permission testé également sur les options. |
| Question 3 — frontière avec T-44 | **Répondue** | Décision 13 : critères communs, sélection propre au suivi avec annulés et statut de suivi ; aucune réintroduction des annulés dans les statistiques. |

## Nouveau constat

### 1. Mineur — « Résultat vide » pour un identifiant inconnu doit être défini selon la matrice des populations

**Plan :** décision 9, ligne 19 ; § 2.1, ligne 29 ; § 2.2, lignes 35 et 38–40 ; test d'identifiant inconnu au § 2.4, ligne 56.

**Ambiguïté confirmée du contrat :** un identifiant inconnu reste à juste titre un filtre, sans retour implicite aux valeurs par défaut. En revanche, « résultat vide » ne distingue pas l'ensemble des passages de la population affichée. La décision 9 impose de conserver certaines populations et leurs lignes à zéro même lorsque ce filtre ne laisse aucun passage.

**Scénario de référence proposé, non exécuté :** E contient deux apprenants inscrits et une entreprise participante. Demander une `opportunity_ids` positive mais inexistante doit donner :

| Résultat | Attendu d'après la matrice validée |
| --- | --- |
| Passages correspondants | 0 |
| Apprenants rencontrés / inscrits | 0 / 2 |
| Entreprises rencontrées / participantes | 0 / 1 |
| Liste par apprenant | Les deux inscrits avec 0 passage correspondant |
| Liste par entreprise | La participante avec 0 passage correspondant |
| Détail d'un de ces inscrits | Apprenant toujours dans la population ; aucun passage correspondant, pas de 404 fondée sur la seule absence de passage |

Pour une entreprise inconnue, sa population d'entreprises devient vide, mais la population d'apprenants reste inchangée. Pour un apprenant inconnu, c'est l'inverse. Un retour anticipé uniformément vide ferait donc perdre des lignes ou dénominateurs contrairement à la décision 9.

**Impact potentiel :** attendus contradictoires entre les tests, les trois vues, le volet et `all()` utilisé par T-61. Aucun bug de ce type n'est reproduit : le code n'existe pas encore et la matrice peut déjà conduire à une implémentation correcte. C'est la portée du mot « vide » qui reste à fixer.

**Correction minimale :** préciser « aucun passage correspondant ; populations et lignes conservées ou réduites selon la matrice ». Décliner le test d'identifiant inconnu par famille : événement, entreprise, apprenant/démographie, opportunité. Vérifier compteurs, dénominateurs, présence des lignes et détail, pas seulement une réponse vide ou un statut 200. Préserver la distinction entre filtre absent, sélection explicite inconnue et absence d'événement courant.

**Rareté / report :** peu fréquent, mais une adresse ancienne ou saisie manuellement peut contenir un identifiant inconnu ; le cas est déjà prévu par le plan. Précision limitée à apporter dans T-60, avec impact sur le contrat de T-61 ; pas un report sans conséquence pour les tâches suivantes.

## Points vérifiés sans remarque

- **Matrice commune :** événements pour les deux populations et les passages ; apprenant/filière/campus/classe pour la population d'apprenants et les passages ; entreprise pour sa population et les passages ; suite/opportunité/statut pour les seuls passages. Les trois vues ne doivent pas reconstruire des règles de filtrage différentes.
- **Plusieurs événements :** les inscriptions et participations sont dédupliquées par identifiant. Par exemple, une entreprise et un apprenant présents à E1 et E2, avec 3 rencontres puis 1, représentent 4 passages, 1 apprenant distinct et 1 entreprise distincte. Le regroupement par événement conserve 3/1 ; les populations ne deviennent pas 2/2.
- **Comptes désactivés/supprimés :** leur présence est maintenant explicite, même sans passage, avec état affiché. Le rejet de `Learner::participatingIn()` est justifié par ses restrictions d'activation/suppression. Les relations `user()->withTrashed()` et la conservation des inscriptions permettent ce chargement historique sans nouvelle écriture de compte.
- **Stabilité du dénominateur :** elle s'entend à inscriptions constantes. Le service existant de restauration peut inscrire un compte actif à l'événement courant si l'inscription manque ; une véritable inscription supplémentaire modifie alors légitimement la population. Les tests de la décision 10 doivent conserver les mêmes inscriptions lorsqu'ils isolent l'effet du seul état du compte.
- **Unités :** `overview` sépare passages, apprenants et entreprises distincts, passages évalués/à évaluer, apprenants retenus/intéressants et leurs passages correspondants. `byCompany` distingue les colonnes en passages et en apprenants ; `byLearner` compte les rencontres et les entreprises distinctes, y compris celles ayant retenu l'apprenant. Une répétition Retenu chez la même entreprise ne multiplie pas le nombre d'entreprises qui le retiennent.
- **Totaux et valeurs absentes :** total distinct recalculé sur le périmètre global ; niveaux calculés par critère renseigné, pas par nombre total d'évaluations ; compteurs à 0 et moyennes vides `null`/« — ». La suite vide reste distincte du statut À évaluer. Les annulés restent exclus, même si leur évaluation contient des valeurs.
- **Opportunités :** `EXISTS` pour filtrer sans multiplier les passages ; plusieurs opportunités peuvent chacune recevoir une occurrence dans la répartition. Le total de cette répartition n'est donc pas présenté comme une partition disjointe des passages.
- **Raccourcis et détail :** `quick` porte sur les passages déjà filtrés, avant pagination ; son état figure dans l'adresse, le résumé et la clé de requête. La matrice commune et les paramètres de `learner(id, filters)` imposent au volet le même périmètre de passages, tandis que l'appartenance à la population définit le 404. Les tests prévus couvrent l'identité du détail lors des changements et erreurs.
- **Lecture complète :** `page(n)` et `all()`/itération consomment la même sélection et les mêmes agrégats, raccourci compris ; le départage par identifiant évite les égalités de tri ambiguës aux limites de pages. L'export reste à T-61 ; sa vue croisée validée par la décision 11 devra partir de ce même périmètre, sans réduire les rencontres répétées à une simple présence.
- **Droits :** barrière de rôle administrateur/CME conservée en plus des permissions ; détail protégé par `stats.learners` et `evaluations.view`, options par `dashboard.global`. L'Entreprise possède déjà certaines permissions statistiques/évaluations : le rôle reste nécessaire pour éviter l'accès aux statistiques globales. Direction demeure reportée à T-62.
- **Frontière T-44 :** partager les critères ne partage plus implicitement la sélection `counted()` avec un suivi qui doit afficher les annulés. Statut de suivi et commentaires CME restent distincts du statut du passage et de l'évaluation de l'entreprise.
- **Validation prévue :** exemple 5.1 correct, résultats manuels versionnés, répétitions, multi-événements, zéro passage, évaluations partielles, populations stables, plusieurs pages, filtres seuls/par paires/combinés, droits et budgets de requêtes. Les transitions d'erreur explicites répondent à la première revue. L'absence de période reste la dérogation validée ; les tests de bornes d'intervalle de 11.4 ne sont pas prétendus réalisés.

## Questions éventuelles

Aucune nouvelle décision métier requise. Les trois questions précédentes ont reçu une réponse. La précision sur les identifiants inconnus applique la matrice déjà validée ; elle ne demande pas de modifier les décisions 1 à 13.

## Contrôles et limites

Lecture documentaire et statique uniquement. Branche et SHA de base vérifiés ; `git diff --check` **réussi**, avec avertissement LF/CRLF sur CURRENT_TASK. Le diff suivi ne contient que les documents de replanification ; aucun résultat de code T-60 n'est revendiqué.

Aucun test backend, frontend ou e2e exécuté, aucune application initialisée, aucun conteneur lancé, aucune dépendance installée, aucune requête SQL. Aucun vrai CV, fichier de Téléchargements, classeur ou `backend/.env` ouvert. Aucun fichier source, plan, CURRENT_TASK, backlog ou ancien rapport modifié ; aucun commit ni push. Seul livrable ajouté : ce rapport.

## Verdict

**Plan validé après corrections mineures.** Les cinq constats sont traités et les trois questions résolues. Préciser les résultats attendus d'un identifiant inconnu pour chaque population et chaque vue, conformément à la matrice validée, puis compléter les cas de référence correspondants. Cette validation du plan ne vaut pas approbation du code : les calculs, droits, budgets de requêtes et scénarios frontend restent à démontrer par les tests locaux de l'implémentation.
