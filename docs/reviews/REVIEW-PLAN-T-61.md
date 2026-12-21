# Revue du plan T-61 — Exports CSV et Excel, journal des exports

Date : **08/12/2026**. Branche : **`feature/T-61-export`**. Base `develop` : **`774cb82d7cb30ba61d669bfdd2717a6ffa691ebe`**. Plan examiné : **v1.0**, non commité.

## Périmètre et références

Revue indépendante de `docs/tasks/PLAN-T-61.md` et de `CURRENT_TASK.md`, selon AGENTS.md et CLAUDE.md. Références : CDC V2 5.7, 5.8, ENT-09, TRA-01/02, 11.5, PC-43, PC-32 et EXI-DATA-02 ; ARCHITECTURE 7.2 et limitation des exports ; DECISIONS des 16/11 et 07/12 ; plan T-60 v1.5, décisions 9 à 17. Les décisions T-61 **1 à 8 sont conservées**.

Lecture des services de statistiques et de passages, requêtes et contrôleurs concernés, routes, permissions, journalisation, purge, export des mots de passe, `PrivateTemp`, pages React et scénario e2e entreprise. Les mécanismes de fermeture et de sortie d'OpenSpout ainsi que l'ordre d'envoi de `StreamedResponse` ont été vérifiés dans les dépendances installées.

Il s'agit de **lacunes du plan**, pas de bugs observés dans une implémentation T-61 : aucun code de cette tâche n'est encore présent dans le diff. Les scénarios ci-dessous décrivent ce qu'une implémentation conforme au texte pourrait produire.

## Avis sur les décisions proposées

| Décision | Avis |
| --- | --- |
| **9 — Mentions du CSV** | **Favorable.** Les trois lignes satisfont RG-EXP-02. Les écrire avec le même encodeur CSV que le tableau, y compris les valeurs contenant point-virgule, guillemets ou sauts de ligne. Le lecteur de test doit reconnaître ces mentions avant l'en-tête. La recette Excel et LibreOffice demandée par le CDC reste nécessaire. |
| **10 — Téléchargement par `fetch`** | **Favorable sous réserve du constat 1.** Adapté aux volumes annoncés ; le fichier sera toutefois entièrement reçu dans un Blob avant l'enregistrement. Envoyer les cookies et `Accept: application/json` pour les erreurs, vérifier le statut et gérer aussi l'échec de lecture du corps. Libérer l'URL du Blob après usage. Une erreur après émission des premiers octets ne devient pas automatiquement un HTTP 500 détectable par `fetch`. |
| **11 — Journal en fin de flux** | **À reformuler avant validation.** Compter après la fermeture réussie du writer est nécessaire, surtout en XLSX. En revanche, attendre la fin de l'envoi pour créer la seule trace permet une sortie partielle ou complète sans journal. Distinguer préparation réussie, autorisation de sortie et réception par le navigateur ; le serveur ne peut pas garantir l'enregistrement sur le poste. Voir constat 1. |

## Constats

### 1. Majeur — Le flux et le journal ne définissent pas un échec fiable après le début de la réponse

**Localisation :** `docs/tasks/PLAN-T-61.md:21` (décision 11), **§ 2.1 ligne 29**, § 2.3 ligne 46, § 2.5 ligne 64 et § 3 ligne 69.

**Problème confirmé dans le contrat :** le CSV part directement vers la sortie, la seule ligne de journal est écrite à la fin, et le téléchargement promet d'afficher les erreurs serveur. Ces garanties ne sont pas assurées par ce flux. `Response::send()` appelle `sendHeaders()` avant `sendContent()` ; le callback de `StreamedResponse` exécute ensuite la génération. Un échec tardif ne permet plus de remplacer une réponse déjà commencée par une erreur JSON 500. En XLSX, `addRow()` réussi ne suffit pas : la création de l'archive et sa copie vers la sortie interviennent pendant `close()`.

