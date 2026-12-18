# Revue du plan T-40b — Espace apprenant, « Mes passages »

**18 décembre 2026** · JD-46 · plan v1.0 · `feature/T-40b-mes-passages` · base `develop` (`7c90c55`) · revue avant implémentation.

## Références et périmètre

Revue des neuf décisions de la tâche courante, de la lecture des passages, de l’ajout de `met` à « Ma journée » et « Entreprises », et de la navigation apprenant. Le CDC APP-00, APP-02, RG-EVA-04, PC-04, PC-12, la matrice des droits et RG-ACC-01 à 04 servent de référence avec la décision T-40 du 01/12. Les cas E-01 à E-18 restent acceptés. Les constats portent sur des écarts du plan et des risques à couvrir avant développement. [PLAN-T-40b.md](../tasks/PLAN-T-40b.md) · [CURRENT_TASK.md](../tasks/CURRENT_TASK.md) · [CDC, APP-02](../reference/CAHIER_DES_CHARGES_V2.md#L865) · [DECISIONS.md:52](../DECISIONS.md#L52)

## Constats

### 1. Majeur — Les tests doivent prouver que l’évaluation ne change aucune des deux réponses

**Plan § 2.1 à 2.3 et § 3.3.** Les clés exactes d’un passage évalué protègent contre l’ajout de champs. Ce contrôle peut passer si une implémentation ne liste que les passages évalués, trie d’après l’heure de fin ou utilise cette heure sous la clé `started_at`. Un test positif de `met` sur un passage dont le statut est évalué laisserait aussi passer un calcul qui ne reconnaît la rencontre qu’après finalisation. Le code actuel bascule le statut et écrit `ended_at` lors de la finalisation. Le moment où la ligne ou la pastille change révèlerait une information interdite à l’apprenant. [PLAN-T-40b.md:24](../tasks/PLAN-T-40b.md#L24) · [PLAN-T-40b.md:38](../tasks/PLAN-T-40b.md#L38) · [PassageService.php:151](../../backend/app/Services/Passages/PassageService.php#L151) · [CDC, RG-EVA-04](../reference/CAHIER_DES_CHARGES_V2.md#L765)

**Correction proposée.** Ancrer les deux lectures sur `Passage::counted()`, sans joindre les évaluations. Tester le même passage d’abord `a_evaluer`, puis finalisé avec une heure de fin distincte et une évaluation renseignée. Vérifier les clés à tous les niveaux, les valeurs exactes et l’identité des réponses avant et après sur les deux API, notamment la présence, l’heure de début, l’ordre, le rang et `met: true`. Prévoir un autre passage dont l’heure de début et l’ordre de finalisation divergent pour rendre le test de tri sensible. L’annulation de la dernière rencontre valable doit ensuite retirer sa ligne et faire passer `met` à `false`.

**Non reportable.** La finalisation est un parcours normal. Une différence rendrait les informations d’évaluation déductibles et romprait APP-02 et PC-12.

### 2. Mineur — L’emplacement desktop de « Mes passages » contredit le point validé

**Plan § 3.1.** Le plan conserve une barre basse sur ordinateur, comme le code actuel. Le point 7 validé dans la tâche demande le menu latéral à cette largeur. Les deux documents conduisent à deux recettes différentes à 1 280 px. [PLAN-T-40b.md:48](../tasks/PLAN-T-40b.md#L48) · [CURRENT_TASK.md:22](../tasks/CURRENT_TASK.md#L22) · [AppLayout.tsx:198](../../frontend/src/layout/AppLayout.tsx#L198)

**Correction proposée.** Faire confirmer l’emplacement desktop puis aligner le plan et la tâche. Dans les deux formats, vérifier l’ordre des liens, le seul onglet actif sur `/ma-journee/passages`, l’accès direct et le retour par la navigation. À 375 px, vérifier que les quatre onglets et la dernière carte restent visibles et utilisables, y compris avec des noms longs.

**Non reportable.** L’écart s’applique à toute consultation sur ordinateur et porte sur un critère validé.

### 3. Mineur — La vue Liste des entreprises reste hors du scénario d’affichage de la pastille

**Plan § 3.2 et 3.3.** Le plan cite `LearnerCompanyCard`. Sur ordinateur, la page Entreprises a aussi un mode Liste mémorisé dans le navigateur. Il rend `LearnerCompanyRow`, qui possède son propre affichage. La liste filtrée pourrait être correcte mais omettre la pastille sur chaque ligne. Un test en mode Cartes passerait. [PLAN-T-40b.md:53](../tasks/PLAN-T-40b.md#L53) · [LearnerCompaniesPage.tsx:35](../../frontend/src/pages/LearnerCompaniesPage.tsx#L35) · [LearnerCompaniesPage.tsx:203](../../frontend/src/pages/LearnerCompaniesPage.tsx#L203)

**Correction proposée.** Prévoir le même libellé à partir du booléen `met` sur les cartes, les lignes et « Ma journée ». Vérifier les deux valeurs dans les deux présentations, un lien direct filtré et le cumul avec le nom, le secteur et l’étage. Tester aussi un paramètre Rencontre inconnu et l’effacement des filtres, en gardant la normalisation existante des autres paramètres.

**Non reportable.** La vue Liste fait partie du parcours courant sur ordinateur. Le défaut masquerait une information validée.

### 4. Mineur — Le plan doit rendre explicite la différence entre retrait du courant et historique

**Plan § 2.1 à 2.3.** La liste personnelle couvre tous les événements. L’API de « Ma journée » renvoie actuellement `data: null` si l’apprenant n’est plus inscrit au courant. Le retrait est refusé si ce participant a déjà un passage dans cet événement, même annulé. Un apprenant peut donc être retiré d’un courant B où il n’a pas de passage tout en conservant ses rencontres dans l’ancien événement A. Les tests listés ne croisent pas ces deux lectures. Le plan mentionne aussi une entreprise « supprimée » alors que la suppression physique de la fiche est empêchée par la clé étrangère d’un passage. [PLAN-T-40b.md:23](../tasks/PLAN-T-40b.md#L23) · [EventParticipationService.php:125](../../backend/app/Services/Events/EventParticipationService.php#L125) · [EventParticipationService.php:304](../../backend/app/Services/Events/EventParticipationService.php#L304) · [PassageEventUsage.php:12](../../backend/app/Services/Passages/PassageEventUsage.php#L12) · [Migration des passages:23](../../backend/database/migrations/2026_12_03_100000_create_passages_tables.php#L23)

**Correction proposée.** Tester le retrait de B par le parcours autorisé, puis vérifier que « Ma journée » est vide et que les passages d’A restent lisibles, y compris si A est archivé. Vérifier aussi l’absence d’événement courant et la désactivation d’une entreprise historique sans élargir la liste des entreprises présentes. Préciser que le nom historique provient de la fiche entreprise conservée, indépendamment de l’état de son compte.

**Non reportable pour le test de périmètre.** Le retrait est peu fréquent, mais une confusion entre les deux portées pourrait masquer l’historique ou afficher des entreprises hors inscription. La mention de suppression physique relève d’une précision de rédaction.

### 5. Mineur — Le format de l’heure et les départages doivent être testables

**Plan § 2.1, 2.2 et 3.1.** La réponse énumère `started_at` sans donner son format. Une date-heure sans décalage serait interprétée dans le fuseau du navigateur avant la conversion pour le Maroc. Le plan prévoit un départage par identifiant, mais son sens reste implicite pour l’affichage. Deux passages saisis à la même seconde doivent conserver un rang déterministe. [PLAN-T-40b.md:24](../tasks/PLAN-T-40b.md#L24) · [PLAN-T-40b.md:32](../tasks/PLAN-T-40b.md#L32) · [PLAN-T-40b.md:49](../tasks/PLAN-T-40b.md#L49) · [CompanyMeetings.php:35](../../backend/app/Services/Passages/CompanyMeetings.php#L35)

**Correction proposée.** Fixer `started_at` en ISO 8601 avec `Z` ou décalage explicite, et `event.date` en date civile `YYYY-MM-DD`. Vérifier séparément le titre de groupe et la date-heure de la rencontre, avec un instant où la conversion change de jour et un navigateur dans un autre fuseau. Fixer les identifiants décroissants pour les égalités à l’affichage et croissants pour le rang. Tester deux passages de la même entreprise à la même seconde, un passage annulé plus ancien et le rang entre événements.

**Non reportable pour le fuseau.** L’utilisateur peut consulter l’historique depuis un navigateur réglé sur un autre fuseau. L’égalité exacte d’horodatage est plus rare, mais le jeu d’essai permet de vérifier le départage et les doublons légitimes sans élargir le périmètre.

### 6. Suggestion — Couvrir le coût de `met` sur « Ma journée »

**Plan § 2.2 et 2.3.** Le budget de 10 puis 30 passages mesure le nouvel historique. Un calcul `exists` effectué dans la boucle des entreprises ajouterait une requête par entreprise à la route existante. Le test de budget de T-45 est déjà présent. [PLAN-T-40b.md:33](../tasks/PLAN-T-40b.md#L33) · [EventParticipationService.php:319](../../backend/app/Services/Events/EventParticipationService.php#L319) · [LearnerSuggestionsTest.php:234](../../backend/tests/Feature/Events/LearnerSuggestionsTest.php#L234)

**Correction proposée.** Calculer `met` par une lecture groupée des identifiants d’entreprise, ou par un `EXISTS` intégré à la requête. Garder le test de budget de T-45 et lui faire exercer des valeurs vraies et fausses à chaque volume. Pour le périmètre, utiliser dans un même jeu une entreprise rencontrée par un autre apprenant, une rencontre de l’apprenant dans un ancien événement et une rencontre annulée.

**Non rare si le calcul est dans la boucle.** Le coût croîtrait avec la liste sur les deux écrans. Aucun surcoût lié à T-40b n’est mesuré avant implémentation.

## Points vérifiés sans remarque

- Le périmètre proposé part du compte authentifié et le nouveau GET est réservé au rôle apprenant. La liste blanche comporte uniquement les champs d’historique nécessaires, avec un rang issu des rencontres. Compte apprenant sans fiche, refus des quatre autres rôles et absence de session sont prévus.
- `Passage::counted()` correspond à la règle validée. Le rang doit utiliser le couple apprenant/entreprise sur tout l’historique. La liste de l’entreprise T-33 est un exemple de calcul de rang, avec un périmètre propre à l’événement courant. [Passage.php:63](../../backend/app/Models/Passage.php#L63) · [CompanyPassageList.php:138](../../backend/app/Services/Passages/CompanyPassageList.php#L138)
- Le logo réutilise la route de consultation existante. Prévoir une initiale si l’image devient indisponible, comme dans l’avatar existant, sans étendre le droit d’accès. [routes/api.php:103](../../backend/routes/api.php#L103) · [CompanyBadges.tsx:9](../../frontend/src/companies/CompanyBadges.tsx#L9)
- Les états vide, chargement et erreur avec reprise sont explicites. La lecture avec signal s’inscrit dans le mécanisme de purge de T-62. Pour rendre le test d’isolation sensible côté navigateur, charger l’historique de A puis retenir sa réponse tardive pendant le passage à B et vérifier les deux écrans de B avec des entreprises sentinelles distinctes. Côté API, envoyer un identifiant de B en paramètre en étant connecté comme A doit laisser le périmètre inchangé. [PLAN-T-40b.md:46](../tasks/PLAN-T-40b.md#L46) · [session.ts:25](../../frontend/src/auth/session.ts#L25)
- Les tests de référence de l’espace apprenant, des vues Entreprises et de la navigation passent dans Vitest (**37 tests, 3 fichiers**). Les tests de référence ciblés sur le périmètre, le budget de requêtes et l’apprenant retiré passent sur la base de test (**3 tests, 17 assertions**). Ils vérifient l’existant avant T-40b.

## Question au responsable technique

À 1 280 px, confirme-t-on le menu latéral prévu par le point 7 validé, ou la barre basse existante retenue au § 3.1 du plan ?

## Verdict

**Plan à revoir.** Avant développement, expliciter la preuve que l’évaluation ne modifie aucune donnée accessible à l’apprenant, puis aligner la navigation desktop et les deux représentations de la page Entreprises. Les autres précisions proposées rendent la recette sensible aux erreurs de périmètre, de date et d’ordre.
