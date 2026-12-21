# Contre-revue du plan T-40b — Espace apprenant, « Mes passages »

**18 décembre 2026** · JD-46 · plan v1.1 · `feature/T-40b-mes-passages` · base `develop` (`7c90c55`) · avant implémentation.

La contre-revue s’appuie sur le plan v1.1, les décisions validées dans la tâche courante, la première revue et les règles APP-02, RG-EVA-04 et PC-12. [Plan v1.1](../tasks/PLAN-T-40b.md) · [Tâche courante](../tasks/CURRENT_TASK.md) · [Première revue](REVIEW-PLAN-T-40b.md) · [CDC, APP-02](../reference/CAHIER_DES_CHARGES_V2.md#L865)

## Suivi des six constats

| N° | État | Section et vérification |
| --- | --- | --- |
| 1 | **Corrigé** | **§ 2.1 et § 2.3.** Les lectures se fondent sur les passages non annulés. Le plan interdit l’usage des évaluations et de l’heure de fin. Il exige l’égalité des deux réponses avant et après finalisation et évaluation, avec des valeurs attendues pour la présence, l’heure, l’ordre, le rang et `met`. Le second passage rend le contrôle du tri sensible à l’ordre de finalisation. [Plan:24](../tasks/PLAN-T-40b.md#L24) · [Plan:41](../tasks/PLAN-T-40b.md#L41) |
| 2 | **Corrigé** | **§ 1, point 7 et § 3.1.** La barre basse existante est confirmée sur téléphone et ordinateur dans les deux documents. Le plan vérifie l’ordre, l’onglet actif, l’accès direct et la lisibilité à 375 px. [Tâche:22](../tasks/CURRENT_TASK.md#L22) · [Plan:53](../tasks/PLAN-T-40b.md#L53) |
| 3 | **Corrigé** | **§ 3.2 et § 3.3.** La même pastille est prévue en Cartes, en Liste et sur « Ma journée ». Les tests couvrent ses deux valeurs, le lien filtré, le cumul avec les filtres existants, la valeur inconnue et l’effacement. [Plan:58](../tasks/PLAN-T-40b.md#L58) · [Plan:68](../tasks/PLAN-T-40b.md#L68) |
| 4 | **Corrigé** | **§ 2.1 et § 2.3.** Le retrait autorisé du courant et l’absence de courant ne retirent pas l’historique. Le jeu de test conserve l’événement archivé et vérifie que « Ma journée » reste vide pour l’apprenant retiré. Un passage historique conserve le nom de l’entreprise malgré la désactivation du compte. [Plan:27](../tasks/PLAN-T-40b.md#L27) · [Plan:43](../tasks/PLAN-T-40b.md#L43) |
| 5 | **Corrigé** | **§ 2.1, § 2.2, § 3.1 et § 3.3.** `started_at` porte un décalage explicite. La date de l’événement est civile. Le rang et le tri ont chacun un départage par identifiant. Le test de fuseau traverse minuit et distingue le titre du groupe de la date-heure affichée. [Plan:25](../tasks/PLAN-T-40b.md#L25) · [Plan:34](../tasks/PLAN-T-40b.md#L34) · [Plan:66](../tasks/PLAN-T-40b.md#L66) |
| 6 | **Corrigé** | **§ 2.2 et § 2.3.** `met` est calculé en une lecture groupée limitée aux entreprises autorisées. Le budget de requêtes de T-45 est conservé avec des valeurs vraies et fausses à chaque volume. [Plan:36](../tasks/PLAN-T-40b.md#L36) · [Plan:47](../tasks/PLAN-T-40b.md#L47) |

## Nouveaux constats

### 1. Mineur — Vérifier l’invariance dès la sauvegarde de l’évaluation

**§ 2.3 et § 4.** Le scénario compare un passage initial `a_evaluer` et le même passage après finalisation et évaluation complète. La sauvegarde et la finalisation sont deux actions distinctes. Un passage peut déjà avoir une évaluation enregistrée alors qu’il reste `a_evaluer`. Les deux extrémités du scénario peuvent donc donner les mêmes réponses si une régression introduit un traitement spécial pour le seul état intermédiaire, par exemple en masquant ce passage jusqu’à la finalisation. La liste blanche resterait respectée, mais la disparition temporaire signalerait une sauvegarde. C’est une lacune de couverture du plan. [Plan:41](../tasks/PLAN-T-40b.md#L41) · [Plan:75](../tasks/PLAN-T-40b.md#L75) · [routes/api.php:198](../../backend/routes/api.php#L198) · [EvaluationService.php:136](../../backend/app/Services/Evaluations/EvaluationService.php#L136)

**Correction proposée.** Capturer les deux réponses dès le démarrage, après une première sauvegarde alors que le passage reste `a_evaluer`, puis après finalisation. Les comparer à la même référence, avec le passage et `met: true` attendus dès la première lecture. Au § 4, citer à la fois la projection et l’indépendance de la sélection, de l’ordre, du rang et de l’heure à l’égard de l’évaluation.

**Non reportable.** La sauvegarde avant finalisation fait partie du parcours normal et peut révéler une information d’évaluation si elle modifie les réponses.

### 2. Mineur — Vérifier l’isolement du cache avant l’arrivée des réponses du second compte

**§ 3.3.** La phrase « les deux écrans de B n’affichent que ses entreprises » peut être testée uniquement après le chargement de B. Le test passerait alors si les écrans avaient affiché brièvement les réponses de A puis les avaient remplacées. Il peut aussi manquer le contrôle de session si le faux réseau s’arrête immédiatement à l’annulation. La clé « Ma journée » est déjà commune aux comptes successifs et le plan prévoit également une clé commune pour le nouvel historique. Le code de référence purge ces clés lors du changement de session. [Plan:56](../tasks/PLAN-T-40b.md#L56) · [Plan:69](../tasks/PLAN-T-40b.md#L69) · [events/api.ts:168](../../frontend/src/events/api.ts#L168) · [session.ts:25](../../frontend/src/auth/session.ts#L25)

**Correction proposée.** Garder les deux réponses de B en attente et vérifier l’absence des sentinelles de A dès l’ouverture sous B. Faire livrer la réponse tardive de A par le faux réseau même après l’annulation. Vérifier à nouveau l’absence de données de A, puis rendre les réponses de B et vérifier ses données et pastilles attendues.

**Non reportable pour la couverture.** Le changement de compte sur un poste partagé peut exposer l’historique d’un autre apprenant si la purge ou la protection des réponses tardives régresse. Aucun défaut du mécanisme existant n’a été constaté dans cette revue du plan.

### 3. Suggestion — Faire échouer le test de `met` si un seul prédicat disparaît

**§ 2.3.** Les trois cas négatifs sont nommés. S’ils se recouvrent dans le même jeu de données, retirer un seul prédicat peut laisser les autres exclure la même entreprise. Par exemple, une rencontre d’un autre apprenant qui est aussi ancienne ne vérifie pas à elle seule l’isolation si le filtre de l’événement courant reste actif. [Plan:46](../tasks/PLAN-T-40b.md#L46)

**Correction proposée.** Utiliser trois entreprises visibles distinctes. Prévoir pour chacune uniquement une cause d’exclusion : passage non annulé d’un autre apprenant dans le courant, passage non annulé du bon apprenant dans un ancien événement, passage annulé du bon apprenant dans le courant. Attendre trois valeurs `false` et au moins un témoin `true`, puis retirer chaque prédicat séparément dans les mutations ciblées.

**Non rare si un prédicat manque.** Le badge serait erroné dans des cas ordinaires, avec un enjeu d’isolation sur le prédicat de l’apprenant. Le plan prévoit déjà ces règles. La précision porte sur leur preuve.

## Contrôles locaux

- Les tests de référence de l’espace apprenant, des vues Entreprises et de la navigation passent dans Vitest (**37 tests, 3 fichiers**).
- Le backend et le frontend de référence sont inchangés depuis la première revue. Ses **3 tests backend réussis et 17 assertions** sur la base de test restent la référence serveur. Les scénarios T-40b et leurs mutations sont encore au stade du plan.

## Verdict

**Plan validé après corrections mineures.** Les six constats initiaux sont levés. Compléter les scénarios de confidentialité en précisant l’état intermédiaire après sauvegarde, le contrôle du cache pendant le changement de compte et les témoins indépendants du calcul de `met`.
