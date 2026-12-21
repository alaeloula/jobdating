# Contre-revue du code T-31 — Grille d'évaluation avec sauvegarde automatique

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Changements non commités, fichiers suivis et nouveaux fichiers compris.

Contre-revue selon le prompt, `AGENTS.md`, `CLAUDE.md`, le plan v1.2, la première revue et les corrections décrites dans PROGRESS. Les décisions 1 à 14 restent acquises. Aucun fichier de code modifié.

## Suivi des huit constats

| Constat initial | État | Preuve dans le code corrigé et les tests |
| --- | --- | --- |
| 1 — Jour J contrôlé avant des attentes de FK | **Corrigé** | `EvaluationService.php:145` et `:150` : entreprise puis compte verrouillés avant l'heure prise `:226`, y compris sans choix de recruteur. `RecruiterService.php:53` et `:54` : mêmes parents verrouillés avant `isOpen`. Tests de concurrence `test_minuit_pendant_l_attente_du_compte_rien_ecrit` et `test_minuit_pendant_l_attente_de_la_fiche_entreprise_pour_un_recruteur` réussis. |
| 2 — Une 422 pendant Terminer est considérée comme un succès | **Corrigé** | `useEvaluationAutosave.ts:135` incrémente le compteur de refus ; `flush`, `:233`/`:239`, détecte son changement. Test d'écran `evaluation.test.tsx:318` : aucune finalisation sur refus et grille rendue modifiable. Sonde du hook : `flush()` renvoie bien `false`. |
| 3 — Relecture après 422 non reprise dans la grille | **Partiellement corrigé** | `CompanyInterviewPage.tsx:234` relie les nouvelles données à `reconcile`, `useEvaluationAutosave.ts:255`. L'état relu remplace les champs libres et les champs occupés sont préservés. Le test `evaluation.test.tsx:265` couvre la reprise simple, mais une relecture ancienne peut encore écraser un choix plus récent déjà confirmé : nouveau constat 1. |
| 4 — Même étiquette dans les deux rubriques acceptée | **Corrigé** | `EvaluationService.php:195` refuse l'intersection ; `:199` conserve chaque paire rubrique/étiquette et ne déduplique que les lignes à verrouiller. `EvaluationTest.php:300` vérifie le refus sans évaluation, pivot, marqueur ni audit. |
| 5 — Blocage de départ levé avant le succès de l'annulation | **Corrigé** | `CompanyInterviewPage.tsx:413` appelle l'annulation sans lever le blocage ; le chemin de succès de `write` garde cette responsabilité. `evaluation.test.tsx:331` maintient le blocage pendant une annulation lente puis vérifie le retour après succès. |
| 6 — Confirmation sans gestion du focus modal | **Corrigé** | Pour la fenêtre isolée, `LeaveDialog`, `CompanyInterviewPage.tsx:460`, utilise un portail, rend les autres enfants du body inertes, contient Tab/Maj+Tab, traite Échap et restitue le focus. `evaluation.test.tsx:347` vérifie ces points. Réserve d'intégration avec une autre couche modale : nouveau constat 2. |
| 7 — Faux radios des recruteurs | **Corrigé** | `EvaluationGrid.tsx:395` : fieldset et légende ; `:445` : radios natifs de même nom, Ajouter placé hors du groupe. Le fieldset externe désactivé s'applique aussi aux radios. Test `evaluation.test.tsx:401` complété sur leur nature, leur nom commun et la position d'Ajouter. |
| 8 — Code `save_id_conflict` absent | **Corrigé** | `SaveConflictException.php:21` émet code et erreur de champ ; appel dans `EvaluationService.php:127`. `EvaluationTest.php:352` vérifie le code pour autre passage et autre contenu, avec absence d'effets supplémentaires. |

## Nouveaux constats

### 1. Majeur — Une relecture ancienne écrase un choix sauvegardé depuis son lancement

