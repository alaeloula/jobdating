# Contre-revue du plan T-32 — Compléter, modifier, annuler un passage

Date : 04/12/2026. Plan **v1.1**. Branche vérifiée : `feature/T-32-modifier`. Base `develop` : `31c7a5c5669cd39caef018d4c3fed9456b83db08`. Documents non commités ; code T-32 non écrit.

Contre-revue selon le prompt, AGENTS.md et CLAUDE.md, par comparaison avec la première revue, CURRENT_TASK, ENT-06 et les services, l'écran, le hook et les tests existants. Les décisions 1 à 8 sont considérées comme validées. La maquette et les décisions T-30/T-31 consultées lors de la première revue restent les références ; aucune nouvelle recette visuelle n'est alléguée.

## Suivi des trois constats et des deux questions

| Point de la première revue | État | Réponse du plan v1.1 |
| --- | --- | --- |
| Constat 1 : distinguer erreur récupérable et fermeture définitive | **Corrigé dans le contrat du plan** | § 3.1 définit trois issues, conserve le motif métier malgré un GET en échec et interdit toute reprise après fermeture. § 3.3 prévoit 409 + GET 503, 422 + GET 503 + correction, et reprise après incident réseau. La condition d'un nouvel essai sans correction reste à préciser ci-dessous. |
| Constat 2 : fiche « À évaluer » hors jour J | **Corrigé** | Décision 6 et tableau § 3.2 : « Voir le passage » hors jour J ; les quatre combinaisons sont reprises dans § 3.3, sans POST de démarrage. |
| Constat 3 : ordre sauvegarde/annulation | **Corrigé** | § 2 distingue annulation d'abord → sauvegarde refusée, et sauvegarde d'abord → deux succès, puis annulation logique avec conservation de l'évaluation et du journal. Le second scénario part explicitement d'un passage « Évalué ». |
| Question 1 : validation des décisions 6 et 7 | **Répondue** | Décisions validées le 04/12. La décision 7 précise aussi le changement normal de mode après relecture, sans réinitialisation du hook. |
| Question 2 : clic sans écriture en attente | **Répondue** | Décision 8 validée : retour direct, sans nouvelle relecture ni prétention de nouvelle validation serveur. L'éligibilité après un refus antérieur nécessite la précision du constat suivant. |

## Nouveau constat

### 1. Mineur — Une file vide après un refus antérieur ne suffit pas à autoriser le message de succès

**Plan :** décision 8, ligne 18 ; § 3.1, lignes 51–53 ; tests § 3.3, ligne 70. **Code de référence :** `frontend/src/companies/useEvaluationAutosave.ts:181`, `:199`, `:282`.

**Problème constaté par lecture :** la règle « une valeur refusée n'est jamais présentée comme enregistrée » est bien ajoutée, mais le plan ne définit pas le traitement d'une erreur déjà présente au clic, sans correction. Le hook actuel retire la requête en vol, rétablit la rubrique refusée et conserve son erreur. Sa file peut alors être vide. `flush()` compare le compteur de refus à sa valeur au début de l'appel ; il ne consulte pas les erreurs antérieures. Il peut donc résoudre `true` malgré une erreur encore affichée. `busy === false`, `status === 'saved'` et même `flush() === true` ne prouvent pas, à eux seuls, l'absence d'un refus non traité.

**Scénario à ajouter :** choisir une étiquette, recevoir une 422 avant le clic de finalisation, attendre la fin de la relecture, puis cliquer sur « Enregistrer les modifications » sans corriger. Variante : recevoir la 422 pendant une première finalisation, puis cliquer une seconde fois sans correction. Les tests prévus ne couvrent que la reprise **après correction** ; le test T-31 existant couvre un refus **pendant** l'attente.

**Impact :** une reprise mécanique de `flush()` peut faire disparaître l'erreur au retour vers la liste avec un message global de succès, alors que le choix tenté a été refusé. La valeur refusée est normalement rétablie : aucune écriture de cette valeur ni perte en base n'est démontrée. C'est une lacune de la condition de finalisation du plan, pas un défaut T-32 reproduit en exécution.

**Correction minimale :** préciser que le retour direct s'applique quand rien n'est en attente **et qu'aucun refus non résolu ne subsiste**. Prévoir une garde explicite des refus antérieurs, sans remplacer les contrôles de file et de fermeture. Tant que le refus reste non traité, conserver le message et la possibilité de corriger, sans succès global. Ajouter les deux chronologies ci-dessus, puis vérifier qu'une correction effectivement confirmée permet le retour. Ne pas imposer de GET supplémentaire : la décision 8 reste applicable.

**Fréquence / report :** pas nécessairement rare : un refus de référentiel suivi d'un clic suffit. Correction limitée au contrat de finalisation et à ses tests, sans blocage du travail backend ; à intégrer à T-32 car cette condition sera réutilisée par les écrans suivants.

## Faisabilité et points vérifiés sans remarque