**Scénarios reproductibles à prévoir :** faire échouer la lecture du deuxième morceau après émission du premier en CSV ; faire échouer la fermeture XLSX ; puis faire échouer l'insertion dans `export_logs` après l'écriture du fichier. Dans le premier cas, des données ont déjà quitté le serveur sans trace selon le plan. Dans le dernier, le fichier peut être complet mais sans journal. Selon la manière dont le serveur termine la réponse, le client peut recevoir un corps incomplet avec un statut 200 ; `response.ok` ne prouve donc pas la réussite.

**Impact :** sortie de données non tracée, contraire à RG-EXP-06/TRA-02, et fichier incomplet susceptible d'être proposé à l'utilisateur. Ce problème concerne les trois familles d'exports.

**Correction minimale du plan :** définir explicitement la frontière de réussite et le traitement des erreurs de génération, de fermeture, de journalisation et de transport. Pour le volume annoncé, une solution est de préparer entièrement le contenu dans un flux mémoire avant de construire la réponse, fermer le writer, enregistrer durablement la trace, puis envoyer le contenu. Les intermédiaires OpenSpout restent dans `PrivateTemp`, sans fichier final conservé. Cette option exige un budget mémoire explicite, notamment pour le journal d'audit qui n'est pas limité à 400 lignes. Si le flux direct est conservé, prévoir une trace de tentative avant toute sortie, un état de réussite/échec, et un mécanisme documenté empêchant le client de proposer silencieusement un corps incomplet ; la décision 11 et le schéma doivent alors évoluer. Ne pas présenter une trace de génération comme une preuve de réception.

Ajouter des tests d'échec au milieu des lignes, dans `close()` et lors de l'insertion du journal, avec nettoyage des temporaires, absence de faux succès et comportement du téléchargement. Ne pas se limiter à une exception avant le premier octet.

**Rareté / report :** les pannes sont occasionnelles, mais la conséquence touche la traçabilité et le contrat HTTP commun ; **à traiter dans T-61**, avant le frontend et les futurs exports T-44/T-62.

### 2. Majeur — L'export entreprise omet le droit exigé pour consulter la liste

**Localisation :** `docs/tasks/PLAN-T-61.md:51`, **§ 2.4** ; tests § 2.5 ligne 63.

**Référence :** `backend/routes/api.php:179` : `/me/passages` est derrière le rôle `entreprise` **et `permission:passages.create`**. Le plan de `/me/passages/export` mentionne seulement le rôle et `exports.create`. `CompanyPassageList::list()` impose le périmètre entreprise/événement ; il ne remplace pas ce contrôle de permission de route.

**Scénario :** retirer effectivement `passages.create` à un compte entreprise, en conservant son rôle et `exports.create`. La liste répond 403 ; la route telle que spécifiée permettrait encore de sortir les mêmes passages et leurs suites/opportunités.

**Impact :** le retrait du droit de consultation est contourné par l'export, contrairement à RG-EXP-03. Le test générique « permission retirée » ne précise pas quelle permission est retirée.

**Correction minimale :** placer la route d'export sous les mêmes middlewares de lecture que `/me/passages`, puis ajouter `exports.create` et le limiteur. Tester séparément le retrait de `passages.create` et celui d'`exports.create`, dans les deux formats ; ni contenu ni trace de réussite en cas de refus. Pour les statistiques, détailler également les permissions requises pour chaque CSV et l'Excel complet, avec des contrôles cumulatifs pour les onglets inclus.

**Rareté / report :** configuration de droits moins fréquente que le parcours nominal, mais cas explicitement demandé ; **à corriger dans T-61**, sans report.

### 3. Mineur — Les mentions obligatoires ne sont pas spécifiées pour les Excel entreprise et audit

**Localisation :** `docs/tasks/PLAN-T-61.md:34`, **§ 2.2 lignes 41–42**, § 2.5 ligne 62.

**Problème :** l'onglet « Filtres appliqués » est décrit dans `StatsExport` ; les mentions automatiques du writer ne concernent que le CSV. Pour les XLSX de `CompanyPassagesExport` et d'`AuditLogExport`, le plan ne prévoit que les données. Le test des mentions ne ferme pas explicitement cette lacune pour ces deux exports.