**Fichiers :** `frontend/src/companies/useEvaluationAutosave.ts:258` et `:263` ; raccord dans `frontend/src/pages/CompanyInterviewPage.tsx:234`.

**Défaut confirmé par sonde du hook puis test de l'écran réel avec transport simulé.** `reconcile` protège seulement les rubriques encore en attente, en vol ou en cours de frappe au moment où le GET arrive. Il ne connaît pas les versions locales au lancement de ce GET. Une fois le PATCH plus récent confirmé, la rubrique n'est plus occupée et la réponse ancienne remplace sa valeur, ainsi que la copie `server.current`.

**Scénario reproductible :**

1. Une 422 déclenche la relecture du passage ; sa réponse est retardée. Elle contient le niveau d'adéquation 2, choisi entre-temps par une autre session, différent du premier chargement de la page.
2. Avant cette réponse, l'utilisateur choisit le niveau 3. Le PATCH est confirmé ; la grille affiche 3 et « modifications sauvegardées ».
3. Libérer l'ancienne réponse GET contenant 2 : le bouton du niveau 2 devient sélectionné, celui du niveau 3 ne l'est plus. Aucun nouveau PATCH n'enregistre ce retour à 2.

Le test isolé vérifie d'abord que le niveau 3 est sélectionné après son accusé de sauvegarde, attend effectivement le traitement du GET retardé, puis échoue sur la conservation du niveau 3. Le serveur simulé n'a reçu aucune nouvelle écriture qui justifierait ce remplacement.

**Impact :** grille et récapitulatif faux malgré l'indication de sauvegarde. Pour les rubriques envoyées comme ensembles complets, le choix suivant peut aussi réécrire une base périmée et perdre des éléments sauvegardés.

**Correction minimale :** associer à chaque relecture une génération ou un instantané des versions de rubriques au lancement. Ne pas appliquer ses valeurs aux rubriques modifiées depuis, même si elles ont déjà été confirmées ; protéger aussi la copie serveur du hook. Une sérialisation ou une annulation fiable des relectures devenues anciennes est une autre solution. Conserver les mises à jour légitimes des champs sans saisie locale. Ajouter le test GET retardé → nouveau PATCH confirmé → ancien GET reçu, pour un niveau et un ensemble ; le seul indicateur « requête en vol » ne suffit pas.

**Fréquence / report :** course réseau réaliste après un refus, dans un usage à plusieurs sessions déjà prévu. Affecte la sauvegarde et sa réutilisation par T-32 ; non reportable comme anomalie rare sans impact.

### 2. Mineur — La nouvelle confirmation ne participe pas à la pile des couches modales

**Fichiers :** `frontend/src/pages/CompanyInterviewPage.tsx:474`, `frontend/src/lib/modalLayers.ts:30`, `frontend/src/cv/CvViewer.tsx:190`.

**Défaut confirmé avec une couche inférieure simulée utilisant le mécanisme réel du projet.** `LeaveDialog` installe son propre gestionnaire Échap sans `pushLayer`/`onLayerEscape` et sans vérifier `defaultPrevented`. Le plein écran du CV reste donc la couche supérieure connue de la pile, même quand la confirmation de départ est affichée au-dessus.

**Scénario :** avec des choix non confirmés et le CV en plein écran, utiliser le retour navigateur pour ouvrir la confirmation. Échap doit seulement annuler ce départ. Le gestionnaire de la couche CV peut pourtant fermer le plein écran, puis celui de `LeaveDialog` ferme également la confirmation. La sonde reproduit les deux fermetures en enregistrant avant l'ouverture une couche inférieure identique au protocole du CV ; elle n'ouvre aucun CV réel.

**Impact :** Échap ferme deux couches au lieu d'une et perturbe le contexte/focus du CV. La gestion du focus de la fenêtre seule reste corrigée ; aucune perte d'évaluation n'est démontrée pour ce constat.

