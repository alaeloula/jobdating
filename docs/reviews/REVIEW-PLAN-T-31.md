# Revue du plan T-31 — Grille d'évaluation avec sauvegarde automatique

Date : 04/12/2026. Plan **v1.0**. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Documents non commités ; aucune implémentation T-31 examinée.

## Références et périmètre

Lecture du prompt, de `AGENTS.md`, de `CLAUDE.md`, du plan et de `CURRENT_TASK.md`. Confrontation au CDC ENT-05/06, RG-PAS-11, PC-23/40/42, modèle 8.2 ; aux décisions du 16/11 et du 03/12 ; à la présentation fonctionnelle V2 externe, dont les règles des pages 7 et 10 ; aux deux maquettes demandées.

Code de référence lu : verrouillage et transitions de `PassageService`, projection du passage, `TagUsage`, `ReferentialService`, schémas des référentiels et recruteurs, modèle `CompanyRecruiter`, permissions/rôles et routes, écran d'entretien, API passages et journalisation. Les décisions 1 à 6 sont considérées comme acquises. Les constats concernent le contrat du plan ou des garanties manquantes, pas des bugs observés dans un code T-31 déjà exécuté.

## Avis sur les décisions 7 à 9

| Décision | Avis |
| --- | --- |
| 7 — Opportunités vidées aussi au retrait de la suite | **Favorable, à confirmer.** Cohérent avec une rubrique visible seulement pour Retenu / À l'étude ; extension explicite de RG-EVA-07. Définir la normalisation avant validation de l'état effectif, notamment pour un PATCH ne portant que `outcome`. La disparition des opportunités doit être immédiate dans l'écran et atomique côté serveur. |
| 8 — Interrupteur désactivé : recruteur effacé | **Favorable, à confirmer.** Cohérent avec une demande facultative et indépendante de la suite. Un entretien complémentaire sans recruteur relève de **RG-EVA-13**, pas de RG-SUI-03 : cette dernière concerne le type final d'un suivi Concluant. La désactivation ne doit pas rendre erronée la notion de dernier recruteur utilisé : constat 7. |
| 9 — Suites/niveaux fixes | **Favorable.** Conforme à PC-23 ; opportunités et étiquettes restent des référentiels. Couvrir les valeurs exactes et les libellés complets par un contrat/test pour éviter une divergence serveur/écran. |

## Constats

### 1. Majeur — Les valeurs absolues ne suffisent pas à garantir la reprise d'une sauvegarde

**Sections :** §2.2 (`docs/tasks/PLAN-T-31.md:32`), décision 2, §3.2 et tests §4.

Le plan déduit l'idempotence du seul remplacement d'une valeur absolue. Cela évite un incrément ou un basculement répété, mais ne reconnaît pas une requête déjà appliquée lorsqu'une autre session a écrit entre-temps.

**Scénario :** A sauvegarde le niveau 2 ; le serveur valide, la réponse est perdue. B sauvegarde ensuite le niveau 4. A réessaie son ancienne requête : elle rétablit 2 et crée une nouvelle trace, contrairement à l'affirmation « rejouer la même requête ne change rien ». Les listes complètes d'étiquettes/opportunités peuvent subir la même réapplication. Une seule requête en vol par écran ne sérialise pas deux sessions.

**Impact :** une retransmission technique peut écraser une modification intermédiaire et gonfler l'historique. Le choix validé de la dernière valeur reçue pour un champ reste applicable aux **modifications distinctes** ; le plan doit distinguer celles-ci d'une reprise de la même opération.

**Correction minimale du contrat :** définir une identité stable de sauvegarde, son contenu immuable et son traitement atomique avec l'évaluation et l'audit. Une reprise déjà appliquée ne doit pas être réappliquée après une autre modification ; un changement ultérieur du même écran porte une nouvelle identité et reste dans la file. Définir aussi la réponse/relecture permettant de retrouver l'état courant après cette reprise, sans qu'un ancien accusé de réception écrase la saisie locale plus récente. Ne pas fusionner une requête en vol/incertaine avec les changements encore en attente.

