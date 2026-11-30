# Revue du plan T-22 — Import du CV depuis la plateforme CME

Date : 27/11/2026 (Africa/Casablanca). Branche : `feature/T-22-import-cv`. Base et HEAD : `develop`, `9991ca6`. Plan **v1.0**, avant implémentation ; documents non commités.

## Références et périmètre

Revue selon `AGENTS.md` et `CLAUDE.md` : plan T-22, `CURRENT_TASK.md` et son diff avec la base, contrat local `API-CV-PLATEFORME-CME.md`, CDC CV-02/7.1/7.3 à 7.6/11.6 et maquette `cme-01-cv-apprenants` ouverte. Confrontation au code existant des services CV, historique, sélection/filtres des apprenants, tâches d'import, nettoyage, répertoires temporaires, configuration de file et interface CV. Contrats T-20/T-21 pris en compte : appel hors transaction englobante, verrous compte → fiche → CV, préparation protégée, version renouvelée au remplacement, fichier identique inchangé.

Les décisions **1 à 5 sont acquises**, notamment l'import unitaire immédiat et l'identification CNIE + e-mail. Les constats portent sur des omissions du plan, pas sur des bugs d'un code T-22 encore inexistant. Aucun vrai CV, fichier de Téléchargements ou `backend/.env` ouvert. **Aucun appel à l'API réelle CME.**

## Avis sur les propositions 6 à 10

| Décision proposée | Avis |
|---|---|
| 6 — 100 apprenants, une tâche par paquet | Favorable au découpage ; 100 est un maximum d'appel, pas une garantie de tâche courte. Fixer le budget HTTP/stockage, le timeout et le protocole de reprise du constat 1. Un dernier paquet d'un seul apprenant doit conserver un format de requête/réponse explicitement défini. |
| 7 — 2 000 apprenants maximum | Favorable : cohérent avec `LearnerService::BULK_LIMIT`. Compter la sélection réelle côté serveur avant de la figer, refuser une sélection vide ou ambiguë et exclure les supprimés. Le filtre « Sans CV » doit être résolu en identifiants au départ, comme le prévoit `learner_ids`, puis ne plus être réévalué pour paginer les paquets. |
| 8 — Un seul import de groupe | Favorable comme simplification. Préciser un verrou global sur une ressource stable, y compris lorsque la table ne contient encore aucun import actif. L'exclusion ne doit pas dépendre d'un simple comptage des lignes actives. Définir aussi le périmètre : elle concerne le groupe ; l'unitaire et les opérations manuelles restent sérialisés par les verrous CV. |
| 9 — Apprenants supprimés | Favorable. Contrôler avant l'appel externe puis à nouveau sous le verrou du compte avant adoption. Une suppression survenue pendant l'appel peut empêcher l'adoption, mais ne peut pas rappeler des données déjà envoyées. Conserver le CV existant et enregistrer le résultat prévu. |
| 10 — Audit et historique | Favorable : audit des changements effectifs et synthèse, résultats détaillés dans `cv_history`. Conserver exactement la source, la version, l'auteur et la date actuels si le contenu est identique ; seule une entrée d'historique d'import `inchange` s'ajoute. Relier les résultats au groupe sans doubler les lignes en cas de reprise. |

## Constats, du plus grave au moins grave

### 1. Majeur — Le traitement par paquet n'a pas de protocole durable de reprise

**Section :** § 2.2 et § 2.4, `PLAN-T-22.md:44`, `:53` à `:56`.

**Omission confirmée :** chaque `CvService::import` valide sa propre transaction, puis les compteurs et le curseur du paquet sont mis à jour et le suivant est mis en file. Le plan ne définit ni résultat unique par apprenant/import, ni prise en charge exclusive d'un paquet, ni articulation atomique avec le message suivant. La reprise HTTP après indisponibilité ne règle pas l'arrêt d'un worker ou la relivraison d'un message.

**Scénario :** le premier CV est enregistré, puis le processus s'arrête avant la mise à jour du curseur. Une relivraison peut le traiter comme « inchangé », ajouter un deuxième historique et perdre le résultat « importé » initial. Si un téléversement manuel intervient entre-temps, rejouer le même résultat externe peut aussi le remplacer à nouveau. Autre fenêtre : le curseur avance, puis le processus s'arrête avant l'envoi du message suivant ; le groupe reste incomplet. Ces risques sont déduits du séquencement proposé, sans reproduction d'une implémentation T-22.