**Correction minimale :** inscrire la confirmation dans `modalLayers`, utiliser `onLayerEscape`, retirer cette couche au nettoyage et conserver les protections de focus/inert existantes. Ajouter une vérification avec plein écran fictif + confirmation : le premier Échap garde le CV ouvert ; le suivant ferme le CV.

**Fréquence / report :** moins fréquent, car nécessite les deux couches et un départ par historique, mais concerne leur cohabitation normale sur cet écran et sa réutilisation. À corriger avec l'intégration modale ; ne pas le qualifier de défaut du stockage des évaluations.

## Points vérifiés sans autre remarque

**Ordre des verrous.** Les sauvegardes prennent événement partagé → passage exclusif → marqueur → entreprise partagée ou exclusive → compte partagé → évaluation → référentiels/recruteur. Les créations de recruteurs prennent événement partagé → participation exclusive → entreprise partagée → compte partagé. L'ordre entreprise → compte est compatible avec T-11 ; les retraits T-14 prennent l'événement exclusif avant les participants et T-30 ne demande pas ensuite les verrous d'évaluation. Aucun nouveau cycle direct n'est identifié sur les chemins examinés. Les tests à minuit, au renommage et aux choix de recruteurs restent nécessaires : cette lecture ne prouve pas l'absence universelle d'interblocage.

**Transactions et périmètre.** Validation, évaluation, associations, marqueur et journal restent atomiques. Le refus d'un conflit est avant toute création. Rôle/permission et périmètre de l'entreprise restent appliqués côté serveur ; les nouvelles corrections ne créent pas de route apprenant exposant l'évaluation. Les libellés et effacements automatiques restent couverts par les tests.

**Finalisation et annulation.** Le refus pendant `flush` est désormais distingué de la vidange réussie. L'annulation lente ne désactive plus préventivement la protection. Les départs automatiques réussis restent possibles. La fenêtre seule contient le focus et restaure l'état inerte antérieur ; la réserve concerne sa coordination avec les autres couches.

**Radios.** Radios natifs, groupe nommé et désactivation héritée du fieldset sont cohérents. Le contrôle n'a plus à réimplémenter les flèches des radios natifs. Aucun lecteur d'écran ni navigateur réel n'a été utilisé ici pour valider leur rendu.

## Qualité des tests ajoutés

Les tests de finalisation 422, annulation lente, fenêtre au clavier, requête refusée multi-rubriques et retrait d'une valeur désactivée vérifient maintenant les comportements qui manquaient. Le refus d'une intersection et la validation de chaque paire d'étiquette sont deux protections complémentaires : qu'une seule suppression ne fasse pas échouer un test n'est pas en soi une lacune si l'autre maintient le contrat.

En revanche, le test `evaluation.test.tsx:265`, annoncé « sans écraser une saisie plus récente », ne saisit rien pendant la relecture. Il vérifie bien que `reconcile` est appelé, mais réussirait avec une réconciliation qui remplacerait tous les champs. Les sondes supplémentaires distinguent la protection d'une requête encore en vol de celle d'une sauvegarde terminée pendant un GET.

Les tests de libellés frontend comparent maintenant les textes à une référence fixe, mais le test serveur ne vérifie toujours pas tous les textes des critères et niveaux. Ce ne sont pas des tests de concordance automatiquement reliés entre les deux implémentations ; les valeurs présentes concordent à la lecture.

**UUID identique sur deux passages concurrents.** J'ai tenté une sauvegarde sur P1 dans une transaction ouverte, puis une sauvegarde du même UUID/contenu sur P2 dans l'enfant, avec le même dispositif InnoDB. Comme indiqué dans PROGRESS, l'attente n'a pas été observée : l'outil a tué l'enfant, sans résultat métier disponible. Une seconde exécution diagnostique donne la même limite. Aucun succès ni refus concurrent ne peut être déduit de ces essais.