**Tests :** réponse perdue après commit, écriture intermédiaire d'une seconde session puis reprise ; un seul audit pour l'opération initiale et conservation de la modification distincte la plus récente. Même scénario avec une liste, et saisie locale plus récente pendant la reprise. Vérifier aussi deux écritures sur des champs différents : aucune perte du champ absent du PATCH.

**Fréquence / report :** plausible avec réseau instable et compte partagé, fréquence inconnue. Non reportable : protocole réutilisé par T-32 et données utilisées ensuite par le suivi/statistiques.

### 2. Majeur — Une erreur 422 rend toute la grille inutilisable

**Sections :** §3.2, §2.2 validation/application, décisions 4/7/8.

Le plan classe toutes les 422 comme définitives, arrête la file et passe la grille en lecture, puis prévoit de rétablir le champ refusé. Une valeur devenue inactive ou une incohérence de rubrique n'est pourtant pas une fermeture des droits d'écriture du passage.

**Scénario :** une étiquette est désactivée entre le chargement des options et le clic. Le serveur refuse son ajout en 422 ; le recruteur perd ensuite la possibilité de compléter le commentaire ou de choisir une autre étiquette. Autre cas : une session change la suite pendant que l'autre envoie une opportunité désormais incompatible. Le plan ne décrit aucune reprise de saisie après correction, ni le devenir des autres champs en attente.

**Impact :** blocage d'une évaluation pourtant autorisée, perte possible des autres choix en file et contradiction avec les choix toujours modifiables validés dans la décision 4.

**Correction minimale :** séparer les refus de périmètre/fermeture (404 et 409 métier) des validations récupérables. Sur 422, identifier la rubrique, relire/normaliser ses dépendances, préserver les autres modifications et permettre une correction ou un abandon explicite. Ne restaurer une valeur locale que si elle n'a pas été modifiée depuis la requête refusée. Préciser la poursuite de la file indépendante et la conservation des saisies en cas d'échec de relecture.

Définir aussi l'état effectif **avant validation** des dépendances : `outcome = non_retenu` ou `null` seul doit vider les opportunités existantes sans les faire échouer comme anciennes valeurs incompatibles ; `followup_requested = false` seul doit effacer le recruteur. Distinguer ces cascades normales d'un PATCH qui demande explicitement une nouvelle association incompatible.

**Tests :** étiquette désactivée entre options et PATCH, opportunité incompatible après écriture d'une autre session, correction après 422, champ indépendant en attente et saisie plus récente pendant le refus ; cascades avec champs dépendants omis. Une 422 ne doit pas activer le mode lecture seule si les capacités serveur restent ouvertes.

**Fréquence / report :** occasionnel mais attendu avec référentiels administrables et sessions simultanées. Non reportable : conditionne le fonctionnement de la sauvegarde.

### 3. Majeur — La fin de file ne définit pas encore une barrière sûre avant Terminer

**Section :** §3.2, intégration à `CompanyInterviewPage` et `PassageService::finish`.

Attendre « la fin de la file » ne précise pas si le commentaire encore soumis au délai d'une seconde en fait déjà partie, ni ce qui arrive aux saisies faites pendant cette attente. Le backend T-30 termine le passage sous verrou ; une sauvegarde arrivant ensuite est légitimement refusée par `evaluation_locked`.

**Scénario :** saisir la dernière phrase puis toucher immédiatement Terminer. Si le délai de commentaire n'a pas alimenté la file, celle-ci est vide ; le passage devient Évalué avant le PATCH du commentaire. Variante : modifier un champ pendant la vidange de la file avant Terminer.

**Impact :** entretien terminé avec la dernière saisie non enregistrée, alors que l'écran devait garantir l'attente des modifications. Ce risque doit être levé dans le plan, pas seulement laissé au test d'une file contenant déjà une requête.

