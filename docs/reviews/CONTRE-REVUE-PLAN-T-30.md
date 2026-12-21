# Contre-revue du plan T-30 — Démarrer et terminer un entretien

Date : 03/12/2026. Plan examiné : **v1.1**. Branche : `feature/T-30-entretien`. Base : `develop`, `d48dff77a141dff827f24665e35e2cc86314f599`. Documents non commités ; pas d'implémentation T-30 à auditer.

## Périmètre et suivi de la première revue

Lecture du prompt, du plan révisé, de `CURRENT_TASK.md`, de la première revue et des consignes `AGENTS.md` / `CLAUDE.md`. Confrontation aux points de référence du backend et du frontend indiqués dans le prompt, aux règles RG-PAS-05/10/12 et RG-STAT-04. Les décisions 1 à 10 sont considérées comme **confirmées** ; les remarques portent sur leur réalisation technique et les contradictions restantes du document.

| Constat initial | État dans la v1.1 | Preuve / réserve |
| --- | --- | --- |
| 1 — Lecture anti-doublon après attente | **Corrigé** | §2.2 : ordre événement partagé → participation entreprise exclusive → passages ; reprise et filet des 10 s en lectures verrouillantes. §4 prévoit deux connexions avec une lecture de B antérieure au commit de A et une attente observée. |
| 2 — Annulés et suppression physique | **Corrigé** | Décision 9, §2.1/2.3/4 : toutes les lignes protègent les règles T-14 ; les FK restrictives sont conservées ; les statistiques et rencontres visibles excluent les annulés. Les vrais passages remplacent le seul faux comptage dans les tests d'intégration concernés. |
| 3 — Reprise après réponse perdue | **Partiellement corrigé** | Décision 8, §2.1/2.2/3.1 : identifiant stable, unicité technique, récupération verrouillante, nouvelle intention confirmée distincte. Mais une tentative absorbée par le filet des 10 s n'est pas associée durablement au passage retourné : nouveau constat 1. |
| 4 — Ancien événement accessible par son identifiant | **Corrigé** | Décision 10, §2.4 : toutes les routes sont bornées à l'entreprise du compte et à l'événement courant ; ancien événement, passage étranger et inexistant ont la même 404. GET après le jour J conservé. Tests de périmètre annoncés au §4. |
| 5 — Retour, états terminaux et caches | **Corrigé** | §3.1 à 3.4 : Reprendre sans POST, table des trois états, GET seul au rechargement, retour avec contexte de liste, invalidations et relecture après résultat réseau incertain. Les erreurs sont nommées ; leur enchaînement mérite la précision locale du constat 3. |

## Nouveaux constats

### 1. Majeur — L'identifiant absorbé par le filet des 10 s n'est pas conservé

**Sections :** décision 8 ; §2.1 ; §2.2, étapes 4 à 6 (`docs/tasks/PLAN-T-30.md:47` et `:51`) ; tests §4.

**Défaut confirmé de l'algorithme décrit :** une ligne `passages` ne conserve qu'un `attempt_id`. L'étape 5 rend un passage antérieur sans créer de ligne ni mémoriser l'identifiant de la nouvelle tentative. La décision 8 promet pourtant que la reprise d'une même tentative retrouve le même passage, même après 10 s.

**Scénario reproductible à prévoir :**

1. À t = 0, la tentative A crée le passage P, avec `attempt_id = A`.
2. À t = 2 s, une tentative B distincte, non confirmée comme nouvel entretien, est absorbée par le filet : réponse 200 avec P. La réponse est perdue.
3. À t = 15 s, Réessayer renvoie B, comme prévu côté frontend. La recherche `(created_by, B)` ne trouve rien ; P n'entre plus dans les 10 s ; l'étape 6 crée un second passage.

Si P a été annulé entre les étapes 2 et 3, B peut également créer un nouveau passage au lieu de recevoir `passage_cancelled`. Les tests prévus pour A rejoué et pour deux identifiants en moins de 10 s ne couvrent pas cette combinaison.

**Impact :** doublon d'occurrence et de statistiques, ou création malgré l'annulation du passage que cette tentative avait obtenu. Aucun bug exécuté n'est allégué : c'est une conséquence du schéma et des étapes du plan.

**Correction minimale du plan :** enregistrer durablement et atomiquement l'association de **chaque** tentative acceptée avec le passage qu'elle reçoit, y compris lors du filet des 10 s. Une table technique de tentatives/alias, unique sur `(created_by, attempt_id)` et liée au passage, permet plusieurs identifiants pour une seule occurrence. Ne pas écraser A par B dans le passage : cela casserait la reprise de A. Conserver la validation du contexte et de l'apprenant de chaque tentative, ainsi que la réponse 409 après annulation. Aucune unicité métier sur le couple entreprise/apprenant n'est nécessaire.

**Tests à ajouter :** A crée P ; B reçoit P par le filet ; réponse perdue puis reprise de B après le délai → toujours P, une seule création et une seule trace. Variante avec annulation de P → 409 sans création. Variante concurrente sur B → association unique, sans erreur SQL non maîtrisée. Tester aussi B réutilisé avec un autre apprenant → 422.

