# Contre-revue du plan T-44 — Suivi des passages par l'équipe CME

14 décembre 2026 · Plan v1.1 · Branche `feature/T-44-suivi-passages` · Base `develop` : `dc20353` · Documents non commités.

Revue documentaire avant implémentation, à partir du prompt de contre-revue, du plan, de `CURRENT_TASK.md`, de la revue initiale et du code existant. Les décisions validées du 14/12 sont prises comme référence. La V3 et sa Figure 7 ont été examinées lors de la revue initiale ; aucun changement de maquette n'est annoncé ici.

## Point de prudence : recruteur facultatif

**Pris en compte correctement dans le plan.** Les décisions 9, 13 et 15 distinguent le compte ayant enregistré l'évaluation du contact à rappeler. Le code existant confirme cette distinction : `EvaluationService.php:162` remet `recruiter_id` à null sans entretien complémentaire ; `:237` enregistre le compte authentifié dans `updated_by`. « Retenu » n'impose aucun recruteur, et le passage à « Concluant / CDD » appartient au suivi CME.

| Domaine | Vérification du plan v1.1 |
| --- | --- |
| Statut et type final | § 2.3 exclut explicitement toute dépendance au recruteur. CDD peut être choisi sans recruteur ni contact d'entreprise. |
| Liste, filtres, compteurs, bandeau | Décision 15 : aucune dépendance à sa présence. § 2.2 impose les jointures externes pour évaluation, suivi et recruteur et une ligne par passage. Le statut effectif ne dépend que du passage et du suivi. |
| Volet | « Dernière modification par » utilise le compte `updated_by`. « Recruteur à contacter » est distinct ; sans recruteur, le contact d'entreprise est un repli seulement s'il existe et si l'entretien est demandé. Aucun nom de personne n'est déduit du compte partagé. |
| Export | § 2.6 laisse les colonnes recruteur vides sans erreur et conserve la ligne du passage. Le contact d'entreprise doit garder son libellé de contact de repli, sans remplir artificiellement les champs d'un recruteur. |
| Tests | § 2.7 prévoit « Retenu » puis « Concluant / CDD » sans recruteur, avec et sans contact. Il reste à appliquer ce même témoin aux lectures et aux deux formats d'export, comme détaillé plus bas. |

## Suivi de la revue initiale

| Référence | État | Motif |
| --- | --- | --- |
| Constat 1 — Concurrence sur le type final | **Corrigé pour les modifications du suivi enregistré ; couverture globale partielle.** | Décision 12 et § 2.3 : révision exigée, comparaison sous verrou et incrément à chaque changement de statut ou de type. Cela protège le type seul et l'aller-retour du statut. Le statut implicite avant création de la ligne conserve une exception, décrite au nouveau constat 1. |
| Constat 2 — Atomicité des commentaires | **Corrigé dans le plan.** | Mutation et audit dans la même transaction, relecture sous verrou, rattachement au passage et autorisation revérifiés. Correction après suppression → 404 sans audit ; suppression après correction → suppression de la version courante. Panne d'audit → annulation. Le texte ne passe jamais au journal. |
| Constat 3 — Attribution de la saisie | **Corrigé.** | Décision 9 et § 2.2 : compte `updated_by` et date, séparés du recruteur à contacter, éventuellement absent. |
| Constat 4 — Type désactivé, sauvegarde inchangée | **Corrigé.** | Décision 5 et § 2.3 : après contrôle de révision, non-changement accepté avant validation d'un nouveau type. Un type nouvellement affecté doit être actif. |
| Constat 5 — Relectures du volet et de la liste | **Corrigé dans le plan.** | § 3 : détail, liste, compteurs et bandeau relus après succès ; relecture après 409 sans répétition automatique de l'écriture ; volet conservé avec mention si la ligne sort du filtre ; export indisponible pendant la relecture et après son échec. |
| Question 1 — Décision 12 et choix 13/14 | **Réponse donnée.** | Décisions désormais validées : révision du suivi, suppression de la version courante du commentaire, contact facultatif et priorité à l'annulation pour le choix du jour J. Réserve technique du nouveau constat 1. |
| Question 2 — Base du bandeau | **Tranchée.** | Décision 16 : tous les passages des événements affichés, sans les autres filtres, même expression SQL du statut effectif. Le bandeau peut donc rester visible sous « Concluant », contrairement aux compteurs filtrés ; c'est volontaire. |
| Question 3 — Contrat T-41 | **Tranchée fonctionnellement.** | Décision 17 : date théorique distincte de la mémorisation, compte observé au rattrapage, tous les jalons mémorisés, seul le plus récent non notifié éligible à la notification et jamais une ligne à zéro. Les anciens jalons sont marqués traités sans notification. |