**Correction minimale :** définir une opération de finalisation : intégrer immédiatement tout champ local sale, annuler/vider le délai de commentaire, empêcher ou intégrer les nouveaux choix, attendre la confirmation de tous les changements de cette barrière, puis seulement envoyer Terminer. Une erreur ou une issue incertaine empêche cette dernière étape. Conserver les vérifications serveur sous verrou et traiter la terminaison faite par une autre session sans annoncer des choix non sauvegardés comme enregistrés.

Étendre la protection de départ aux retours navigateur et aux autres liens de l'application, pas uniquement au bouton Apprenants et à la fermeture de l'onglet. Confirmer l'abandon ne doit jamais faire croire que les choix locaux ont été sauvegardés ; aucune file de travail hors connexion n'est demandée.

**Tests :** commentaire puis Terminer avant une seconde, blur et clic sur Terminer simultanés, nouveau choix pendant la vidange, PATCH perdu après commit, Terminer depuis une seconde session, retour navigateur et navigation latérale avec changements non confirmés.

**Fréquence / report :** usage courant, sans panne réseau nécessaire. Non reportable : risque de perte de saisie dès T-31.

### 4. Majeur — La création d'un recruteur n'a pas de contrôle temporel prévu

**Sections :** §2.3 et §2.5 (`PLAN-T-31.md:45`). Référence : présentation V2, page 10, matrice des droits.

`RecruiterService::create` déduit l'entreprise du compte, mais ne prévoit aucun événement courant, participation, contrôle du jour J ou refus après fermeture. La matrice V2 autorise l'entreprise à gérer **ses recruteurs, le jour de l'événement**. Cacher l'ajout dans une grille devenue en lecture ne protège pas le POST direct.

**Scénario :** entreprise authentifiée envoyant `POST /me/recruiters` la veille, le lendemain ou sans participation au courant. Le service tel que décrit peut créer le contact et sa trace en dehors de la période autorisée.

**Impact :** droit d'écriture plus large que la référence V2 validée le 16/11 ; incohérence avec la fermeture de la saisie côté entreprise.

**Correction minimale :** ajouter explicitement rôle, permission, entreprise du compte, contexte courant/participation et jour J côté serveur pour cette création, avec contrôle temporel après les attentes nécessaires. Définir les réponses de périmètre et fermeture ; la consultation des recruteurs propres reste distincte. Aucune remise en cause de l'ajout depuis la grille validé dans la décision 5.

**Tests :** POST direct hors jour J, non-participation, aucun courant, autre rôle avec permission, permission retirée, entreprise injectée ignorée et fermeture pendant une attente ; aucune création ni trace sur refus.

**Fréquence / report :** appel hors période occasionnel ; défaut d'autorisation du contrat, non reportable.

### 5. Mineur — Le refus des recruteurs en doublon n'est pas atomique

**Sections :** §2.1 (« aucune migration » pour `company_recruiters`) et §2.3.

Le schéma existant `backend/database/migrations/2026_11_19_100000_create_companies_tables.php` ne possède pas d'unicité `(company_id, email)`. Le service promet une 422 si l'e-mail existe, sans préciser de sérialisation. Deux recruteurs utilisant le même compte peuvent constater ensemble l'absence d'une adresse puis créer deux lignes.

**Impact :** liste de contacts dupliquée et deux créations journalisées. Une nouvelle tentative après réponse perdue doit aussi retrouver le contact plutôt que laisser l'ajout bloqué sans moyen de le sélectionner.

**Correction minimale :** garantir atomiquement l'unicité annoncée, par contrainte adaptée ou verrou commun d'entreprise, et définir la normalisation/comparaison de l'e-mail. Si une migration d'unicité est choisie, traiter d'abord les éventuels doublons déjà présents sans perdre des références. Après une 422 de doublon, relire les options et permettre de sélectionner le contact existant.

**Tests :** deux créations simultanées de la même adresse dans une entreprise → une ligne et une trace ; même adresse dans deux entreprises → deux lignes autorisées ; réponse perdue puis nouvel essai. **Fréquence / report :** rare, sans dépendance structurelle imposée à T-32 ; report possible si accepté, mais invariant de création simple à fixer maintenant.