**Scénario :** télécharger « Mes passages » filtré sur une suite et un campus en Excel, ou un journal d'audit filtré par auteur et dates. Une implémentation littérale du plan peut produire un tableau sans filtres, auteur ni instant de génération, alors que le CSV contient ces mentions.

**Impact :** RG-EXP-02 non garanti dans deux fichiers usuels ; perte du contexte de lecture après partage du fichier.

**Correction minimale :** imposer un bloc ou un onglet de métadonnées **aux trois familles et aux deux formats**, avec résumé serveur des filtres effectifs, vue, auteur, date et heure du Maroc. Pour l'entreprise, indiquer aussi l'événement courant réellement résolu. Vérifier ces mentions sur les six combinaisons famille/format.

**Rareté / report :** parcours normal ; correction simple, **à inclure dans T-61**.

### 4. Mineur — Les noms d'onglets par campus ne couvrent pas les caractères interdits

**Localisation :** `docs/tasks/PLAN-T-61.md:28`, **§ 2.1**, et § 2.2 ligne 39.

**Référence :** le plan prévoit longueur maximale et unicité, mais les noms dérivent d'un libellé libre. `ReferentialType::rules()` accepte un nom de campus de 150 caractères sans restriction sur `/`, `:`, `[` ou `]`. OpenSpout, dans `Writer/Common/Manager/SheetManager.php`, refuse notamment `\ / ? * : [ ]` et une apostrophe en début ou fin de nom.

**Scénario :** créer sur données fictives un campus `Rabat / Centre`, y inscrire un apprenant puis produire l'Excel. `Croisé – Rabat / Centre` reste invalide même tronqué à 31 caractères et rendu unique. La génération échoue si le writer applique seulement les règles prévues.

**Impact :** un seul campus peut faire échouer le classeur complet. Il s'agit d'une condition d'échec confirmée dans la dépendance, pas d'un échec exécuté ici.

**Correction minimale :** préciser une normalisation des noms compatible Excel, puis une troncature Unicode tenant compte du suffixe d'unicité. Conserver le libellé original du campus dans le contenu. Tester caractères interdits, apostrophe finale, noms longs et collisions après normalisation/troncature.

**Rareté / report :** occasionnel et sans changement des calculs de T-60 ; pourrait être isolé en backlog si le responsable confirme des libellés actuels compatibles, mais **à régler de préférence avec le writer T-61**, car cela conditionne sa fiabilité.

### 5. Suggestion — Préciser les oracles et la cohérence des différentes lectures

**Localisation :** `docs/tasks/PLAN-T-61.md:58`, **§ 2.5**, et § 2.2.

La comparaison avec les routes JSON est adaptée aux vues agrégées ; il n'existe toutefois pas de route JSON générale « Détail des passages ». Prévoir pour cet onglet des valeurs attendues indépendantes de `passageRows()`, issues de `StatsReference` et des détails accessibles, avec passages répétés, annulé exclu, opportunités multiples, évaluation vide et comptes supprimés/désactivés. Préciser le test de chaque format pour entreprise et audit, ainsi que 422 côté React. Étendre la neutralisation aux tabulations/retours chariot, en-têtes dynamiques d'entreprises, filtres et champs d'audit ; ces surfaces dépassent les noms/commentaires cités dans la liste des tests.

Documenter aussi si les onglets d'un même fichier représentent un instant cohérent : pendant le jour J, une évaluation peut changer entre `overview()` et `passageRows()`. Un jeu matérialisé ou une lecture transactionnelle cohérente peut éviter un total et un détail discordants. C'est un **risque de concurrence**, pas une divergence démontrée dans T-61. Ne pas exiger une égalité temporelle avec un écran chargé avant une nouvelle saisie.

**Rareté / report :** la couverture des cellules est quotidienne ; la modification concurrente dépend de l'activité. À préciser pendant T-61 ; aucun défaut du calcul existant n'est établi.

## Points vérifiés sans remarque

