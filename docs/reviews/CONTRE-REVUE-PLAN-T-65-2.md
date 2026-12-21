# 2e contre-revue du plan T-65 — Opportunité à choix unique

16 décembre 2026 · Plan v1.2 · Branche `feature/T-65-opportunite-unique` · Base `develop` `3b8b2b2`.

Revue avant implémentation, d'après le plan v1.2, `CURRENT_TASK.md`, les décisions du 16 décembre et le code de référence. Les cas E-01 à E-12 restent acceptés.

## Suivi des constats

| Origine et constat | État | Vérification |
| --- | --- | --- |
| Contre-revue 1 — Retour d'un texte déjà enregistré après deux changements rapides | **Corrigé** · § 3.1 | `opportunity_other: null` entre dans la file même lorsqu'elle ne contient encore aucun texte. Les scénarios 1, 1 bis et 1 ter couvrent le texte en file, le texte confirmé et celui d'un PATCH déjà parti. |
| Contre-revue 2 — Renvoi ancien après une réponse perdue | **Corrigé** · §§ 2.1, 2.5 | Hors du jour J, le lot partiel porte un nouvel identifiant et passe par le contrôle de fermeture avant toute écriture. Le plan demande de tester ce second PATCH, en plus du 422 du lot ancien. La réserve pour une démonstration est précisée ci-dessous. |
| Contre-revue 3 — Suppression de la table en présence d'un schéma incomplet | **Corrigé** · §§ 2.1, 2.7 | Colonnes, index et clé étrangère sont vérifiés séparément. Le contrôle avant suppression exige le choix exact par `(position, id)`. Les tests prévus couvrent la clé manquante et l'association mal classée. |
| Contre-revue 4 — Retrait futur du champ de « Mes passages » | **Corrigé** · §§ 2.5, 3.2 | `MyPassageRowResource.opportunities` reste le contrat de la liste, avec zéro ou un libellé. Seul l'ancien champ de `EvaluationResource` est confié à T-49. |
| Contre-revue 5 — Valeurs inactives dans les statistiques | **Corrigé** · §§ 1.9, 2.7 | Le catalogue conserve tous les types. Les séries gardent les actifs et les inactifs présents dans les résultats. Le test prévu couvre un type inactif sans passage dans la sélection. |
| Revue initiale 1 — Cohérence du groupe dans la file et au rejet | **Partiel** · § 3.1 | Le retour d'un texte après effacement est traité. Au rejet, il reste à distinguer une frappe qui dépend du choix refusé d'une frappe qui accompagne un nouveau choix, et à couvrir le texte sorti de sa minuterie. Voir le constat 1. |
| Revue initiale 2 — Compatibilité de la grille et de la liste pendant la bascule | **Corrigé** · §§ 2.1, 2.5 | Les anciens lecteurs gardent des tableaux compatibles, les anciennes écritures sont rejetées explicitement et la bascule hors du jour J ferme le scénario d'un renvoi déjà enregistré. |
| Revue initiale 3 — Reprise destructive et ordre de bascule | **Corrigé** · §§ 2.1, 2.7 | Maintenance, fin des requêtes en cours, sauvegarde, reprise, contrôle, puis remise en service. Le `down()` documente la perte des associations écartées et des textes « Autre », ainsi que le maintien de la désactivation. |

## Nouveaux constats