**Impact :** incohérence entre CV, historique, compteurs et rapport ; adoption après un état terminal ou double traitement possibles si le nettoyage et un ancien worker ne sont pas coordonnés.

**Correction minimale du plan :** choisir une politique explicite après incident. Si reprise, enregistrer un résultat unique par `(import, apprenant)` dans la même transaction que l'adoption/historique, y compris pour l'issue « inchangé », et ignorer les résultats déjà acquis. Prévoir un identifiant de paquet et une prise en charge atomique, une transition durable vers le message suivant, et des compteurs reconstruisibles. Si abandon sans reprise, le rapport doit malgré tout retrouver les résultats déjà validés. Ne pas envelopper `CvService` dans une transaction externe pour résoudre ce point : son contrat l'interdit.

Définir également la date de dernière progression/heartbeat utilisée par le nettoyage — aucun champ dédié n'est annoncé — et empêcher un worker devenu périmé de continuer après `echec`. Fixer timeout et nombre de tentatives du nouveau job, avec timeout inférieur au `retry_after` de 900 s. Deux appels HTTP de 30 s plus 2 s de pause coûtent déjà jusqu'à 62 s avant le stockage ; les verrous par apprenant peuvent encore allonger le paquet. Tester arrêt après adoption, message doublé, arrêt avant dispatch et nettoyage pendant un traitement actif.

**Rare / suites / report :** les arrêts sont rares, mais la cohérence de reprise est une propriété de base des tâches différées. Effet sur les CV disponibles en T-24 ; à régler dans le plan, sans report recommandé.

### 2. Majeur — Les réponses de groupe ne sont pas suffisamment réconciliées avec la demande

**Section :** décision 5, § 2.1/2.4 et tests, `PLAN-T-22.md:37`, `:40`, `:55`.

**Omission confirmée :** la correspondance CNIE + e-mail est imposée et les absences sont traitées, mais aucune règle ne tranche les doublons ou contradictions du manifeste : couple présent deux fois dans `included`, à la fois dans `included` et `missing`, couple non demandé, même fichier attribué à plusieurs couples, entrée ZIP homonyme. Les tests annoncés couvrent les doublons de sélection, pas ces ambiguïtés de réponse.

**Scénario et impact :** deux entrées d'un même couple normalisé désignent des fichiers différents. Selon la construction de la table de correspondance, la première ou la dernière peut gagner silencieusement. Une référence de fichier partagée peut aussi attribuer le même document à deux personnes. Une mauvaise association n'est pas démontrée dans un code inexistant ; c'est un risque de confidentialité à exclure explicitement avant l'adoption.

**Correction minimale :** valider les types et la structure du manifeste, normaliser les couples avec une règle unique et non ambiguë, puis réconcilier la réponse avec les couples réellement envoyés. Chaque couple a au plus un résultat, les listes sont disjointes, chaque référence de fichier est non ambiguë et les entrées ZIP utiles sont uniques. Refuser les ambiguïtés avant toute mutation du paquet ; conserver le traitement individuel annoncé pour une simple absence de fichier. Ne jamais déduire l'identité du seul nom du PDF. Rejeter les noms avec chemins plutôt que les corriger en prenant leur `basename` ; vérifier aussi les séparateurs Windows.

Tester couples non demandés, casse/espaces, doublons après normalisation, `included`/`missing` contradictoires, fichiers réutilisés et noms ZIP dupliqués. Si les identifiants JobDating changent pendant l'appel, définir la revalidation de la correspondance avant adoption.

**Rare / suites / report :** réponse incohérente probablement rare, fréquence inconnue. Conséquence potentiellement grave pour la confidentialité et la consultation suivante ; pas de report recommandé.

### 3. Majeur — La garantie « CV validés uniquement » reste un point ouvert sans condition d'activation

**Section :** § 5, `PLAN-T-22.md:80` ; contrat partenaire, points non précisés ; CDC O4 et 7.3.

