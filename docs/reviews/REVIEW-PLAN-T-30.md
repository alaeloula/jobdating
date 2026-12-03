# Revue du plan T-30 — Démarrer et terminer un entretien

Date : 03/12/2026. Plan v1.0. Branche : `feature/T-30-entretien`. Base : `develop`, `d48dff77a141dff827f24665e35e2cc86314f599`. Documents non commités ; aucune implémentation T-30 dans le diff examiné.

## Références et périmètre

Lecture du prompt, de `AGENTS.md`, de `CLAUDE.md`, du plan et de `CURRENT_TASK.md`. Références métier : CDC ENT-03/ENT-04, règles RG-PAS, RG-STAT-04, matrice des droits, modèle des passages, PC-03/06/07/42 ; décisions du 23/11 et du 30/11. Les quatre maquettes demandées ont été ouvertes.

Code confronté au plan : contrat `EventUsage`, `NoEventUsage`, services des événements et participants, `CompanyLearnerScope`, `Learner::participatingIn`, ressources liste/fiche, permissions et rôles, actions/catégories d'audit, routes, tests des événements et dispositif de concurrence. Côté frontend : `InterviewAction`, pages liste/fiche, API entreprises et contrats de requêtes des apprenants.

Les constats ci-dessous portent sur des contradictions ou garanties manquantes du **plan**, pas sur des bugs d'une implémentation T-30 déjà exécutée. Aucun fichier existant modifié ; seul ce rapport est créé.

## Avis sur les décisions 1 à 7

| Décision | Avis |
| --- | --- |
| 1 — Périmètre | Favorable au découpage démarrage/fin/annulation/comptage, puis grille en T-31 et édition en T-32. Définir cependant dès T-30 les états d'un écran rouvert et le retour à la recherche : constat 5. |
| 2 — Jour J seulement | Proposition cohérente pour l'annulation et la fermeture après minuit. L'interdiction de démarrer avant le jour J est une précision à faire confirmer, pas une règle déjà explicitement tranchée par le CDC. Réutiliser `Event::TIMEZONE` / `Event::today()` ; tester les deux frontières de minuit. Maintenir la consultation après le jour J tant que l'événement est courant, conformément aux décisions du 30/11. |
| 3 — Fenêtre de 10 s | Acceptable comme protection complémentaire contre les doubles soumissions. Insuffisante comme seul moyen de reconnaître une nouvelle tentative après perte de réponse, et elle peut absorber une nouvelle intention explicite : constats 1 et 3. Le choix de 10 s reste à confirmer par le responsable technique. |
| 4 — Déjà rencontré | Favorable au badge, à l'heure et à la confirmation pour une nouvelle occurrence. Distinguer un passage `a_evaluer` d'un passage `evalue` ; ne pas présenter « déjà évalué » dans le premier cas. Le report de l'évaluation détaillée et de Modifier est acceptable pour ce lot, à condition de ne pas afficher une action inexistante ni de pousser à créer un passage pour reprendre le précédent. |
| 5 — Heures | Favorable : heures serveur, immuables, fin conservée lors d'une seconde terminaison. Capturer l'heure au moment effectif de l'opération après attente des verrous ; tester un franchissement de minuit pendant l'attente. |
| 6 — Annulation | Favorable, y compris sur un passage Évalué : ENT-04 et RG-PAS-10 le permettent pendant toute la journée. Annulation logique et idempotence correctes. Préciser la cohérence des clés étrangères avec les opérations structurelles : constat 2. |
| 7 — Écran sans grille | Favorable comme étape de livraison : ENT-04 autorise Terminer avec une évaluation vide, donc `evalue` ne signifie pas « champs renseignés ». Le bloc provisoire ne doit pas annoncer une sauvegarde automatique de grille déjà disponible. La grille et son historique restent à livrer en T-31/T-32. |

Ces avis ne remplacent pas la confirmation des propositions par le responsable technique.

## Constats

### 1. Majeur — La sérialisation ne précise pas la lecture anti-doublon après attente

**Section :** §2.2, `docs/tasks/PLAN-T-30.md:29` ; tests §4.

**Garantie manquante :** le plan prévoit la relecture des participants, puis le verrou exclusif de `event_companies`, sans préciser le mode de lecture des passages après ce verrou. Le verrou partagé de l'événement permet à deux démarrages de progresser ensemble ; il ne les sérialise pas entre eux.

