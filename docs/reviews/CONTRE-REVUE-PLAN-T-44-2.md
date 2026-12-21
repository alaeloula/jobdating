# 2e contre-revue du plan T-44 — Suivi des passages par l'équipe CME

14 décembre 2026 · Plan v1.2 · Branche `feature/T-44-suivi-passages` · Base `develop` : `dc20353` · Documents non commités.

Contre-revue documentaire avant implémentation. Références : prompt de deuxième contre-revue, plan v1.2, revue initiale et première contre-revue, décisions validées et code existant des évaluations et de l'annulation des passages. Les références métier et la Figure 7 de la V3 examinées dans les revues précédentes restent applicables.

## Suivi des constats

| Constat de la première contre-revue | État | Vérification |
| --- | --- | --- |
| 1 — Annulation non détectée à révision zéro | **Corrigé dans le plan.** | Décision 12 et § 2.3 (`PLAN-T-44.md:22` et `:48`) : lecture de la révision et du statut effectif ; les deux valeurs attendues sont exigées à l'écriture. Sans ligne de suivi, le statut effectif est comparé après verrouillage et relecture du passage. Une annulation depuis l'affichage produit donc 409. Après relecture, la reprise explicite est autorisée. |
| 2 — Ancien contrat de concurrence dans les tests | **Corrigé.** | § 2.7 (`PLAN-T-44.md:81`) distingue les champs absents ou mal formés (422), la révision périmée (409), l'aller-retour en trois étapes et l'annulation après affichage. `expected_status` a désormais un rôle explicite pour l'état initial ; il n'est plus un vestige du contrôle par statut seul. |

Les cinq corrections de la revue initiale restent présentes : protection du type final par révision, atomicité des commentaires avec l'audit, attribution de la dernière modification au compte, conservation d'un type désactivé sans changement et relectures après écriture/conflit.

## Contrat de concurrence

| Situation | Résultat prévu par la v1.2 |
| --- | --- |
| Absence de suivi, passage annulé depuis l'affichage | Révision toujours 0, mais statut effectif différent : **409**, sans mutation ni audit de suivi. L'audit de l'annulation déjà validée reste naturellement présent. |
| Relecture du passage annulé, puis reprise volontaire | Révision 0 et statut attendu « Abandonné » concordent ; création du suivi avec révision 1 et statut choisi, sous réserve des validations métier. |
| Deux créations concurrentes depuis l'absence de suivi | Le passage constitue le verrou commun même sans ligne de suivi. Après le premier changement validé, la seconde requête relit une révision positive et refuse l'ancienne révision 0. |
| Modification du type final seul | Incrément de révision, donc refus d'une écriture fondée sur l'ancienne révision même si le statut reste « Concluant ». |
| Aller-retour du statut | Deux changements donnent r+1 puis r+2 ; une demande portant r reste refusée malgré le retour au statut initial. |
| Annulation du passage après création d'un suivi | Le statut enregistré reste prioritaire : l'annulation ne change pas le statut effectif du suivi. L'absence de conflit supplémentaire sur ce seul événement est cohérente avec la décision 4. |
| Enregistrement sans changement | Contrôle de concurrence d'abord, puis absence d'écriture et d'audit. Un véritable non-changement n'incrémente pas la révision ; une demande périmée ne contourne pas le contrôle sous ce prétexte. |

Le code actuel d'annulation verrouille déjà le passage (`backend/app/Services/Passages/PassageService.php:240`). Le plan utilise ce même verrou pour relire l'état avant de décider. L'annulation est définitive : dans l'état initial sans suivi, elle ne peut pas effectuer un aller-retour silencieux vers « non annulé ». Une évolution ultérieure permettant de rétablir un passage devrait réexaminer cette hypothèse.

**Aucun chemin restant identifié dans les opérations décrites où le statut effectif change sans protection de l'écriture périmée.** Cette conclusion porte sur le contrat ; l'implémentation devra réellement relire l'état courant après acquisition du verrou.

## Point de prudence : recruteur facultatif

**Conservé et mieux couvert.** Les décisions 9, 13 et 15 restent inchangées sur le fond : le recruteur est un contact facultatif, distinct du compte qui a enregistré l'évaluation. « Retenu » puis « Concluant / CDD » ne requiert ni recruteur ni contact d'entreprise. Sans évaluation, aucun auteur n'est inventé.