**Contradiction non résolue :** le contrat ne garantit pas que les documents renvoyés sont validés par l'équipe CME, alors que l'import les rend immédiatement consultables comme CV courants. Le contrôle de structure de T-20 ne prouve pas cette validation métier.

**Scénario et impact :** si le partenaire retourne également un brouillon, le chemin nominal l'adopte comme CV courant. Ce comportement du partenaire n'est pas affirmé : le risque dépend d'une information contractuelle manquante, déjà identifiée dans le plan.

**Correction minimale :** faire de la confirmation écrite « seuls les CV validés sont renvoyés », ou d'un mécanisme de validation explicite fourni par le partenaire, une condition d'activation de l'import réel. La réalisation avec client simulé peut avancer ; la présence d'un jeton ne doit pas, à elle seule, lever cette réserve. Ne pas inventer localement un champ `validated` absent du contrat ni prétendre déduire la validation du PDF.

**Rare / suites / report :** fréquence inconnue, point externe ; condition préalable aux imports réels et à leur consultation, sans remise en cause des décisions 1 à 5. À trancher avant activation, pas à reporter comme anomalie sans impact.

### 4. Majeur — Vérifier l'URL initiale ne garantit pas HTTPS sur toute la requête

**Section :** § 2.1, `PLAN-T-22.md:34` à `:39`.