1. **Majeur — Un 422 tardif peut effacer une frappe liée à un nouveau choix valide.** Le § 3.1 protège les champs modifiés depuis l'envoi, puis demande d'annuler la minuterie si la valeur serveur rétablie n'est pas « Autre ». Ces deux règles divergent si l'utilisateur a déjà corrigé le choix. Par exemple, l'écran affiche encore « Retenu » alors qu'une autre session a enregistré « Non retenu ». Le premier PATCH qui choisit « Autre » reçoit 422. Retenir cette réponse, puis choisir « À l'étude », sélectionner à nouveau « Autre » et taper un texte. Le prochain lot contient un nouveau choix valable. Appliquer l'annulation à partir de l'ancien état serveur peut supprimer ce texte avant son envoi. Inversement, si l'utilisateur a seulement tapé sous le choix initial refusé et que la minuterie a expiré, le texte est déjà dans `pending`. La règle réservée à la minuterie laisse ce texte repartir seul et recevoir un second 422. **Correction proposée.** Traiter le rejet par rapport aux versions du lot refusé et au groupe local qui subsiste après réconciliation. Conserver la nouvelle frappe si son choix « Autre » est toujours valable et explicitement en file. Si la frappe dépend du choix refusé, nettoyer à la fois la minuterie et un éventuel texte déjà en file avant de relancer les envois. Décliner le scénario 2 avec une réponse reçue avant et après l'expiration de la minuterie, puis avec un nouveau choix valable. Vérifier les PATCH et le texte relu. **Conditionnel à un 422 retardé pendant la saisie. Le premier cas peut perdre une saisie valide et le second ajoute un refus évitable. Aucun impact direct sur T-41.** `docs/tasks/PLAN-T-65.md:105`, `:118` et `:123`, `frontend/src/companies/useEvaluationAutosave.ts:193`, `:229` et `:265`.

2. **Mineur — Le refus de supprimer la table doit indiquer comment reprendre après un écart de données.** Le § 2.1 impose l'arrêt lorsque la colonne contient une opportunité valide mais mal classée. Une relance repasse par une copie limitée aux colonnes `NULL`, donc la même valeur non nulle bloque de nouveau. Cette protection conserve le pivot. **Correction proposée.** Prévoir dans la procédure un diagnostic permettant d'identifier l'écart, puis une reprise sous maintenance à partir de la sauvegarde ou une correction explicite à partir du pivot encore présent. Préciser que le contrôle doit repérer également une valeur attendue dont la colonne est restée `NULL`. **Rare, conditionnel à un état partiel incohérent. Retarde la bascule et la recette, avec les données encore disponibles. Aucun impact direct sur T-41.** `docs/tasks/PLAN-T-65.md:34`, `:37`, `:38` et `:94`.

## Portée de la règle du jour J

`PassageService::isOpen` exige l'événement courant, non archivé, et sa date en heure de Casablanca. `EvaluationService` vérifie aussi que le passage appartient à cet événement et contrôle l'heure avant de modifier l'évaluation ou d'insérer un nouveau marqueur. Pour un lot déjà accepté avant la bascule, rouvrir son jour d'écriture demanderait de changer sa date ou l'horloge utilisée en démonstration. La voie d'administration refuse déjà de déplacer un événement qui a des passages. La réserve du plan concerne donc une manipulation de données ou de l'horloge pour une démonstration. Dans ce cas, recharger les anciennes grilles avant de rouvrir les écritures. `backend/app/Services/Passages/PassageService.php:222`, `backend/app/Services/Evaluations/EvaluationService.php:115` et `:223`, `backend/app/Services/Events/EventService.php:74`, `backend/app/Services/Passages/PassageEventUsage.php:21`.

## Contrôles locaux

- **136 tests Vitest réussis dans 4 fichiers**, 21,31 s. Suites ciblées de la grille, de « Mes passages », du suivi et des statistiques sur la branche de référence.
- Sonde PHP hors connexion sur `PassageService::isOpen`. Les quatre instants autour des deux minuits locaux donnent les résultats attendus et un événement non courant reste fermé le jour même.
- Modèle Node en mémoire. Le PATCH fusionné portant `opportunity_other: null` efface le texte confirmé. Les deux variantes du 422 montrent l'effet possible d'un retour inconditionnel à l'ancien état ou du maintien d'un texte seul dans la file. Il s'agit de scénarios du plan avant code.
- `git diff --check` réussi. Aucune base interrogée.

## Verdict

**Plan à revoir.** Les constats de bascule, de migration et de compatibilité sont traités sur le fond. Le § 3.1 doit encore garantir qu'un refus ancien préserve une saisie plus récente et que le texte dépendant d'un choix refusé ne repart pas seul.