Le § 2.2 maintient les jointures externes et une ligne par passage ; le § 2.3 exclut toute dépendance du statut au recruteur ; le § 2.6 laisse ses colonnes vides. Le contact de repli reste identifié comme contact d'entreprise, sans être présenté comme une personne ayant saisi l'évaluation.

Le § 2.7 (`PLAN-T-44.md:87`) exige maintenant des assertions explicites sur la liste, les compteurs, le filtre CDD, le détail, le CSV et l'Excel. Il couvre une demande d'entretien fausse ou vraie sans recruteur, un contact absent ou présent, et un suivi En cours sans recruteur dans le bandeau. Une jointure interne accidentelle doit faire échouer ces tests. L'identité affichée reste le compte `updated_by`, conformément à `EvaluationService.php:237`.

## Nouveaux constats

Aucun nouveau constat bloquant, majeur, mineur ou suggestion à ajouter sur cette version du plan. Aucun point supplémentaire à reporter dans `docs/ERREURS_A_CORRIGER.md`.

## Tests prévus et points vérifiés sans remarque

- **Sensibilité à la concurrence :** le plan exige un chevauchement effectif sur deux connexions, deux créations concurrentes, les changements de type seul et les révisions périmées. Il demande que le retrait du verrou ou de la comparaison de révision soit détecté. Le cas annulation à révision zéro exerce séparément la comparaison du statut effectif. Ces exigences couvrent désormais les protections attendues ; elles devront être prouvées lors de la revue du code.
- **Atomicité des commentaires :** les pannes d'audit sont prévues pour ajout, correction et suppression ; le retrait de la transaction doit rendre les tests rouges. Les deux ordres correction/suppression, l'état stocké et l'absence de trace indue sont vérifiés. Le texte témoin est recherché dans toute la trace d'audit.
- **Attendus indépendants :** valeurs écrites à la main, rencontres répétées, type désactivé, comptes supprimés, ordre stable des commentaires, plus de 50 passages et commentaires exclus comme témoins négatifs. La comparaison écran/export n'est plus la seule preuve contre une erreur commune de requête.
- **Frontend :** les tests doivent constater les relectures et vérifier la nouvelle révision et le nouveau statut effectif au prochain essai. Les relectures après 409 d'export, le blocage de l'export pendant les mises à jour et les erreurs avec données en cache restent prévus.
- **Droits et confidentialité :** les barrières de rôle et de permission, la Direction sans écriture, le rattachement du commentaire au passage et l'absence de texte dans l'audit restent explicités. Le recruteur facultatif n'élargit aucun périmètre.
- **Rappels/T-41 :** la décision 17 et le schéma prévoient maintenant `notification_outcome` (`sent` ou `skipped`) avec un marquage persistant. Les jalons anciens ou à zéro traités sans notification ne redeviennent pas éligibles. Dans ce contrat, `notified_at` indique aussi la date de traitement d'un jalon écarté ; le motif permet de distinguer ce cas d'une notification envoyée. Les calculs du bandeau, indépendants des autres filtres, restent distincts des compteurs de la sélection.
- **Exports :** même sélection et instantané de génération, numéros de passages pour relier les onglets, commentaires limités à la sélection, mentions, neutralisation et refus 409 sur changement de l'événement implicite restent prévus.

## Contrôles locaux et limites

Lecture du plan v1.2 et des revues précédentes, relecture des instructions du dépôt, vérification des chemins existants d'annulation et d'évaluation, contrôle de la branche et de la base. `git diff --check develop` réussit, avec un avertissement de conversion future LF/CRLF sur `CURRENT_TASK.md`.

**Aucun test applicatif ni mutation de code exécuté pendant cette contre-revue de plan.** Les tests cités ci-dessus sont des engagements du plan, pas des résultats d'exécution. Aucune base interrogée ni donnée réelle consultée. La validation du code T-44 nécessitera les résultats locaux de l'implémentation et des contrôles de sensibilité demandés.

## Verdict

**Plan validé.** Les deux constats de la première contre-revue sont corrigés, le contrat de concurrence couvre les chemins identifiés et le recruteur facultatif est explicitement protégé dans les lectures et les exports. La version 1.2 peut servir de base à l'implémentation.
