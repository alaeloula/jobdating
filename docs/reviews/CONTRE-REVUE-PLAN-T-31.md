# Contre-revue du plan T-31 — Grille d'évaluation avec sauvegarde automatique

Date : 04/12/2026. Plan **v1.1**. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Documents non commités ; aucune implémentation T-31 à approuver.

Contre-revue selon le prompt, `AGENTS.md`, `CLAUDE.md`, la première revue et `CURRENT_TASK.md`. Les décisions **1 à 13 sont acquises**. Confrontation au code existant T-30, T-02, T-11/T-14 et au routeur effectivement installé. Seul ce rapport est créé ; aucun fichier existant modifié.

## Suivi des sept constats

| Constat initial | État | Preuve dans la v1.1 |
| --- | --- | --- |
| 1 — Reprise non garantie par les valeurs absolues | **Partiellement corrigé** | Décision 10, §2.1/2.2/3.2 : identité de sauvegarde, marqueur conservé même sans changement, transaction et contenu en vol figé. Il manque le contrôle d'appartenance de l'identifiant au passage demandé : constat 1 ci-dessous. |
| 2 — Une 422 fige toute la grille | **Corrigé** | Décision 11, §2.2 étapes 4/5 et §3.2 : effets automatiques avant validation, refus ciblé, relecture, préservation des saisies plus récentes, autres rubriques relancées, grille modifiable. |
| 3 — Barrière avant Terminer et départ incomplets | **Partiellement corrigé** | Décision 12, §3.3 : commentaire immédiatement mis en file, grille figée, confirmations attendues, pas de Terminer sur échec. Tous les départs sont annoncés, mais le mécanisme de blocage n'est pas compatible directement avec le routeur actuel : constat 2. |
| 4 — Ajout recruteur sans contrôle du jour J | **Corrigé** | §2.3 : rôle/permission, contexte courant, participation, événement partagé puis participation exclusive, heure après attente, refus hors période. Tests d'appels directs prévus. |
| 5 — Doublon recruteur non atomique | **Corrigé** | §2.3 : ajouts sérialisés par la participation entreprise, e-mail normalisé, doublon 422 avec identifiant existant et sélection dans l'écran. Deux entreprises restent indépendantes ; doublons historiques explicitement conservés. |
| 6 — Ordre des verrous référentiels incomplet | **Corrigé** | §2.2/2.4 : opportunités puis étiquettes, identifiants croissants ; même ordre prévu dans `reorder`, trois essais et commentaire de `TagUsage` adapté au verrou partagé. Tests croisés dans les deux ordres annoncés. |
| 7 — Dernier recruteur sans source fiable | **Corrigé** | Décision 13, §2.1 et §2.2 : préférence persistante `companies.last_recruiter_id`, indépendante du commentaire et de la désactivation d'une demande. La sémantique ne dépend plus de `evaluations.updated_at`. |

## Constats résiduels / nouveaux

### 1. Majeur — Un `save_id` reconnu n'est pas contrôlé contre le passage demandé

**Sections :** §2.1 (`docs/tasks/PLAN-T-31.md:33`), §2.2 étape 2 (`:44`), tests §4.

La table technique possède `passage_id`, mais l'algorithme se contente de trouver `(user_id, save_id)` pour rendre une réponse 200 `replayed: true`. Il n'impose pas de comparer le passage enregistré avec celui du PATCH. La validation du périmètre du passage demandé ne remplace pas cette vérification : deux passages peuvent appartenir à la même entreprise et au même événement courant.

**Scénario :** S sauvegarde le commentaire de P1. Un PATCH vers P2 réutilise S avec un autre commentaire. Les deux passages sont autorisés. L'étape 2 peut retourner l'évaluation actuelle de P2 comme si la demande avait déjà été appliquée, sans enregistrer le commentaire demandé. Variante simultanée : deux premières sauvegardes vers P1/P2 avec S ; après résolution de la collision d'unicité, la transaction perdante peut suivre ce même faux chemin de reprise.

**Impact :** accusé de sauvegarde positif sans application de la demande sur le bon passage. C'est une lacune explicite du contrat ; aucun bug de code T-31 exécuté n'est allégué.

**Correction minimale :** sous verrou, vérifier `evaluation_saves.passage_id === passageId` avant toute réponse de reprise ; sinon 422 explicite sans modification ni marqueur supplémentaire. Définir aussi le cas du même identifiant renvoyé avec un contenu différent sur le même passage : conserver une empreinte canonique ou un contrat d'incohérence vérifiable, au lieu de qualifier silencieusement cette nouvelle demande de reprise. Le serveur ne doit jamais appliquer ce nouveau contenu sous l'ancienne identité. Cela préserve la décision 10.