- Les calculs restent dans T-60 : `overview()`, `byCompany()`, `byLearner()->all()` et `cross()`. Le plan impose que `passageRows()` parte de `passages()` : pas de nouvelle définition des filtres ni de déduplication du couple apprenant/entreprise. Le parcours par morceaux et le chargement groupé conviennent au détail.
- `all()` exporte toute la sélection, raccourci compris ; `cross()` fournit déjà apprenants, entreprises et nombres de passages par couple. « Done » et regroupement par campus restent de la mise en forme. Le Total entreprise est celui du service, sans somme des apprenants distincts.
- Les paramètres doivent venir des constructeurs d'URL API existants, avec tableaux de filtres, raccourci et tri ; la pagination ne doit pas limiter le fichier. La présentation Schéma/Graphiques ne change pas les calculs. La portée validée des raccourcis de T-60 n'est pas remise en cause.
- Le rôle administrateur/CME protège l'export statistique ; l'entreprise reste limitée au compte et à l'événement courant via le service existant. Direction et apprenant sont exclus. `audit.view` est attribué à l'administrateur dans la matrice existante ; sa réutilisation pour les deux journaux est cohérente.
- Neutralisation unique des textes et conservation des types numériques : bon principe. L'appliquer à toutes les cellules, y compris métadonnées et en-têtes dynamiques, sans transformer les nombres en chaînes ni créer de cellules de formule. L'extraction de la règle des mots de passe doit conserver son comportement existant.
- `PrivateTemp` crée un dossier privé unique sous `storage/app/private/tmp`, le supprime dans un `finally` et permet le balayage des dossiers abandonnés après 55 minutes. Le nettoyage est déjà planifié. **« Aucun fichier dans storage/ » doit se lire « aucun export conservé »** : les intermédiaires, y compris le ZIP temporaire d'OpenSpout, y sont nécessairement écrits. Vérifier leur suppression aussi après échec de fermeture.
- Schéma du journal conforme aux champs TRA-02, libellé auteur conservé après suppression du compte, pas de contenu du fichier enregistré en plus des filtres autorisés. Purge annuelle et contrôle de sa frontière prévus. Le limiteur commun par compte couvre les différents types et formats.
- L'ajout du téléchargement CSV au scénario entreprise répond à la décision T-34. Garder son environnement isolé et ses données fictives. La recette des fichiers doit inclure Excel et LibreOffice, conformément au CDC 11.5.

## Questions au responsable technique

1. Quel contrat retenir pour la décision 11 : préparation complète avant sortie et trace de génération, ou tentative journalisée avant un flux direct avec états ? Le traitement d'un échec du journal doit être explicite.
2. Que mesure `row_count` pour le classeur multi-onglets : somme des lignes de données de tous les tableaux, ou nombre de passages de référence ? Fixer cette unité, en excluant ou distinguant en-têtes, mentions et lignes Total, pour éviter un chiffre incomparable entre CSV et XLSX.

Les décisions 1 à 8, notamment PC-43 validé sur la forme et l'absence de restriction des comptes CME par campus, ne nécessitent pas d'être rouvertes.

## Vérifications réalisées et limites

Revue statique des documents, du diff et du code de référence. `git diff --check` : **réussi**, avec avertissement LF/CRLF sur `CURRENT_TASK.md`. **Aucun test backend, frontend ou e2e exécuté** : cette revue porte sur un plan, sans implémentation à valider. Les résultats locaux de l'implémentation devront être communiqués et vérifiés avant toute approbation du code.

Aucun accès aux bases, au vrai classeur, aux CV, au dossier Téléchargements, à `backend/.env`, ni aux fichiers exclus. Aucun appel externe. Aucun fichier source, test, plan ou ancien rapport modifié ; aucun commit ni push. Seul livrable ajouté : ce rapport.

## Verdict

**Plan à revoir.** Deux constats majeurs, deux mineurs et une suggestion. La réutilisation du service T-60 est correctement prévue ; préciser la sortie des fichiers et leur traçabilité, puis aligner le droit de l'export entreprise sur celui de la liste avant l'implémentation. Compléter les mentions des deux autres Excel et la normalisation des noms d'onglets.
