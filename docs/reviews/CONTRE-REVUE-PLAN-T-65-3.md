# 3e contre-revue du plan T-65 — Opportunité à choix unique

16 décembre 2026 · Plan v1.3 · Branche `feature/T-65-opportunite-unique` · Base `develop` `3b8b2b2`.

Revue avant implémentation, d'après le plan v1.3, `CURRENT_TASK.md`, les décisions du 16 décembre et le code de référence. Les cas E-01 à E-12 restent acceptés.

## Suivi des constats

| Origine et constat | État | Vérification |
| --- | --- | --- |
| 2e contre-revue, constat 1 — Texte perdu ou envoyé seul après un 422 tardif | **Partiel** · § 3.1 | Les scénarios 2 bis et 2 ter couvrent la minuterie et le texte déjà en file. Le scénario 2 quater conserve une suite et une opportunité toutes deux corrigées. La règle est toutefois plus large que ce scénario. Un changement de suite compatible suffit à conserver aussi l'opportunité précédemment refusée, même si elle n'a pas été remise en file. |
| 2e contre-revue, constat 2 — Reprise après un écart détecté par la migration | **Corrigé** · §§ 2.1, 2.7 | Tant que le pivot existe, la relance recalcule toutes les valeurs. Le contrôle bloque la suppression pour un choix mal classé ou un `NULL` inattendu, indique le nombre et les identifiants concernés, et prévoit une restauration sous maintenance si le recalcul échoue de nouveau. |
| Revue initiale, constat 1 — Cohérence du groupe de sauvegarde | **Partiel** · § 3.1 | Les effacements explicites et la protection des réponses tardives couvrent les scénarios 1 à 1 ter et 3. La remise en file après un rejet doit encore tenir compte du choix auquel appartient le texte, du contenu réel du prochain lot et de la fraîcheur de l'état confirmé. |

## Nouveaux constats

1. **Majeur — Une suite plus récente peut maintenir un « Autre » refusé sans le remettre en file.** Partir de « Retenu / Emploi ». Choisir « Autre » et retarder le 422 reçu après la désactivation de cette valeur. Entre-temps, passer à « À l'étude » et saisir un texte sans resélectionner « Autre ». La suite reste compatible et l'écran garde « Autre ». Le hook de référence met alors la nouvelle suite en file sans renvoyer une opportunité inchangée. Comme une version de choix a changé, le § 3.1 conserve pourtant tout le groupe optimiste. Si le texte entre en file avant la réponse, le prochain PATCH peut contenir la suite et le texte sans `opportunity_id`. Le serveur a toujours « Emploi », donc il refuse le texte et le lot perd aussi la suite valide. Si la minuterie tourne encore, la suite peut être confirmée séparément, puis le texte partir seul et être refusé. **Correction proposée.** Au rejet, reconstruire le groupe à partir de l'état confirmé et des choix plus récents effectivement en file. Garder la suite valide. Conserver un texte uniquement s'il dépend d'un « Autre » confirmé ou d'une nouvelle sélection explicite qui sera envoyée avec lui ou avant lui. Tester un changement de suite seul, avec le texte en minuterie puis en file. **Conditionnel à un refus tardif suivi d'un changement de suite compatible. Peut faire perdre une suite valide et son affichage dans les lectures et les exports. Aucun impact direct sur T-41.** `docs/tasks/PLAN-T-65.md:62`, `:105` et `:118`, `frontend/src/companies/useEvaluationAutosave.ts:135`, `:193` et `:240`.

2. **Mineur — L'état en cache peut encore autoriser un second envoi de texte après un 422.** Partir d'un « Autre » confirmé dans l'écran. Une autre session le remplace par « Emploi ». Le premier PATCH de texte reçoit 422 et l'utilisateur a déjà tapé une nouvelle version. Sans nouveau choix local, le § 3.1 utilise `server.current` qui indique encore « Autre ». Le hook actuel lance la relecture puis reprend la file immédiatement. Une minuterie active ou un texte en file protège aussi le groupe pendant la réconciliation. Le nouveau texte peut donc repartir seul avec un « Autre » périmé et provoquer un deuxième 422. **Correction proposée.** Lorsqu'un 422 indique que le texte ne s'applique plus au choix enregistré, suspendre son renvoi jusqu'à la confirmation du parent ou traiter l'incompatibilité explicitement. La relecture peut actualiser l'état confirmé tout en préservant une nouvelle sélection locale cohérente. Tester la relecture différée et vérifier qu'aucun PATCH de texte seul ne la précède. **Rare, conditionnel à une modification concurrente du parent et à une nouvelle frappe avant le retour du refus. Le serveur protège les données et le défaut peut faire répéter un refus. Aucun impact direct sur T-41.** `docs/tasks/PLAN-T-65.md:64` et `:120`, `frontend/src/companies/useEvaluationAutosave.ts:213` et `:333`.

3. **Suggestion — Préciser le moment où le test de migration injecte l'écart.** Un `NULL` ou une valeur mal classée posés avant la relance seront corrigés par l'étape de recalcul. Ce scénario vérifie la relance, tandis que le refus de supprimer le pivot avec un écart résiduel exige d'injecter l'écart après la copie ou de tester le contrôle séparément. Inclure alors une évaluation sans ligne dans le pivot et vérifier que sa colonne vaut `NULL`. **Lacune du scénario annoncé si l'écart est injecté avant la copie. Aucun impact direct sur T-41.** `docs/tasks/PLAN-T-65.md:34`, `:37` et `:94`.

## Contrôles locaux

- **136 tests Vitest réussis dans 4 fichiers**, 18,69 s, sur les suites ciblées de la grille, de « Mes passages », du suivi et des statistiques.
- **1 sonde Vitest réussie**, 57 tests ignorés. Sur le hook actuel, un changement de suite compatible pendant le refus d'une opportunité produit un PATCH de suite sans champ d'opportunité.
- Modèle Node en mémoire. Le prochain lot contenant une suite valide et un texte sous une opportunité refusée reçoit 422 suivant le contrat du plan. Le modèle couvre aussi le texte sous un « Autre » périmé et le recalcul de la migration avec des valeurs mal classées ou manquantes. Ces sondes portent sur les règles du plan avant implémentation.
- `git diff --check` réussi. Aucune base interrogée.

## Verdict

**Plan à revoir.** La procédure de reprise après un écart de migration est définie. Après un 422, le plan doit encore préserver la suite valide et empêcher qu'un texte reparte sous un choix refusé ou périmé.
