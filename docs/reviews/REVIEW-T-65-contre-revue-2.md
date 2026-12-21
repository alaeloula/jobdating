# Contre-revue n° 2 du code T-65 — Opportunité à choix unique

17 décembre 2026 · JD-52 · Branche `feature/T-65-opportunite-unique` · Base `develop`, `3b8b2b2`. Deuxième et dernière contre-revue, sur les changements en cours. Les cas E-01 à E-15 et la règle simple du groupe suite, opportunité et texte sont pris en compte comme décisions acceptées.

## Suivi des trois constats

| Nº | État | Vérification |
| --- | --- | --- |
| 1. Effacement répété à la réactivation | **Partiel** | Si le premier PATCH d’effacement réussit, le suivant omet la clé de dépendance et conserve le choix fait entre-temps par une autre session. Les tests couvrent l’opportunité et le recruteur sans préférence disponible. Si l’effacement attend toujours son premier envoi, le lot fusionné contient bien le `null`. Le nouveau constat 1 concerne un premier PATCH refusé. `frontend/src/companies/evaluation.test.tsx:1465`, `:1491`, `:1631`, `:1659`. |
| 2. Ancien recruteur proposé après un nouveau choix confirmé | **Partiel** | Dans la même grille, choisir B, attendre sa confirmation, couper et rallumer propose bien B. Une réponse qui contient un recruteur sans choix envoyé et un 422 sur le recruteur laissent la préférence intacte. Le nouveau constat 2 concerne une préférence plus récente déjà relue lorsque la réponse du PATCH arrive. `frontend/src/companies/evaluation.test.tsx:1688`, `frontend/src/pages/CompanyInterviewPage.tsx:325`. |
| 3. Test du contrôle de version après un 422 | **Corrigé** | Le test envoie le premier texte et l’étiquette dans le même lot. Après la nouvelle frappe et le refus de l’étiquette, seul le second texte repart. Retirer le contrôle de version en mémoire fait échouer l’assertion sur le premier texte, qui repart alors lui aussi. `frontend/src/companies/evaluation.test.tsx:1718`, `:1746`. |

Les deux corrections majeures de la revue initiale sont confirmées dans leurs scénarios. Pendant un PATCH de note, « Non retenu » puis « Retenu » envoie bien `opportunity_id: null`. Le texte d’un « Autre » historique absent des options reste affiché après la relecture ou la sauvegarde. Les tests ciblés couvrent ces réponses avec un catalogue incomplet ou indisponible. `frontend/src/companies/evaluation.test.tsx:1465`, `:1518`, `:1536`.

## Nouveaux constats

1. **Mineur — Un effacement refusé avec son lot peut être perdu à la réactivation.** Partir de « Retenu / Stage ». Pendant un PATCH de note, choisir « Non retenu » et une étiquette devenue inactive. Le lot suivant contient la nouvelle suite, `opportunity_id: null` et l’étiquette. Revenir à « Retenu » pendant son envoi. Le serveur refuse le lot sur `strength_ids`, donc Stage est toujours enregistré. La réactivation a avancé la version de l’opportunité et la branche 422 écarte le `null`. Le lot suivant envoie « Retenu » seul, et Stage revient. Le même scénario ramène l’ancien recruteur si l’entretien est réactivé sans préférence disponible. **Rare, mais modifie le résultat enregistré par rapport à la saisie. À corriger avant fusion.** Après un 422 limité à un autre champ, conserver l’effacement valide si le lot qui le portait a échoué et que le choix local de la dépendance reste vide. Un choix explicite plus récent doit garder la priorité. Tester ces deux cas avec le véritable lot mixte, en complément du cas où l’effacement a réussi. `frontend/src/companies/useEvaluationAutosave.ts:275`, `:326`, `:332`.

2. **Mineur — Une réponse tardive peut rétablir une préférence de recruteur périmée.** Choisir B sur un passage. Pendant que sa réponse est retenue, une autre session choisit C sur un autre passage de la même entreprise. Actualiser les options dans la première grille et vérifier que le cache contient C. La réponse de sauvegarde arrive avec B dans l’évaluation de son passage. `onSaved` en déduit que B est le dernier recruteur de l’entreprise et écrase C dans le cache. Un cycle couper puis rallumer envoie B, ce qui remplace aussi C côté serveur. La sonde reproduit ce résultat avec une réponse normale retardée et avec `replayed: true` après une réponse perdue. Dans le second cas, le renvoi restitue l’évaluation du passage et ne réécrit pas la préférence de l’entreprise. **Rare, mais peut changer le recruteur enregistré. À corriger avant fusion.** Fonder la présélection sur une préférence confirmée par le serveur et préserver une valeur d’options relue après le départ du PATCH. Utiliser `replayed` pour traiter le renvoi comme une relecture. Si la préférence est incertaine, la relire avant de l’utiliser pour un choix automatique. Tester les deux ordres de réponse. `frontend/src/companies/useEvaluationAutosave.ts:221`, `frontend/src/pages/CompanyInterviewPage.tsx:329`, `frontend/src/companies/EvaluationGrid.tsx:518`, `backend/app/Services/Evaluations/EvaluationService.php:133`, `:259`.

## Contrôles locaux

- `npm run lint` réussi. `npx vitest run` a réussi **448 tests dans 27 fichiers** en **45,86 s**. `npm run build` réussi avec l’avertissement Vite sur la taille du bundle principal.
- Vitest ciblé avec API fictive, **11 tests réussis en 8,85 s**. Les huit tests du dépôt rejoués couvrent les corrections et leur non-régression. Les trois sondes ajoutées en mémoire vérifient le refus, la réponse tardive et le renvoi avec le même `save_id`.
- Les **deux sondes** de l’effacement dans un lot refusé ont reproduit la réapparition de la valeur en **3,73 s**, pour l’opportunité puis le recruteur.
- Mutation ciblée en mémoire, **1 échec attendu en 5,75 s**. Le retrait de la condition de version provoque le renvoi du premier texte et le test ajouté le détecte.
- `git diff --check` réussi. La suite backend reste couverte par les **264 tests et 2 700 assertions** exécutés lors de la première contre-revue sur le code serveur inchangé. Les contrôles de cette contre-revue portent sur les changements frontend.

## Verdict

**À fusionner après corrections mineures.** Les corrections répondent aux reproductions initiales. Deux cas touchant aux données doivent encore être traités avant fusion, l’effacement à préserver après un refus hors groupe et la préférence de recruteur à préserver lorsqu’une réponse est plus ancienne que les options déjà relues.
