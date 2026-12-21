# 5e contre-revue du plan T-65 — Opportunité à choix unique

16 décembre 2026 · JD-52 · Plan v1.5 · Branche `feature/T-65-opportunite-unique` · Base `develop`, `3b8b2b2`.

## Suivi de la quatrième contre-revue

| Constat | État | Vérification |
| --- | --- | --- |
| 1. Une erreur sur une étiquette faisait abandonner une opportunité valide | **Corrigé** · § 3.1, lignes 118 et 134 | La purge dépend des champs désignés dans la réponse 422. Si seule l’étiquette est refusée, « Stage » repart. Si l’opportunité figure aussi dans les erreurs, le groupe est purgé. Un conflit de `save_id` conserve son renvoi sous un nouvel identifiant. |
| 2. L’abandon pouvait rester invisible après un échec de relecture | **Corrigé** · § 3.1, lignes 119 à 125 et 133 | Dès le 422, le message nomme la suite, l’opportunité et son texte. Il reste visible pendant le GET et à côté de « Réessayer » si le GET échoue. Une relecture réussie affiche les valeurs enregistrées et invite à les vérifier. Le scénario 2 quater vérifie l’annonce avant et après l’échec. |
| 4. L’attente des deux actions de finalisation était insuffisamment définie | **Corrigé** · § 3.1, lignes 124 et 135 | La resynchronisation entre dans le critère de `flush()`. Un 422 interrompt une tentative déjà engagée. Un clic pendant la relecture attend son issue et cette tentative se termine sans valider le passage ni quitter la grille. Le scénario 2 sexies couvre « Terminer » et « Enregistrer les modifications », la relance du GET et le nouveau clic après vérification. |
| 5. L’ancien client était décrit comme pouvant encore enregistrer son renvoi | **Corrigé** · §§ 2.1 et 2.5, lignes 44 et 81 à 84 | Le client renvoie les autres rubriques avec un nouvel identifiant. Lors de la bascule hors du jour J, le serveur refuse ce second PATCH. Le texte de la procédure et le test attendu concordent. |

Le constat 3 reste **reporté en E-13**, conformément à l’accord du responsable. Il concerne une réponse réussie qui révèle un changement effectué dans une autre session. Lors d’un **refus du groupe**, la v1.5 prévoit la purge du texte en file, l’annulation de sa minuterie et le verrouillage des trois champs jusqu’à la relecture réussie. Les autres rubriques peuvent continuer à être sauvegardées. Aucun autre chemin de renvoi d’un texte seul sous un choix déjà refusé n’a été identifié dans ces règles.

## Nouveau constat

1. **Mineur — Compléter le scénario 2 quinquies par un changement de suite pendant le refus de l’étiquette.** Mettre « Stage » et une étiquette dans le même lot, choisir « Non retenu » pendant l’envoi, puis faire refuser uniquement l’étiquette. Sur la grille actuelle, une sonde reproduit un renvoi contenant à la fois `outcome: non_retenu` et l’ancien `opportunity_ids: [1]`. L’effacement automatique a bien changé la version de l’opportunité, mais la branche de renvoi vérifie seulement si elle figure dans la file. Transposé tel quel au champ unique, ce renvoi produirait un second 422 et obligerait l’utilisateur à ressaisir « Non retenu ». **Correction minimale.** Appliquer la priorité à la saisie récente déjà prévue au § 3.1 aussi à l’effacement implicite. Le test doit vérifier que le PATCH conserve « Non retenu », exclut l’ancien identifiant et le texte non vide, puis relire la suite enregistrée. **Rare**, car il faut un lot mixte, une étiquette refusée et un changement de suite pendant l’attente. Aucun impact direct sur T-41. Ce cas peut être couvert pendant l’implémentation de T-65. Références — `docs/tasks/PLAN-T-65.md:63`, `:118` et `:134`, `frontend/src/companies/useEvaluationAutosave.ts:204` et `:250`.

## Contrôles locaux

- **136 tests Vitest réussis dans 4 fichiers** en 25,27 s sur la branche de référence. Les suites couvrent la grille, « Mes passages », le suivi et les statistiques.
- **3 sondes Vitest réussies** avec une API fictive et inspection des PATCH. Elles vérifient le renvoi de « Stage » après le seul refus de l’étiquette, le renvoi du lot complet sous un nouvel identifiant après `save_id_conflict` et la présence de l’ancien choix dans le cas « Non retenu » décrit ci-dessus.
- `git diff --check` réussi. Aucune base interrogée. Les tests du champ unique, de la migration et de la resynchronisation v1.5 restent à exécuter sur leur implémentation.

## Verdict

**Plan validé après corrections mineures.** Les quatre constats à reprendre sont corrigés dans la v1.5. Le développement peut commencer en intégrant la variante du scénario 2 quinquies aux tests de sauvegarde.
