# Tâche courante – T-43 (JD-35) : régularisation d'un passage par l'administrateur

Branche prévue : `feature/T-43-regularisation` (base `develop`, `c69203e`), à créer après validation. Issue Jira : JD-35.

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer) ; développement à finir vers le 31/12.

**État : fiche validée le 28/12, décision ajoutée à `DECISIONS.md`. Plan : `PLAN-T-43.md`. Aperçu des écrans validé le 28/12, code écrit, revue Codex faite et corrigée (constat 8 reporté : E-32), les deux contre-revues faites et corrigées (reportés : E-33 à E-36). E2E passé le 28/12. Reste : commit et PR.**

## Références

- CDC **ADM-10** (RG-ADP-01 à 05), PC-08, matrice des droits 3.2, RG-PAS-02, 03, 05, 07, 09, 10 et 12, RG-EVA-05, 06, 09 et 10.
- DECISIONS 16/11 et 15/12 (suivi des passages), 23/11 (événements archivés, événement courant seul pour l'entreprise), 21 et 22/12 (T-67 : grille et recruteur).
- `PLAN-T-30.md` (ordre des verrous), `PLAN-T-31.md` (sauvegarde de la grille), `PLAN-T-32.md` (modifier, annuler), `PLAN-T-44.md`.

## Ce qui existe déjà

- L'entreprise démarre, évalue, termine, modifie et annule ses passages, seulement le jour J et dans l'événement courant.
- L'administrateur voit tous les passages dans « Suivi des passages », mais l'évaluation y est en lecture seule.
- Les droits `passages.create`, `evaluations.update`, `passages.cancel` et `passages.change_learner` existent. Les routes actuelles sont réservées au rôle entreprise.
- La base exige une heure de début pour chaque passage.

## Déjà décidé (CDC)

- **Administrateur seulement.** La CME et la Direction n'ont aucune de ces actions.
- **Créer** : événement, entreprise, apprenant parmi les inscrits, heure réelle si elle est connue ; évaluation facultative.
- **Corriger** : compléter ou modifier l'évaluation, changer l'apprenant, annuler.
- L'entreprise et l'événement d'un passage ne changent jamais, ni l'heure d'un passage démarré par l'entreprise.
- Le passage reste celui de l'entreprise : il apparaît dans ses passages et compte dans les statistiques.
- L'entreprise voit « Créé par l'administration » ou « Modifié par l'administration ».
- Chaque action est inscrite au journal d'audit, avec l'ancienne et la nouvelle valeur.

## Points à valider

### Les quatre plus importants

1. **Avant le jour J : un écart avec le CDC.** RG-ADP-04 permet d'agir « avant, pendant et après » l'événement. Mais avant le jour J, aucune rencontre n'a eu lieu, et un seul passage empêche ensuite de changer la date de l'événement (DECISIONS 23/11). Proposition : créer un passage **à partir du jour J seulement**, sans limite après. Une heure future est refusée.
2. **Heure inconnue.** Le CDC demande de laisser l'heure vide et de dater le passage du jour de l'événement. Proposition : afficher « **Heure non renseignée** » partout où l'heure apparaît (entreprise, apprenant, suivi, statistiques, exports). Ces passages sont classés en premier dans la journée.
3. **Changer l'apprenant.** L'évaluation, le statut de suivi et les commentaires sont liés au passage. Proposition : **tout est gardé** et passe au bon apprenant, après une confirmation qui montre les deux noms. Le passage disparaît de « Mes passages » du premier apprenant et apparaît chez le second.
4. **Où le faire.** Proposition : dans « **Suivi des passages** », un bouton « Ajouter un passage » et, dans le détail d'un passage, un bouton « Corriger ». Tous deux ouvrent une page dédiée avec la même grille que celle de l'entreprise. Ils sont visibles pour l'administrateur seulement.

### Les autres

5. **Événements concernés.** Tous, même les années précédentes, sauf un événement **archivé**, qui reste en lecture seule : il faut le désarchiver d'abord.
6. **Inscrits proposés.** L'apprenant et l'entreprise doivent être inscrits et non retirés de l'événement. Un compte désactivé depuis reste accepté et signalé : la rencontre a bien eu lieu.
7. **Rencontre déjà enregistrée.** Si l'apprenant a déjà un passage avec cette entreprise dans l'événement, un avertissement donne le nombre et demande de confirmer. Un double clic ne crée qu'un passage.
8. **Évaluation.** Même grille, mêmes règles et même sauvegarde automatique que pour l'entreprise. « Marquer comme évalué » termine le passage ; le retour à « À évaluer » n'existe pas.
9. **Heures.** L'heure de fin reste vide quand l'administrateur termine un passage : l'heure du clic, parfois des semaines plus tard, serait fausse. RG-PAS-03 ne prévoit pas ce cas. L'heure de début saisie à la création ne se corrige pas ensuite : en cas d'erreur, il faut annuler et recréer le passage.
10. **Annuler.** Après confirmation, comme pour l'entreprise : définitif, sans restauration. Le suivi affiche « Annulé par l'administration » au lieu de « Passage annulé par l'entreprise ».
11. **Mentions.** Visibles par l'entreprise (« Mes passages » et détail) et dans « Suivi des passages ». Jamais montrées à l'apprenant, et sans le nom de l'administrateur. Un passage créé puis corrigé garde « Créé par l'administration ». Aucune nouvelle colonne dans les exports.
12. **Recruteur.** L'administrateur peut choisir un recruteur déjà enregistré par l'entreprise. Il ne peut pas en ajouter, et le choix habituel de l'entreprise ne change pas.
13. **Pas de motif ni de notification.** Le CDC n'en demande pas : le journal garde l'auteur, la date et les valeurs ; l'entreprise voit la mention.

## Texte proposé pour DECISIONS (à ajouter après accord)

> 28/12/2026 | **Régularisation d'un passage (T-43).** Depuis « Suivi des passages », l'administrateur seul crée un passage au nom d'une entreprise, complète ou modifie l'évaluation, change l'apprenant ou annule. La création est possible à partir du jour de l'événement, sans limite après, pour tout événement non archivé. Si l'heure est inconnue, « Heure non renseignée » est affiché et le passage est daté du jour de l'événement. Un passage terminé par l'administrateur n'a pas d'heure de fin. Changer l'apprenant garde l'évaluation, le suivi et les commentaires. L'entreprise voit « Créé par l'administration » ou « Modifié par l'administration ». | Écart avec RG-ADP-04 : pas de création avant le jour J. Précise RG-PAS-03 et ADM-10 | Utilisateur (fiche T-43)

## Périmètre

- **Serveur** : migration, service de régularisation, routes réservées à l'administrateur, journal d'audit, mentions et heure inconnue dans les réponses et les exports existants.
- **Écrans** : page de création et de correction, boutons dans le suivi, mentions chez l'entreprise, « Heure non renseignée ».
- Aucune nouvelle dépendance ni aucun nouveau droit.

## Plan

1. **Migration** sur `passages` : heure connue ou non (vrai pour l'existant), date de la dernière modification par l'administration, origine « administration ». Aucune ligne existante ne change de sens.
2. **Service** : même ordre de verrous que T-30 (événement, inscription, tentative, passage). L'entreprise vient du passage ou du choix de l'administrateur, jamais de son compte. Les règles de la grille sont partagées avec `EvaluationService`, sans copie.
3. **Droits** : rôle administrateur **et** permission sur chaque route ; tests des cinq rôles.
4. **Le jour J**, l'entreprise peut avoir le même passage ouvert. Si l'apprenant a changé, sa sauvegarde suivante doit être refusée avec un message, pour ne jamais évaluer le mauvais apprenant.
5. **Heure inconnue** : un seul endroit décide de l'affichage, repris par les écrans et les exports.
6. **Écrans**, puis tests, défauts volontaires et vérification au navigateur à 375, 820 et 1 280 px, avec données fictives.

## Critères d'acceptation

- Un passage créé pour l'entreprise X apparaît dans « Mes passages » de X avec « Créé par l'administration » et compte une fois dans les statistiques, les alertes et les exports.
- CME, Direction, entreprise et apprenant : refus du serveur sur chaque action, et aucun bouton.
- Le lendemain de l'événement, l'administrateur peut créer, compléter, modifier, changer l'apprenant et annuler ; l'entreprise ne peut toujours rien modifier.
- Avant le jour J, sur un événement archivé, avec un non-inscrit ou une heure future : refus avec la raison.
- Heure inconnue : aucune heure inventée, ni à l'écran ni dans un export.
- Changer l'apprenant met à jour les deux apprenants dans les statistiques et dans « Mes passages », sans perdre l'évaluation ni le suivi.
- Chaque action figure dans le journal avec l'auteur, l'ancienne et la nouvelle valeur. Une action refusée ne laisse aucune trace partielle.
- Un double clic, ou une réponse perdue puis reprise, ne crée qu'un passage.

## Hors périmètre

Modifier le CDC ; restaurer un passage annulé ; changer l'entreprise ou l'événement d'un passage ; corriger l'heure d'un passage démarré par l'entreprise ; régularisation en masse ; reprise des passages historiques (T-63) ; erreurs notées E-01 à E-30 (T-49).