## Nouveaux constats

1. **Majeur — Une annulation change le statut implicite sans changer la révision zéro.** Décisions 4 et 12, § 2.1 à 2.3, `docs/tasks/PLAN-T-44.md:22`, `:33`, `:43` et `:48`. **Scénario :** le jour J, une CME lit un passage non annulé sans ligne `passage_follow_ups` : statut effectif « En cours », révision 0. L'entreprise annule ensuite ce passage par le chemin existant `backend/app/Services/Passages/PassageService.php:178` ; le statut effectif devient « Abandonné », mais aucune ligne de suivi n'existe encore, donc la révision reste 0. La CME enregistre « Concluant / CDD » depuis son ancien écran avec `expected_revision=0`. Le verrou sérialise les opérations, mais la comparaison de révision accepte cette écriture après l'annulation. **Impact :** une modification du statut effectif depuis l'affichage échappe au conflit annoncé. Une reprise volontaire après relecture doit rester possible, conformément à la décision 4. **Correction minimale :** quand la révision est zéro, comparer aussi sous le verrou du passage le statut effectif affiché, ou fournir un jeton de concurrence qui distingue l'état initial annulé de l'état initial non annulé. Conserver la révision pour toutes les modifications enregistrées du suivi. Ajouter le scénario lecture → annulation validée → écriture périmée : 409, aucune ligne de suivi/historique/audit de suivi ; après relecture, la reprise explicite réussit. **Lacune démontrable du contrat, pas bug T-44 exécuté. Conditionnelle à une annulation le jour J pendant la consultation ; fréquence non mesurée, intégrité à corriger avant développement, non reportable comme simple amélioration.**

2. **Mineur — Le contrat des tests conserve l'ancien champ de concurrence.** § 2.7, `docs/tasks/PLAN-T-44.md:81`, annonce encore « 409 sur `expected_status` périmé », alors que l'API exige désormais `expected_revision`. **Scénario :** un test recopié depuis cette ligne envoie seulement l'ancien champ ; il teste l'absence de révision et reçoit normalement 422, sans exercer la protection contre l'écrasement. La rubrique de concurrence ajoutée plus bas est correcte mais laisse deux contrats dans le même plan. **Correction :** remplacer cette référence par `expected_revision`, distinguer révision absente/mal formée → 422 et révision valide périmée → 409, puis ajouter le cas de statut implicite du constat 1. Décrire l'aller-retour en trois étapes : A lit r, B réalise deux changements r+1 puis r+2, A est refusé malgré le retour au même statut. **Incohérence documentaire certaine ; sans impact direct sur T-41, correction mineure à faire avec celle du contrat.**

## Cohérence et points vérifiés sans autre remarque