La justification est donc **crédible pour expliquer la difficulté du harnais**, mais **insuffisante pour qualifier le scénario de couvert**. L'unicité, la relecture après collision et les tests séquentiels constituent des protections cohérentes ; je ne transforme pas ce manque de preuve en bug backend confirmé. Conserver cette limite explicitement et prévoir une autre synchronisation ou un observateur adapté avant de considérer cette garantie de concurrence comme entièrement testée.

## Contrôles locaux

Les suites backend sont exécutées une par une sur **`jobdating_test`**, avec `APP_ENV=testing`, `DB_DATABASE=jobdating_test`, `DB_URL=` explicitement transmis à Docker. `Tests\TestCase` simule le disque local.

| Commande / contrôle | Résultat |
| --- | --- |
| `docker compose run --rm -T -e APP_ENV=testing -e DB_DATABASE=jobdating_test -e DB_URL= php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Referentials` | **124 tests réussis, 750 assertions**, 469,73 s, code 0 ; dont 26 tests fonctionnels et 15 tests de concurrence d'évaluation. |
| Suite backend rapide `php artisan test --exclude-group=lent`, avec les mêmes variables Docker | **775 tests réussis, 4 194 assertions**, 352,54 s, code 0 ; trois avertissements de métadonnées PHPUnit dépréciées dans les tests d'import CV, sans échec. |
| `php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | **Aucune erreur**, code 0. |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies src/layout` | **101 tests réussis**, 7 fichiers, 16,26 s. |
| `npm run build` | Réussi, TypeScript/Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `git diff --check` | Réussi ; avertissements LF/CRLF. |

**Sondes hors dépôt :**

- `%TEMP%\jd31-counter-autosave.cjs` : sources réelles du hook et de l'API, types retirés et imports adaptés au chargement Node, transport simulé. Finalisation 422 à `false`, relecture simple et protection du champ en vol vérifiées ; remplacement par une ancienne relecture après confirmation reproduit. Code 0 indique que ces observations sont confirmées, pas que le défaut est absent.
- `%TEMP%\jd31-counter-frontend\counter.test.tsx`, configuration temporaire reprenant celle du projet : copie du harnais existant avec imports dirigés vers les fichiers réels du dépôt et deux scénarios ajoutés. Exécution finale avec filtre `counter ` : **2 tests en échec, 20 ignorés**, 3,30 s, code 1. Échecs sur le niveau récent non conservé après traitement effectif du GET, puis sur la fermeture indue de la couche inférieure. Aucun fichier de test du dépôt modifié. La première tentative de la sonde GET, dont l'assertion était trop précoce, passait ; elle a été corrigée pour attendre le traitement de la réponse.
- `%TEMP%\jd31-counter-probes`, monté en lecture seule dans `/review`, PHPUnit avec filtre `test_review_` et les variables de test explicites : **3 anciennes sondes réussies**, confirmant 409 et aucune création après les attentes sur entreprise/compte, puis 422 pour l'étiquette commune. La commande contient aussi l'essai d'UUID sur P1/P2 : bilan **4 tests, 9 assertions, 1 échec de synchronisation**, 73,588 s, code 1. Cet échec est « L'opération concurrente n'a jamais attendu un verrou du parent », sans résultat métier de l'enfant ; ce n'est pas une régression fonctionnelle établie. Reprise diagnostique de ce seul essai : **1 test, 2 assertions, même échec**, 41,337 s, code 1. Aucune autre suite backend ne tournait pendant ces sondes.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Exclusions respectées. Pas de recette visuelle à 375 px ni de lecture de vrai PDF. Seul ce rapport est ajouté ; aucun code modifié, aucun commit ni push.

## Verdict

**À reprendre.** Les corrections traitent les défauts backend et la finalisation signalés initialement. La relecture reste partielle : une réponse ancienne peut remplacer un choix plus récent déjà sauvegardé. Corriger cette course et son test de régression ; intégrer aussi la confirmation à la pile modale existante.