Ne pas créer d'évaluation avant de découvrir qu'il s'agit d'un renvoi sans écriture ou d'une identité incohérente : l'unicité et le verrou du passage ne nécessitent pas une insertion préalable à tous les contrôles.

**Tests :** même S sur deux passages autorisés, successivement et simultanément ; même S avec contenu modifié ; reprise strictement identique après une modification d'une autre session ; renvoi d'une sauvegarde sans changement. Vérifier état, compte des marqueurs/évaluations et absence de nouvelle trace sur les refus.

**Fréquence / report :** rare si le client génère correctement ses UUID, mais peut résulter d'une réutilisation d'état client ou d'une demande directe ; aucune collision aléatoire n'est nécessaire pour le reproduire. Non reportable : invariant de la garantie de sauvegarde repris par T-32.

### 2. Majeur — Le blocage de navigation n'a pas de solution définie pour le routeur actuel

**Section :** §3.3 (`PLAN-T-31.md:105`) ; code existant `frontend/src/App.tsx:14` et `frontend/src/AppRoutes.tsx:37`.

L'application utilise `BrowserRouter` et des routes déclaratives `<Routes>`. Le plan prévoit le « blocage de navigation du routeur » sans migration ou mécanisme compatible. Le hook `useBlocker` installé exige un routeur de données ; il n'est pas directement utilisable dans cette architecture. `beforeunload` traite les départs de document, pas les transitions internes que le routeur intercepte.

**Preuve locale :** une sonde isolée, avec la version installée de React Router, rend un composant utilisant `useBlocker(true)` sous `MemoryRouter` (même famille déclarative) et obtient : `useBlocker must be used within a data router`. Le même prérequis figure dans le code installé de la bibliothèque. Aucun hook T-31 n'a encore été ajouté à l'application.

**Scénario :** après saisie non confirmée, retour navigateur ou clic sur un autre lien du menu. Ajouter simplement `useBlocker` ferait échouer le rendu ; ne protéger que le bouton Apprenants et `beforeunload` laisserait ces départs internes sans confirmation.

**Impact :** risque de perte de saisie ou obstacle technique découvert pendant l'implémentation, alors que la décision 12 impose la protection de ces départs.

**Correction minimale du plan :** nommer une stratégie réalisable. Si `useBlocker` est retenu, inclure explicitement l'adaptation vers un routeur de données (`RouterProvider` et définition adaptée des routes), le fournisseur de blocage et les fichiers/test harness concernés. Une autre stratégie doit démontrer qu'elle couvre aussi le retour navigateur, les liens et les appels `navigate`, sans manipuler l'historique à l'aveugle. Conserver `beforeunload` séparément pour la fermeture/recharge du document. Il ne s'agit pas de remettre en cause la confirmation de départ validée.

**Tests :** annuler puis confirmer un départ par bouton, menu et retour navigateur ; conserver l'adresse et les saisies après refus ; sauvegarde terminée pendant une confirmation ; départ automatique après Terminer réussi non bloqué ; chargement direct et rechargement des routes authentifiées sans régression.

**Fréquence / report :** usage normal ; non reportable puisque la protection des données locales en dépend et que le choix peut modifier l'architecture du routage.

## Points vérifiés sans remarque et précisions d'implémentation

**Reprises et audit.** La ligne technique est désormais enregistrée même si les valeurs sont inchangées : une reprise ne réapplique donc pas une ancienne valeur après une écriture intermédiaire. `replayed` renvoie l'état actuel ; la règle de conservation des saisies locales plus récentes s'applique aussi à cette réponse. Évaluation, pivots, marqueur et audit sont atomiques ; la collision d'unicité provoque un rollback puis une nouvelle transaction. Le marqueur d'une requête refusée ne doit pas être validé. Conserver une distinction claire entre insertion technique sans changement et trace métier, qui reste absente.

**422 et dépendances.** Les opportunités implicitement héritées sont vidées si la suite est retirée/Non retenu ; un ajout explicitement incompatible est refusé. Même principe pour le recruteur lors de la désactivation : effacement implicite autorisé, association non nulle explicitement incompatible refusée. Tester explicitement `recruiter_id: null` avec l'interrupteur coupé : un effacement n'est pas une association incompatible. Puisqu'une 422 annule tout le PATCH, les champs valides de la **requête refusée** doivent être remis en file en plus de ceux qui attendaient déjà, sans remplacer une saisie plus récente. Un test multi-rubriques doit vérifier cette récupération ; une simple file d'attente vide après l'échec ne suffit pas.

**Finalisation.** Le délai du commentaire est supprimé, la valeur sale est enfilée et la grille est figée avant la vidange ; Terminer ne part qu'après les confirmations. L'échec rend de nouveau la grille modifiable sans annoncer des modifications comme sauvegardées. Une fermeture par l'autre session doit afficher l'état serveur et distinguer les choix locaux non enregistrés. La réserve restante porte sur le mécanisme de départ, pas sur le principe de cette barrière.