- Les décisions 13 à 15 sont compatibles avec la décision 9 : le recruteur reste un contact facultatif, le compte est l'auteur connu de la dernière sauvegarde, le suivi ne modifie jamais l'évaluation. Les coordonnées ne deviennent pas une condition d'un résultat concluant.
- La reprise d'un passage annulé conserve le choix du jour J « Abandonné (annulé) » tout en donnant priorité au suivi enregistré. Ce passage peut compter dans le bandeau En cours ; il reste exclu du compteur de passages non annulés, conformément aux décisions 8 et 16.
- Les mutations des commentaires ont désormais un ordre et une issue définis. La correction puis suppression de la version courante est un choix validé ; il n'y a pas lieu d'exiger une version attendue supplémentaire pour la suppression.
- Le non-changement avec type devenu inactif est autorisé ; un passage redevenu En cours doit choisir un type actif s'il redevient Concluant. La conservation historique et la validation d'une nouvelle affectation sont cohérentes.
- Les règles de rôle couvrent désormais explicitement toutes les routes, y compris l'export ; les routes fixes et les identifiants numériques évitent les collisions de routage. Direction en lecture et export, jamais en écriture. Déploiement du seeder de permissions prévu.
- Les filtres implicites sont résolus dans l'instantané d'export ; les commentaires exportés sont limités à la sélection de passages ; le numéro du passage relie les onglets et préserve les rencontres répétées. Le type frontend du journal est prévu.
- Les décisions 16 et 17 clarifient les rappels sans réintroduire d'e-mail. Pour l'intégration T-41, documenter le marquage persistant « traité sans notification » des anciens jalons et des lignes à zéro : ils ne doivent pas redevenir éligibles au passage suivant du traitement. Le bandeau reste calculé sur l'état courant, indépendamment du compte mémorisé pour le jalon.

## Sensibilité des tests et vérifications effectuées

Le plan prévoit désormais deux connexions réelles, un état final vérifié et des témoins négatifs. Ces tests devront orchestrer un chevauchement effectif : deux requêtes simplement exécutées l'une après l'autre peuvent détecter une révision périmée tout en laissant passer le retrait du verrou. Vérifier qu'une mutation retirant le verrou ou la comparaison de révision provoque un échec ; inclure deux créations concurrentes depuis l'absence de suivi.

Pour les commentaires, contrôler les deux ordres correction/suppression, l'absence d'audit de correction après 404 et le rollback sur panne d'audit pour **ajout, correction et suppression**. Rechercher le texte témoin dans l'ensemble de la trace d'audit, pas seulement dans une clé présumée. La suppression de la transaction doit rendre ces tests rouges.

Pour le recruteur facultatif, conserver un passage « Retenu » sans recruteur dans la sélection, le passer à Concluant/CDD puis vérifier explicitement liste, compteurs, filtre CDD, détail, CSV et Excel. Prévoir aussi un suivi En cours sans recruteur pour le bandeau. Tester demande d'entretien fausse et vraie sans recruteur, ainsi que contact d'entreprise absent et présent. Une jointure interne accidentelle sur les recruteurs doit faire échouer ces assertions ; une comparaison écran/export seule pourrait manquer une disparition commune aux deux.

Les tests frontend doivent contrôler les relectures réellement effectuées après mutation et 409, puis le nouvel identifiant/révision utilisé au prochain essai. L'affichage d'un message seul ne protège pas ces comportements.

**Contrôles locaux exécutés :** lecture du plan v1.1, des instructions et du contrat courant ; confrontation aux services existants d'évaluation et d'annulation ; vérification de la branche et de `develop` ; `git diff --check develop` réussi, avec un avertissement LF/CRLF sur `CURRENT_TASK.md`. **Aucun test applicatif lancé :** cette contre-revue porte sur un plan avant code. Les protections décrites restent à démontrer par les tests locaux de l'implémentation. Aucune base interrogée ni donnée réelle consultée.

## Verdict

**Plan à revoir.** Le recruteur facultatif est correctement pris en compte et les corrections précédentes sont intégrées. Compléter le contrôle de concurrence pour le statut implicite à révision zéro, puis aligner la rubrique des tests sur ce contrat. Aucune remise en cause des choix métier validés n'est nécessaire.