### 6. Mineur — L'ordre des verrous des référentiels reste incomplet

**Sections :** §2.2/2.4 ; `backend/app/Contracts/TagUsage.php` ; `ReferentialService::reorder`.

Le plan prend des verrous partagés sur plusieurs valeurs nouvellement ajoutées sans ordre interne défini. `ReferentialService::reorder` prend des verrous exclusifs par `position`, puis `id`, et sa transaction n'annonce pas de reprises. Un verrou partagé bloque bien un changement de type exclusif ; il n'empêche pas à lui seul un interblocage multi-lignes.

**Scénario possible :** l'évaluation verrouille l'étiquette A puis attend B ; un réordonnancement détient B puis attend A. Les trois essais d'EvaluationService ne protègent pas le réordonnancement si MySQL choisit cette autre transaction comme victime. Ce risque n'a pas été reproduit : il manque une garantie de protocole dans le plan.

**Correction minimale :** préciser un ordre stable table/identifiant pour les lots de verrous, compatible entre association et opérations CME, ou expliciter la reprise et le refus maîtrisé sur chaque chemin concerné. Mettre le commentaire de `TagUsage` en accord avec le protocole retenu : il exige actuellement le même verrou **FOR UPDATE**, alors que le plan propose un verrou partagé. Ce mode partagé est compatible avec l'exclusion des mises à jour de type, mais doit être documenté et testé comme tel. Valider type/activité après obtention du verrou, pas sur les seules options chargées avant l'opération.

**Tests :** association contre changement de type, désactivation et réordonnancement, dans les deux ordres, attente InnoDB réelle ; choix multi-étiquettes et reprise sans pivot/audit partiel. Conserver un test à minuit après la dernière attente de référence ou de recruteur. **Fréquence / report :** rare lors d'une administration simultanée ; pas de remaniement métier pour les tâches suivantes, mais protocole à stabiliser dans T-31.

### 7. Mineur — La source du « dernier recruteur utilisé » n'est pas définie

**Sections :** décision 5, §2.1 et `last_recruiter_id` au §2.5.

Le modèle prévu n'a que les horodatages généraux de l'évaluation. Ils ne désignent pas nécessairement la dernière demande d'entretien complémentaire. La désactivation proposée efface en outre le recruteur de la ligne courante.

**Scénario :** E1 demande R1 à 10 h, E2 demande R2 à 11 h, puis le commentaire de E1 est modifié à midi. Un tri par `evaluations.updated_at` proposerait R1 alors que la dernière demande reste E2/R2. Après désactivation de E2, la règle de présélection ne dit pas si R2 reste le dernier utilisé ou si l'on revient à une demande encore active.

**Impact :** présélection incorrecte ou instable, susceptible d'associer le mauvais contact à la demande suivante.