**Omission confirmée, comportement de bibliothèque reproduit sans réseau :** le plan refuse une URL initiale non HTTPS mais ne définit pas la politique de redirection. Avec Guzzle installé et `MockHandler`, un POST fictif vers `https://example.test/cv` recevant une redirection 307 vers `http://example.test/cv` produit un second POST HTTP avec le corps identique. L'en-tête Authorization est supprimé lors de ce changement d'origine dans la version installée ; le corps contenant les identifiants, lui, est conservé. Aucun secret réel ni service externe utilisé. Les [options officielles Guzzle](https://docs.guzzlephp.org/en/stable/request-options.html#allow-redirects) confirment que les redirections ordinaires permettent HTTP et HTTPS par défaut.

**Impact :** un client construit avec ces valeurs par défaut ne respecte pas l'exigence d'échanges exclusivement HTTPS et peut envoyer CNIE/e-mail en clair ou à une destination non prévue. Aucun comportement de redirection de la vraie API CME n'a été observé ou supposé.

**Correction minimale :** désactiver les redirections et traiter 3xx comme erreur contrôlée, ou définir une politique stricte HTTPS + origine autorisée pour chaque saut. Maintenir la vérification TLS. Tester avec un transport simulé qui exerce réellement la redirection, pas seulement une réponse finale `Http::fake`.

Préciser aussi que les erreurs externes ne sont ni réémises ni chaînées telles quelles dans des exceptions destinées aux logs/`failed_jobs` ; seuls des motifs internes autorisés sortent du client. Ne pas journaliser le corps d'erreur, les options HTTP ou le nom de fichier partenaire, qui contient la CNIE. Tester avec un corps externe contenant des sentinelles fictives d'identité et de jeton.

**Rare / suites / report :** dépend d'une redirection ou d'une panne, fréquence inconnue ; exigence de confidentialité de T-22, sans report recommandé.

### 5. Mineur — Les bornes ZIP interviennent trop tard et la limite totale contredit certains lots valides

**Section :** § 2.1, `PLAN-T-22.md:37`, `:40`.

**Omission confirmée :** aucun plafond de réception du corps HTTP n'est défini avant de disposer du ZIP ; `CmeBatchResult` peut conserver les octets de tous les PDF simultanément. Les tailles ZIP annoncées doivent aussi être confrontées aux octets effectivement lus, pas servir de seule preuve.

**Scénario et impact :** une réponse très grosse est reçue avant les vérifications du lecteur ; ou un lot légitime de 100 PDF de 2 Mo dépasse 110 Mo bien que chacun respecte la limite de 5 Mo. La borne peut être un choix de ressources valable, mais la conduite à tenir n'est pas définie. Aucun épuisement mémoire réel n'a été provoqué.

**Correction minimale :** fixer une limite de téléchargement et l'appliquer pendant la réception, même sans `Content-Length`, vers un fichier privé au nom aléatoire. Lire les entrées avec une borne effective, vérifier le manifeste avant de charger les PDF et traiter les fichiers successivement plutôt que tous en chaînes PHP. Définir si 110 Mo est une limite contractuelle acceptée avec erreur explicite, ou si les paquets doivent être réduits pour accepter les CV autorisés. Définir précisément les unités et la limite agrégée, le rejet des entrées chiffrées/ambiguës et la suppression des fichiers temporaires sur tous les échecs, y compris une nouvelle tentative HTTP.

**Rare / suites / report :** réponse pathologique rare ; le dépassement par des fichiers valides dépend des tailles réelles, non mesurées. Concerne la fiabilité de l'import T-22 ; à préciser maintenant, sans exiger de traiter de gros lots hors des limites retenues.

### 6. Mineur — Le 404 global d'un lot n'a pas de traduction définie

**Section :** § 2.1/2.4 et tests, `PLAN-T-22.md:36` à `:39`, `:55`.

**Écart avec le contrat :** `fetchOne` a une traduction 404 → `null`, mais celle de `fetchMany` n'est pas précisée. Le contrat partenaire dit explicitement que si personne ne correspond, la réponse du lot est 404. La règle générale « autres 4xx → indisponible » risque donc de transformer un lot entièrement absent en indisponibilité avec reprises puis abandon.

**Scénario et impact :** aucun des 100 apprenants n'a de CV côté CME. Le résultat attendu est 100 issues `missing` avec CV existants conservés et motifs individuels ; pas une panne de plateforme sans rapport individuel.

**Correction minimale :** définir 404 de `fetchMany` comme `missing` pour tous les couples envoyés, sans tentative technique ; tester également un dernier paquet d'une seule personne, et conserver le même contrat de groupe jusqu'au bout.

**Rare / suites / report :** cas métier plausible sur un filtre « Sans CV » ; pas de fuite ou de perte de CV, mais rapport et suivi incorrects. Petite précision à inclure avant développement, sans report recommandé.

## Points vérifiés et précisions complémentaires

- Le périmètre couvre les entrées unitaire/groupe, sélection ou filtre, conservation du CV sur absence/échec, historique et rapport. Le bandeau en attendant T-41 et le traitement immédiat unitaire restent acquis.
- Le service commun conserve le bon emplacement des verrous et de la préparation. Les échanges HTTP ne doivent tenir aucun verrou de compte/CV pendant 30 ou 62 secondes. L'adoption se sérialise ensuite avec téléversement et retrait : documenter et tester l'ordre de validation ; une reprise technique ne doit pas créer un nouvel « ajout » après une opération manuelle.
- Tester une suppression juste avant l'appel, pendant l'appel et avant adoption. Pour les tâches différées, préciser le comportement si l'auteur est supprimé, désactivé ou perd `cv.upload` entre création et exécution : le service exige actuellement un `User`. Ne pas laisser le worker envoyer des identifiants ou adopter un CV sans politique explicite d'autorisation et d'attribution.
- Les routes groupe doivent combiner rôle administrateur/CME et permission, comme les routes apprenants ; `cv.upload` seule n'est pas une définition du rôle. Prévoir 401/403, puis 404 hors périmètre et 409 apprenant supprimé pour l'administrateur selon les règles existantes.
- La limite de 2 000 et les IDs figés évitent de sauter des apprenants lorsque le filtre « Sans CV » évolue pendant l'import. Pour la confirmation, fournir un comptage serveur adapté à cette action : `selectionCount` existant exige une action et une éligibilité T-12, il ne constitue pas encore une API de comptage d'import CV.
- Deux demandes de création simultanées doivent réellement se concurrencer sur le même verrou, même sur table vide. La désactivation du bouton et le verrou local `useCvOperations` ne protègent pas plusieurs navigateurs. Définir l'idempotence d'une création rejouée après réponse réseau perdue, ou au minimum son résultat utilisateur.
- L'historique d'import inchangé doit conserver les métadonnées du CV téléversé courant. Les motifs d'échec sont des codes/libellés internes, pas les erreurs du partenaire. Le `cme_reference` proposé est un nom comportant potentiellement une CNIE : ne pas le laisser sortir par sérialisation, audit ou diagnostic ; son besoin métier est à confirmer puisqu'il n'est pas un identifiant stable garanti.
- Quand l'import s'arrête après des réussites, afficher également le nombre **non traité** (`total` moins résultats acquis), et rafraîchir liste/compteur même en état final `echec`. Le plan ne demande actuellement la relecture qu'« à la fin » : expliciter les deux états terminaux et le suivi des imports `en_attente`, pas seulement `en_cours`.
- Le rapport doit avoir une pagination stable et un résultat par apprenant ; définir sa conservation et celle de `learner_ids`. Le volume est borné par 2 000, mais les nouvelles entrées d'historique deviennent des données métier durables.

## Tests et découpage à compléter

Ajouter aux tests simulés les cas des constats 1 à 6, notamment les arrêts entre deux validations, les messages dupliqués, le verrou de création à deux connexions, les ambiguïtés de manifeste, le 404 de lot et les redirections. Empêcher les requêtes non simulées pendant les tests. Vérifier le nombre maximal d'appels : une reprise HTTP puis une reprise du paquet peuvent produire jusqu'à quatre appels pour un paquet indisponible ; 401/403, réponse invalide et 404 métier ne doivent pas suivre la même politique de reprise.

Frontend : tester 201 puis réponse perdue, 409 d'un import créé ailleurs, 422 sans perdre la sélection, 503 unitaire, deux imports successifs avec réponse tardive du premier, polling en attente puis en cours puis terminé **ou interrompu**, changement de page/filtre et de rapport, et rafraîchissement après résultats partiels. Les noms et messages doivent rester liés à l'import/apprenant concernés.

Le délai avant le **25/12/2026** paraît compatible avec un développement progressif, sous réserve de la disponibilité de l'équipe ; aucune charge certaine ne peut être déduite de ce seul plan. Le risque principal est le protocole des tâches et la validation du contrat, davantage que les boutons. Conserver le découpage proposé, mais fixer avant de coder la réconciliation des réponses, la stratégie de reprise et la condition d'activation ; réaliser ensuite le client/ZIP avec simulations, l'adoption unitaire, les tâches et résultats, puis l'interface. Aucune campagne d'essais avec des données réelles n'est nécessaire pour résoudre les défauts de conception identifiés ici.

## Questions au responsable technique

1. Qui confirme, et sous quelle forme, que l'API ne renvoie que des CV validés ? L'import réel restera-t-il désactivé jusque-là ?
2. Après arrêt du worker, faut-il reprendre les résultats restants ou terminer l'import en échec avec rapport partiel durable ? Quelle politique pour l'auteur ayant perdu ses droits ?
3. Les 110 Mo constituent-ils une limite métier assumée ou une contrainte à satisfaire en réduisant les paquets ? Les imports unitaires peuvent-ils continuer pendant un groupe actif, avec l'ordre de validation des services CV ?

Ces questions ne redemandent pas la validation des décisions 1 à 5. Elles sont consignées dans le livrable, sans bloquer sa remise.

## Validation et limites

Exécutés localement : contrôle branche/base/statut, lecture et comparaison des documents suivis, inspection de la maquette et des références de code ; essai autonome Guzzle **avec `MockHandler` exclusivement**, sans requête réseau ni base, confirmant la redirection et le corps conservé. Documentation primaire Guzzle consultée pour ses options. Aucun secret réel utilisé, aucun appel à l'API CME, aucun fichier de code ou de configuration modifié.

Aucun test d'une implémentation T-22 inexistante, aucune suite backend/frontend, aucun build ni analyse statique rejoués pour cette revue de plan. Résultats locaux de la base **communiqués dans `PROGRESS.md`, non rejoués ici** : backend **613 tests réussis, 3288 assertions**, Pint/PHPStan sans erreur ; frontend lint, **144 tests** et build réussis. Ils décrivent T-21, pas une validation de T-22.

## Verdict

**Plan à revoir.**

Les parcours métier et les propositions 6 à 10 sont globalement cohérents. Définir avant implémentation la reprise durable, la validation des réponses, les garanties du client HTTP et le traitement du 404 de lot ; faire de la provenance validée une condition d'activation. Seul livrable ajouté : ce rapport ; aucun commit ni push.