- **Succès :** le hook permet de vider immédiatement le commentaire et d'attendre les confirmations. Une sauvegarde en vol doit toujours passer par cette barrière ; ne pas déduire le retour direct du seul statut visuel, ni ignorer le commentaire différé. `flush()` peut être appelé même sans attente : cela n'envoie aucune nouvelle requête dans ce cas. Prévoir une réponse PATCH retardée dans le test du mode « Modifier » et vérifier l'absence de navigation avant confirmation.
- **Erreur réparable :** les nouvelles tentatives réseau/5xx conservent le corps et l'UUID ; les 422 rétablissent les rubriques refusées et remettent les autres en file. Les trois issues sont réalisables sans réinitialiser le hook ni modifier les fusions par couple de T-31. La garde du constat 1 doit compléter la barrière, pas remplacer la protection contre les refus survenus pendant son attente.
- **Fermeture :** `closed.current` et le statut `closed` arrêtent les écritures et font échouer la barrière. Pour respecter le nouveau contrat, l'écran doit conserver le motif reçu dans `onClosed` indépendamment de l'avertissement de relecture et du message générique de finalisation. Un simple copier-coller de `finish()` ne suffit pas : son message d'échec générique et celui de `reread()` peuvent actuellement remplacer la raison. Cette adaptation est désormais explicitement requise par le plan.
- **Pas de régression de Terminer :** conserver la séquence commentaire → confirmations → `finish` pour « À évaluer ». Le nouveau retour du mode « Modifier » intervient après les confirmations et n'appelle jamais `finish`. Les messages propres à ces deux actions doivent rester distincts. Les scénarios de fermeture et d'échec de relecture doivent aussi vérifier le chemin partagé utilisé par Terminer.
- **Caches et départ :** § 3.1 reprend explicitement les effets auparavant portés par `write` : caches du passage, de la liste et de la fiche, puis départ intentionnel sans confirmation. L'invalidation ou l'alimentation par la dernière réponse confirmée est faisable sans GET bloquant supplémentaire. Éviter de remettre dans le cache une ancienne `p.evaluation` ; tester la réouverture après succès. La protection de départ reste active tant que les sauvegardes ne sont pas confirmées.
- **Décision 8 :** l'absence de relecture est acceptée. Une annulation dans une autre session ou le passage de minuit, inconnus de cet écran après sa dernière confirmation, ne seront pas détectés par ce simple retour. Il ne réalise aucune nouvelle écriture et ne constitue pas une nouvelle autorisation serveur ; le plan le précise correctement. Ce choix validé n'est pas rouvert comme constat.
- **Fiche :** les quatre libellés sont cohérents avec le statut et l'ouverture temporelle ; chaque lien vise le passage existant. « Nouvel entretien » reste une action distincte avec confirmation. Aucun besoin de nouvelle route ni de création à la reprise.
- **Backend :** suppression ciblée d'`evaluation_locked`, périmètre et liste blanche conservés, jour J contrôlé après les verrous. Tests prévus sur l'identité et les heures immuables, l'absence de nouveau passage, l'audit, le renvoi idempotent, l'absence de changement, les deux ordres avec Terminer et les deux ordres avec annulation : cohérents avec les services existants. Pour Terminer, l'heure doit rester celle du premier `finish` réussi, y compris si une sauvegarde suit ; elle passe naturellement de null à cette heure lors de la première terminaison.
- **Tests à préciser lors de la réalisation :** pour le 409 + GET 503, exercer les deux codes `passage_closed` et `passage_cancelled` ; vérifier aussi le 404. Conserver les tests de changement de mode avec écriture en vol, les couples parent/dépendance et la création retardée de recruteur. Ces vérifications complètent les scénarios explicitement prévus, sans réécriture des mécanismes T-31.

## Questions éventuelles

Aucune décision métier supplémentaire demandée. Les deux questions précédentes sont closes. La précision du constat 1 porte sur le respect de la condition « tout confirmé » déjà retenue, sans remettre en cause la sauvegarde automatique ni le retour sans relecture.

## Contrôles locaux et limites

`npx vitest run src/companies`, exécuté dans `frontend` : **108 tests réussis, 6 fichiers, 12,49 s, code 0**. Ces tests vérifient le socle existant ; ils ne prouvent pas la réalisation des nouveaux scénarios T-32. Aucun nouveau test ou sonde ajouté au dépôt. L'analyse du refus antérieur repose sur la lecture du hook, pas sur un test T-32 exécuté.

Branche et base vérifiées. Aucun test backend, lint, build ou recette navigateur exécuté pour cette contre-revue documentaire. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation ni migration de `jobdating`. Seul ce rapport est créé ; aucun code modifié, aucun commit ni push.

## Verdict

**Plan validé après corrections mineures.** Les trois constats précédents sont traités et les deux questions ont reçu une réponse validée. Compléter la condition du retour direct et les tests pour une rubrique refusée avant le clic ou non corrigée après un premier essai ; le reste du plan est réalisable avec les mécanismes existants et les adaptations d'écran annoncées.