**Scénario :** deux transactions A/B prennent le verrou partagé de l'événement. B effectue une lecture simple des participants avant d'attendre le verrou entreprise détenu par A. A crée un passage et valide. Si B cherche ensuite le doublon par un simple SELECT sous REPEATABLE READ, sa lecture peut rester sur l'image antérieure et manquer le passage de A, malgré l'attente du verrou. C'est un risque d'implémentation permis par le plan, pas un doublon observé sur T-30. Le comportement des lectures sur snapshot et des lectures verrouillantes est décrit dans la [documentation MySQL 8.0](https://dev.mysql.com/doc/refman/8.0/en/innodb-consistent-read.html).

**Impact :** deux passages et deux événements d'audit pour une double soumission, puis statistiques fausses.

**Correction minimale du plan :** imposer une lecture courante verrouillante du candidat anti-doublon après acquisition du verrou entreprise, ou un ordonnancement garantissant que la première lecture cohérente n'est faite qu'après la sérialisation. Fixer l'ordre événement → participation entreprise → éventuels passages, sans chemin inverse ; ne pas réutiliser des modèles préchargés avant la transaction. Les mutations T-14 conservent leur verrou exclusif sur l'événement.

**Tests :** deux connexions MySQL, attente réellement observée, avec image de lecture de B établie avant la validation de A ; un seul passage et une seule trace. Tester aussi les deux ordres de course contre retrait apprenant/entreprise, changement de date, retrait du courant et suppression ; l'archivage d'un courant passe d'abord par le retrait de son statut. Tester la reprise après interblocage et l'absence de trace après rollback.

**Fréquence / report :** cas concurrent possible en usage normal, fréquence non mesurée. Non reportable : conditionne le comptage et les tâches suivantes.

### 2. Majeur — Les passages annulés ne comptent plus, mais bloquent encore la suppression physique

**Sections :** §2.1 (`PLAN-T-30.md:23`), §2.3 et §4.

**Contradiction confirmée du plan :** les clés étrangères sont `restrictOnDelete`, alors que `PassageEventUsage` renvoie zéro pour un événement n'ayant que des passages annulés. `EventService::delete` (`backend/app/Services/Events/EventService.php:192`) décide actuellement d'autoriser la suppression en fonction de `forEvent`, puis appelle `delete()`.

**Scénario :** créer un passage, l'annuler, retirer le statut courant de l'événement, puis supprimer cet événement non archivé. Le comptage annoncé autorise l'opération ; la ligne annulée conservée par le modèle logique fait échouer la clé étrangère. Le plan ne prévoit ni règle métier explicite ni traitement de ce cas.

**Impact :** refus SQL inattendu au lieu d'un résultat métier maîtrisé ; les règles T-14 et la conservation de l'historique deviennent ambiguës.

**Correction minimale :** séparer le comptage métier des passages non annulés et la vérification des références physiques. Proposition conservatrice : garder les FK restrictives et refuser explicitement la suppression par un 409 documenté dès qu'une ligne historique existe, annulée comprise ; confirmer cette règle avant le code. Si la suppression d'un événement entièrement annulé doit être autorisée, définir expressément le traitement de ces lignes et la conservation de l'audit. Ne pas ajouter silencieusement un effacement en cascade.

**Tests :** événement sans aucun passage, avec passage actif, avec seulement des annulés ; date modifiable ou non après annulation totale selon la règle retenue ; retraits entreprise/apprenant après annulation totale. Les tests T-14 utilisant un faux `EventUsage` doivent être complétés par de vraies lignes de passage.

**Fréquence / report :** cas administratif occasionnel mais reproductible, sans concurrence. Non reportable : impact direct sur T-14 et le schéma historique utilisé ensuite.

### 3. Majeur — Une réponse perdue ne peut pas être récupérée sûrement avec la seule fenêtre de 10 s

**Sections :** décision 3, §2.4 (`PLAN-T-30.md:40`), §3 (`:54`) et §4.

**Lacune confirmée du contrat :** la requête de démarrage ne porte que `learner_id`. Le message de perte réseau suppose que tout est déjà enregistré, mais une erreur réseau ne permet pas de savoir si le serveur a reçu, validé ou rejeté la création.

**Scénario :** la création est validée, sa réponse n'arrive pas ; le recruteur retente après 10 s. Le contrat crée alors un second passage, alors qu'il voulait récupérer le premier. Inversement, une confirmation explicite de « Nouvel entretien » moins de 10 s après le précédent retourne ce dernier au lieu de créer une occurrence distincte. Le verrou local ne couvre ni ces délais ni une autre fenêtre du navigateur.

**Impact :** doublon statistique ou nouvelle occurrence silencieusement absorbée ; affirmation de sauvegarde potentiellement fausse si la requête n'est jamais arrivée.

**Correction minimale du plan :** distinguer une intention de démarrage et ses nouvelles tentatives. Prévoir un identifiant de requête réutilisé pour la même tentative, associé côté serveur à l'acteur, l'événement et l'apprenant, enregistré atomiquement avec le passage ; une nouvelle confirmation reçoit une nouvelle intention. Une unicité technique sur cette intention ne doit pas devenir une unicité métier sur le couple entreprise/apprenant. Préciser son articulation avec l'heuristique de 10 s, la récupération après changement d'événement et le cas d'un passage annulé entre-temps. L'écran ne confirme un enregistrement qu'après réponse ou récupération certaine ; aucune file de création hors connexion n'est demandée.

**Tests :** réponse perdue après commit puis nouvelle tentative au-delà de 10 s, requête jamais reçue, réponse tardive après navigation/démontage, nouvelle occurrence explicitement confirmée, absence de seconde trace d'audit lors d'une reprise. Pour Terminer/Annuler, s'appuyer sur leur idempotence et relire l'état après résultat incertain.

**Fréquence / report :** incident réseau plausible le jour J, fréquence inconnue. Non reportable : touche les occurrences et les statistiques dès T-30.

### 4. Majeur — Le GET d'un passage ne précise pas la restriction à l'événement courant

**Sections :** §2.2, §2.4 (`PLAN-T-30.md:41`) et §4.

Le GET est décrit comme « passage de l'entreprise, non annulé », sans mention de l'événement courant. Les descriptions de `finish`/`cancel` ne détaillent pas non plus toutes les restrictions annoncées globalement par la décision 2. Or la décision du 23/11 retire l'accès de l'entreprise à ses passages des années précédentes.

**Scénario :** garder l'URL d'un passage, changer l'événement courant, puis ouvrir directement cette URL. Une vérification limitée au propriétaire et à l'absence d'annulation respecterait la phrase du GET tout en exposant l'ancien événement.

**Impact :** accès au-delà du périmètre décidé ; règles différentes selon l'entrée utilisée. C'est une autorisation à spécifier, pas une fuite constatée sur une route déjà livrée.

**Correction minimale :** écrire une matrice par route : rôle entreprise et permission requise, entreprise dérivée de l'acteur, participation au contexte courant, passage appartenant à ce contexte ; contrôle de périmètre avant projection et erreurs métier. Passage inexistant, étranger ou d'un événement hors périmètre : même 404 générique. La lecture d'un passage autorisé reste possible après le jour J ; les écritures exigent en plus courant, non archivé et jour J. Distinguer ce contrôle du scope apprenant, qui ne doit pas fermer par erreur toutes les lectures après la date.

**Tests :** toutes les routes avec un passage étranger, un ancien courant et sans courant ; rôle interdit malgré une permission attribuée ; permission retirée au rôle entreprise ; `passages.cancel` vérifiée séparément. Définir la permission de Terminer et celle du GET. Champs injectés (`company_id`, `event_id`, auteur, heures, statut) ignorés ou refusés sans modifier ces valeurs.

**Fréquence / report :** navigation conservée et changement de courant attendus ; non reportable, car autorisations et périmètre sont structurants.

### 5. Mineur — Retour arrière, états terminaux et caches à préciser

**Sections :** décisions 4/7, §2.4, §3 et tests frontend §4.

**Scénarios non définis :** quitter un entretien `a_evaluer`, revenir par l'historique ; revenir sur une URL après Terminer ; passage annulé dans une autre fenêtre ; annuler le dernier passage puis rouvrir une fiche gardée en cache. Le plan énumère des erreurs et un encadré « déjà rencontré », mais ne fixe pas les actions autorisées pour chaque état ni les invalidations nécessaires. Le retour systématique vers une liste sans préciser sa recherche/page risque également de perdre le contexte conservé par T-24.

**Impact possible :** écran « en cours » pour un passage terminé, nouvelle création utilisée à la place d'une reprise, badge ou dernière rencontre périmés après annulation, perte de la recherche. Ces régressions ne sont pas démontrées à ce stade.

**Correction minimale :** définir une table état/action pour `a_evaluer`, `evalue`, `annule` et hors jour J ; le retour ou rechargement d'un écran existant ne doit jamais émettre un nouveau POST de démarrage. Définir le parcours provisoire pour un passage quitté avant T-32, sans promettre un bouton Compléter déjà livré. Réutiliser l'adresse de retour de la liste (recherche, filtres, page), avec repli sûr en arrivée directe ; invalider les listes `event-learners`, fiches `event-learner` et détail du passage après mutation. Après annulation du dernier passage, `meetings = 0` et `last_meeting = null` ; après annulation d'un passage parmi plusieurs, recalculer le dernier non annulé. Refuser les réponses tardives qui concernent une ancienne fiche ou navigation.

**Tests :** parcours mobile et fenêtre ordinateur, retour navigateur/rechargement sans création, état Évalué rouvert, annulation ailleurs puis relecture/écriture, annulation du dernier ou d'un passage intermédiaire, conservation des filtres et absence de navigation tardive. Ajouter un test de conflit Terminer/Annuler : annulation finale, aucune résurrection.

**Fréquence / report :** usage courant pour la navigation, occasionnel pour les courses ; à préciser dans T-30, car T-31/T-32 réutiliseront ces écrans.

## Points vérifiés sans remarque

- Création au démarrage, auteur conservé, statut initial À évaluer, Terminer possible sans grille et heures serveur respectent RG-PAS-03/06/09 et RG-STAT-04. Une rencontre sans évaluation compte ; une rencontre annulée ne compte pas.
- Aucune unicité métier sur entreprise/apprenant/événement ; les occurrences indépendantes restent possibles. Les index proposés couvrent les filtres événement/entreprise/apprenant et la recherche récente ; vérifier ensuite les requêtes réellement produites.
- Le verrou partagé d'événement et la relecture des participations vont dans le sens du contrat `EventUsage`. Les retraits prennent un verrou exclusif via `lockWritable`, les changements de date et suppressions également ; la course doit donc être testée en plaçant réellement les opérations de part et d'autre de ce verrou.
- `Learner::participatingIn` centralise compte actif/non supprimé et inscription non retirée. Ne pas remplacer cette vérification par une simple existence de clé étrangère ou par l'état de la fiche reçue avant le clic.
- Les permissions `passages.create` et `passages.cancel` existent et sont attribuées à l'entreprise ; le rôle doit rester contrôlé séparément, l'administrateur possédant aussi ces permissions. Les ressources liste/fiche sont des listes blanches : conserver cette approche pour `meetings`/`last_meeting`, sans sérialiser de relation complète ni d'évaluation étrangère.
- Le comptage des occurrences, sans regroupement du couple, est conforme au contrat. Implémenter les quatre méthodes, dont `forCompanies` en lot. Prévoir un budget de requêtes constant pour les compteurs liste/fiche afin d'éviter une requête par apprenant.
- Journalisation des trois mutations et absence d'évaluation dans ces actions : bonne orientation. Réutiliser `AuditLogger`, dans la même transaction, avec une seule trace par changement réel et aucune trace pour un refus, une reprise anti-doublon ou une opération idempotente. La catégorie `AuditCategory::Passages` existe déjà (`backend/app/Enums/AuditCategory.php:13`) : elle n'est pas à créer. Prévoir `HasAuditLabel` pour le passage et les métadonnées permettant de relire l'audit même après les opérations de gestion autorisées.
- Le CV de l'écran doit réutiliser les contrôles et la visionneuse T-24 ; l'autorisation d'un passage ne remplace pas l'autorisation du lien de CV. Absence de CV ou erreur de chargement ne doit pas empêcher un entretien autorisé.

Les règles nommées RG-PAS-01/02/03/05/06/07/08/09/10/11/12 sont couvertes par ces points et réserves ; aucune règle RG-PAS-04 n'est définie dans le passage du CDC examiné. L'autosauvegarde d'évaluation RG-PAS-11/PC-42 reste explicitement à livrer avec T-31.

## Questions au responsable technique

1. Confirmer les sept propositions, en particulier l'ouverture seulement le jour J, l'écran transitoire sans grille et le détail/Modifier reportés à T-31/T-32.
2. Confirmer la distinction entre une nouvelle intention de rencontre et sa reprise réseau ; les 10 s doivent-elles seulement filtrer les soumissions accidentelles sans identifiant fiable, sans absorber un Nouvel entretien explicitement confirmé ?
3. Pour un événement n'ayant que des passages annulés : faut-il conserver l'interdiction de suppression au titre de l'historique, ou permettre une suppression avec une politique de conservation expressément définie ? Confirmer aussi la possibilité de changer sa date après annulation totale.
4. Valider la matrice de permissions GET/Terminer/Annuler et les actions proposées lorsqu'on rouvre un passage À évaluer ou Évalué avant la livraison de T-32.

## Vérifications exécutées et limites

Revue documentaire et lecture statique du code existant ; branche et base vérifiées. Aucun test applicatif backend/frontend exécuté pour cette revue de plan, aucune mesure navigateur de T-30, aucun scénario de concurrence lancé. Les tests décrits ci-dessus sont **à écrire et à exécuter**, pas des résultats acquis. Cette revue ne vaut pas approbation d'une implémentation sans ses futurs résultats locaux.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert, aucune interrogation de la base locale `jobdating`. Aucun ajustement de date ou autre donnée de recette. Les exclusions sont respectées ; aucun commit ni push.

## Verdict

**Plan à revoir.** Le découpage métier est cohérent, mais les garanties de concurrence, la reprise d'un démarrage incertain, la suppression avec historique annulé et le périmètre des routes doivent être fixés avant l'implémentation. Les décisions proposées restent à confirmer par le responsable technique.