**Correction minimale :** définir la sémantique de « dernière demande » et sa source persistante (horodatage spécifique, préférence d'entreprise ou historique exploitable), avec départage stable. Une modification de commentaire/niveau ne doit pas changer cette préférence ; la création d'un contact seule ne prouve pas qu'il a été utilisé dans une demande.

**Tests :** deux passages et deux recruteurs, modification ultérieure d'un autre champ, désactivation/réactivation de la demande et demandes simultanées. **Fréquence / report :** possible dans le parcours normal ; correction locale du contrat de présélection, sans incidence sur les autres rubriques. À définir avant la rubrique 6 et le suivi T-44.

## Points vérifiés sans remarque

- Une évaluation par passage, créée à la première sauvegarde, tous les champs facultatifs ; aucune création de passage dans la sauvegarde ; heures et identités de rencontre non modifiables : conformes à RG-EVA-01/02/09/10 et au découpage T-30/T-32.
- Trois suites fixes et quatre niveaux décrits ; opportunités et étiquettes administrées ; ajout d'une valeur inactive refusé, valeur déjà choisie conservée et retirable : orientation correcte. Appliquer le remplacement des ensembles **par rubrique**, sans effacer les points à améliorer en ne modifiant que les points forts. Tester aussi les opportunités inactives et le retrait puis la réintroduction d'une valeur inactive.
- L'ordre événement → passage → évaluation reste compatible avec Terminer/Annuler T-30, qui ne reviennent pas ensuite aux référentiels. Le verrou du passage avant la création et l'unicité sur `passage_id` permettent de sérialiser deux premières sauvegardes ; la collision de secours doit annuler la transaction perdante avant relecture.
- Le contrôle final du jour J est annoncé après les verrous : conserver cette exigence après **toutes** les attentes, y compris référentiels/recruteur, et recalculer l'heure après interblocage. Tester aussi sauvegarde/Terminer dans les deux ordres, pas seulement sauvegarde/Annuler.
- Rôle entreprise et permissions d'écriture/lecture annoncés, 404 uniformes sur le passage, identifiants de recruteurs limités à l'entreprise. Le GET enrichi doit garder une liste blanche explicite ; aucune relation complète d'évaluation/recruteur dans les projections apprenant. Tester les permissions de chaque nouvelle route et la lecture après le jour J.
- La rubrique 6 est indépendante de la suite et peut être demandée sans recruteur, conformément à RG-EVA-11 à 15. Le suivi T-44 est explicitement différé : ne pas exposer ni créer ici un état de suivi modifiable par l'entreprise.
- Le journal par sauvegarde réellement modifiante est validé et conforme à RG-EVA-06. Capturer avant/après sous verrou, inclure les effacements en cascade, normaliser l'ordre des ensembles pour qu'un simple ordre différent ne crée pas une fausse modification, et conserver audit/évaluation/pivots dans la même transaction. Commentaire et coordonnées sont des données sensibles : journal réservé aux droits existants, pas de corps d'évaluation dans les logs techniques ou messages d'erreur. Aucun changement d'`updated_by` ne doit à lui seul fabriquer une sauvegarde métier lorsque rien ne change.
- Côté accessibilité, préciser les groupes et noms accessibles, l'état sélectionné et le parcours clavier des niveaux/pastilles/interrupteur. Le retrait par second appui doit être compatible avec ces interactions et annoncé comme « Non renseigné ». Les maquettes ne suffisent pas à vérifier ces comportements ; les futurs tests doivent les exercer à 375 px et au clavier.

## Questions au responsable technique

1. Confirmer les propositions 7 et 8 (avec la référence RG-EVA-13 corrigée) et le choix 9 ; préciser le traitement d'un PATCH explicitement incompatible par opposition à une cascade normale.
2. Confirmer que la dernière valeur reçue vise une modification distincte, tandis qu'une retransmission de la même sauvegarde doit conserver son identité et ne pas réécrire une modification intermédiaire d'une autre session.
3. Définir le dernier recruteur proposé après désactivation d'une demande, demande sans recruteur ou demandes simultanées, afin de choisir une source de données fiable.

## Vérifications exécutées et limites

Revue documentaire et statique ; branche/base vérifiées, présentation V2 lue par extraction de texte locale et maquettes ouvertes. Aucun test applicatif backend/frontend, aucune simulation de concurrence et aucune recette de T-31 exécutés : le code n'existe pas encore dans le diff. Les scénarios de test ci-dessus sont à implémenter, pas des résultats acquis. Cette revue ne vaut pas approbation d'une future implémentation sans résultats locaux.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert, aucune interrogation de la base `jobdating`. Aucun fichier existant modifié ; seul ce rapport est créé. Aucun commit ni push.

## Verdict

**Plan à revoir.** La grille et le découpage métier sont cohérents, mais le protocole de reprise, la récupération des validations, la finalisation sans perte et l'autorisation de création des recruteurs doivent être précisés avant l'implémentation. Les décisions validées 1 à 6 restent acquises.