**Recruteurs.** La participation exclusive sérialise les ajouts d'une même entreprise ; la lecture de doublon doit être faite après ce verrou, sur un état courant, sans modèle préchargé avant l'attente. Les doublons historiques peuvent être départagés par identifiant stable pour le retour du contact existant. Le nom/e-mail/téléphone sont requis comme dans la décision 5 ; prévoir aussi une longueur d'e-mail compatible avec la colonne existante. L'identifiant retourné en cas de doublon reste limité à la propre entreprise, après les contrôles d'accès.

**Préférence persistante.** `last_recruiter_id` résout le mauvais tri par date générale. Il ne doit être actualisé que lors d'un **choix dans une demande active**, pas à chaque sauvegarde où un recruteur est simplement encore présent dans l'état effectif. Le commentaire, les niveaux, une reprise et la désactivation la laissent inchangée. Pour un choix susceptible d'actualiser cette préférence, relire la valeur d'entreprise sous verrou avant de décider s'il existe une modification ; tester deux passages choisissant simultanément des recruteurs différents et un choix sans changement de préférence.

**Verrous explicites.** L'ordre prévu événement → passage → évaluation → marqueur reste compatible avec Terminer/Annuler, qui ne demandent pas ensuite de verrou d'évaluation. Le tri des référentiels par identifiant et la reprise de `reorder` traitent le cycle identifié précédemment. `ReferentialService::update` verrouille une étiquette avant `TagUsage` ; la validation de type/activité côté évaluation doit utiliser la ligne effectivement verrouillée. Le test doit observer l'attente réelle et l'issue, pas seulement deux appels dont le résultat final paraît cohérent.

**Nouveau verrou d'entreprise et intégration T-11/T-14.** T-14 protège les retraits par un verrou exclusif d'événement ; `updateLocation` suit événement → participation. T-11 verrouille `companies` dès le début d'une modification, puis peut modifier son compte lors d'un renommage (`CompanyService::update`). La v1.1 prend au contraire `companies` tardivement. Aucun cycle direct supplémentaire n'est démontré avec les seuls verrous explicites décrits, mais le schéma doit préciser les FK de `updated_by`, `evaluation_saves.user_id` et des relations : leurs verrous implicites peuvent participer à une course avec le compte modifié par T-11. Ne pas considérer la mention « aucun chemin inverse » comme preuve suffisante ; ajouter un test choix de recruteur/renommage entreprise et un test ajout recruteur/mise à jour de préférence, avec reprise complète et aucun audit partiel.

Le contrôle temporel doit rester **après le dernier verrou susceptible d'attendre, entreprise comprise**, pas seulement après référentiels et recruteur. Un test d'attente sur `companies` à minuit complète celui sur les référentiels. Il s'agit de garanties à vérifier dans le schéma et le code futurs, pas de nouveaux bugs exécutés.

**Schéma et confidentialité.** Prévoir les FK et leur ordre de rollback pour les nouvelles tables et la préférence `companies` → `company_recruiters`, en conservant les historiques ; aucune suppression de recruteur n'est ajoutée par cette tâche. La projection reste sur liste blanche et exclue des routes apprenant. La référence aux coordonnées des recruteurs au §2.5 devrait être **RG-EVA-15**, et non RG-EVA-14 (qui décrit l'indépendance de la demande et de la suite).

## Questions éventuelles

Pas de reconfirmation des décisions 1 à 13. Le plan doit acter la stratégie compatible de blocage de navigation et le rejet d'un identifiant de sauvegarde réutilisé dans un autre contexte. Ces deux précisions mettent en œuvre les décisions validées ; elles ne les remplacent pas.

## Vérifications exécutées et limites

Branche/base et état de travail vérifiés, lecture documentaire et statique, inspection du routeur installé et sonde React isolée décrite ci-dessus. `git diff --check` réussit, avec avertissement LF/CRLF sur `CURRENT_TASK.md`. Aucun test applicatif backend/frontend, aucune requête SQL ni simulation de concurrence exécutés. Les scénarios supplémentaires sont à écrire et exécuter avec l'implémentation ; aucune approbation du code T-31 n'est donnée sans ces futurs résultats locaux.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation de `jobdating`. Exclusions respectées. Seul ce rapport est ajouté, aucun commit ni push.

## Verdict

**Plan à revoir.** Cinq constats initiaux sont corrigés ; deux restent partiels : la reprise doit être liée à la demande correcte et la protection de navigation doit avoir une solution compatible avec l'application. Les autres corrections constituent une base cohérente pour l'implémentation.