**Fréquence / report :** combinaison probablement occasionnelle, fréquence inconnue ; elle utilise des chemins nominaux de récupération. Non reportable : remet en cause la garantie de comptage et les tâches suivantes.

### 2. Mineur — Le contrôle du jour J précède encore une attente de verrou

**Section :** §2.2, `start`, étapes 1, 2 et 6 (`PLAN-T-30.md:44`).

Le contrôle du jour J est fait à l'étape 1, avant l'attente possible sur `event_companies` ou un passage. Prendre `started_at` après les verrous, comme le prévoit la décision 5, ne réévalue pas à lui seul l'autorisation temporelle.

**Scénario :** contrôle réussi à 23:59:59, attente du verrou entreprise, puis création à 00:00:01 le lendemain. Le passage serait créé avec une heure correctement capturée, mais hors du jour autorisé par RG-PAS-12 et la décision 2. L'heure courante n'est pas protégée par le verrou d'événement.

**Impact :** une création après fermeture, cas limite non réglé par le simple test à heure figée avant/après minuit. Le texte de `finish` place déjà le contrôle après le verrou du passage ; `cancel` reprend ce même ordre.

**Correction minimale :** ajouter dans le plan un contrôle temporel final après acquisition des verrous susceptibles d'attendre, avant toute création ou transition ; utiliser une même référence horaire serveur pour ce contrôle et les horodatages. Recalculer également cette référence lors d'une reprise de transaction après interblocage.

**Test :** démarrage bloqué avant minuit puis libéré après minuit → 409 `passage_closed`, zéro passage créé et zéro trace. Maintenir les contrôles équivalents pour Terminer/Annuler.

**Fréquence / report :** rare, à la frontière de minuit. Pas de changement de structure requis pour les tâches suivantes ; techniquement reportable si accepté, mais la correction du plan est locale et devrait précéder le code.

### 3. Mineur — Le contrat 404/409 et la sortie de l'état de tentative restent ambigus

**Sections :** §2.2 étape 2 ; §2.4 ; §3.1 et §3.4.

**Contradiction explicite :** l'absence de participation entreprise retourne 409 `passage_closed` dans l'algorithme, alors que la matrice place « entreprise inscrite » dans le périmètre du POST, annoncé sinon en 404 identique. Le frontend énumère les erreurs mais ne distingue pas encore la reprise de la même opération d'une nouvelle intention après refus définitif.

**Scénarios :** entreprise retirée entre fiche et clic ; première réponse perdue puis nouvel essai après minuit ou changement de courant ; tentative retrouvée mais passage annulé. Un bouton Réessayer générique peut conserver indéfiniment une intention fermée, ou créer un nouvel UUID après une issue incertaine.

**Impact possible :** messages divergents, répétition d'une demande définitivement refusée ou reprise involontairement transformée en nouvelle rencontre. Le plan ne prouve pas que le frontend ferait cette erreur : le traitement précis manque encore.

**Correction minimale :** choisir un seul code pour l'entreprise non participante et aligner algorithme, matrice et tests ; préciser la priorité du contrôle de périmètre sur les erreurs métier. Décrire ensuite :

- réseau ou `event_busy` : conserver identifiant et paramètres de la même intention ; Réessayer ne crée pas un nouvel UUID ;
- `passage_cancelled` : relecture/état Annulé, actualisation des compteurs, aucune recréation automatique ; un nouveau passage exige une nouvelle action explicite ;
- 404 : fiche/passage indisponible, invalidation du contexte et retour sûr ;
- `passage_closed` : actualiser le contexte et les capacités, arrêter la tentative d'écriture ; si l'enregistrement antérieur n'a pas pu être confirmé, ne pas affirmer qu'il n'a jamais existé ;
- 422 d'identifiant incohérent : message explicite, sans nouvelle tentative silencieuse avec un autre identifiant.

**Tests :** ces enchaînements après une erreur réseau, avec vérification des identifiants envoyés, absence de POST automatique et absence de navigation tardive. Une réponse tardive ignorée pour la navigation ne doit pas empêcher la mise à jour des caches si une mutation a effectivement réussi.

**Fréquence / report :** retraits et changements de contexte occasionnels, erreurs réseau plausibles ; aucun remaniement métier requis ensuite. Précision locale à apporter avant l'implémentation, non justification d'une nouvelle décision fonctionnelle.

## Points vérifiés sans remarque

**Concurrence et ordre des verrous.** Le verrou entreprise sérialise les démarrages pour une même entreprise ; les lectures de tentative et du filet sont maintenant courantes et verrouillantes. Deux requêtes simultanées du même acteur avec le même identifiant, même événement et même apprenant sont donc sérialisées avant la recherche/création. `finish` et `cancel` prennent événement puis passage, sans revenir ensuite à la participation entreprise : sauter un verrou intermédiaire ne constitue pas un ordre inverse. Les mutations T-14 prennent d'abord le verrou exclusif de l'événement ; `updateLocation` suit événement partagé → participation entreprise. Aucun chemin inverse identifié dans ce périmètre. Les interblocages restent possibles : les trois essais et le 409 final sont prévus. Les tests de reprise doivent vérifier une seule trace d'audit, y compris après rollback, et une course Terminer/Annuler sans résurrection.

**Tentatives et occurrences.** L'unicité technique par acteur ne limite pas le nombre de rencontres d'un couple. Une autre entreprise peut réutiliser le même UUID sans collision entre acteurs. Reprise du passage d'origine, identifiant utilisé pour un autre apprenant et nouvelle rencontre confirmée sont distingués ; conserver le même `new_meeting` lors de chaque reprise réseau. Tester le même UUID simultané, les deux variantes de `new_meeting`, les champs requis/UUID invalide et la validation booléenne de `new_meeting`. Le schéma doit résoudre le cas d'alias du constat 1.

**Décision 9 et appelants existants.** Les appels de `forEvent` dans `EventService` et de `forCompany`/`forLearner` dans `EventParticipationService` sont des règles structurelles : inclure les annulés est cohérent avec la décision confirmée et les FK restrictives. Le message existant « Cet événement contient des passages : il ne peut pas être supprimé, vous pouvez l'archiver » reste vrai même si tous sont annulés.

Il existe aussi deux usages dans des projections API : `backend/app/Http/Resources/EventResource.php:24` alimente `passages` et `date_locked` ; `backend/app/Http/Controllers/EventParticipantController.php:47` alimente `passages` et `can_remove`. Les indicateurs de verrouillage/retrait doivent inclure les annulés. Aucun compteur numérique de passages rendu dans les écrans frontend actuels correspondants n'a été trouvé, ni appel statistique/export à `EventUsage`. Il ne faut donc pas affirmer que le contrat n'est utilisé que dans des services d'écriture : documenter que ces deux champs API sont des comptes historiques de protection, et employer `Passage::counted()` pour les indicateurs statistiques ou de rencontre. Ajouter aux tests de projections le cas « un passage annulé : affichage de rencontre à zéro, date verrouillée et retrait impossible ».

**Droits.** La matrice explicite rôle entreprise et permission, propriété du passage, événement courant, lecture après le jour J et écritures fermées après la date. Utiliser `passages.create` pour ce GET est un choix validé, cohérent avec les permissions disponibles ; tester son retrait. Le GET d'un annulé ne constitue pas en soi une fuite : il reste réservé au propriétaire dans le contexte autorisé et ne fournit pas d'évaluation ; il n'est pas réintroduit dans une liste ou un compteur de rencontres. Conserver les contrôles T-24 pour la projection du CV et la génération de son lien, sans chemin de fichier ni contournement par l'identifiant du passage.

**États, affichage et navigation.** Reprendre ne crée rien ; Terminer est idempotent ; Annuler est définitif et autorisé sur Évalué le jour J. La grille indisponible n'annonce plus d'autosauvegarde. Le retour liste reprend filtres/page et la présentation conservée sur l'appareil ; le rechargement n'émet qu'un GET. Les invalidations sont nommées et le dernier passage non annulé est recalculé côté serveur. Pour l'état Annulé, préciser simplement que `number` n'a pas de rang parmi les non-annulés (nullable ou masqué) et ne pas afficher le bandeau générique « déjà compté dans les statistiques ». La table d'état prévaut sur ce bandeau générique.

**Audit et tests.** La catégorie Passages existante est réutilisée ; aucune évaluation dans les trois actions de mutation ; auteur, heures et statut conservés ; pas de trace lors d'un refus ou d'une opération sans effet. Le budget de requêtes constant et les vraies lignes de passages pour T-14 sont prévus. Compléter les tests annoncés par les scénarios combinés des trois constats, le GET de chaque cas hors périmètre et la course annulation/terminaison.

## Questions au responsable technique

Aucune reconfirmation des décisions 1 à 10 n'est nécessaire. Deux précisions techniques restent à fixer dans le plan : l'association durable des tentatives absorbées au passage retourné, et le code 404 ou 409 pour l'entreprise non participante. La seconde ne change pas le droit d'accès ; elle rend son contrat déterministe.

## Vérifications exécutées et limites

Lecture documentaire, recherche de tous les appelants applicatifs de `EventUsage`, confrontation aux verrous existants et vérification de la branche/base. Aucun test applicatif, aucune requête SQL ni simulation de concurrence exécutés : les scénarios sont des exigences de vérification pour l'implémentation future. Cette contre-revue n'approuve pas un code sans ses futurs résultats de tests locaux.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation de la base `jobdating`. Seul ce rapport est créé. Aucun changement de code ou de décision, aucun commit ni push.

## Verdict

**Plan à revoir.** Quatre des cinq constats initiaux sont corrigés ; la reprise reste partielle à cause des identifiants absorbés par le filet des 10 s. Corriger ce point et les deux précisions locales avant l'implémentation, sans rouvrir les décisions fonctionnelles validées.
