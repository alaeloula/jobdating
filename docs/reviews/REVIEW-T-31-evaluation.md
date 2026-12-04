# Revue du code T-31 — Grille d'évaluation avec sauvegarde automatique

Date : 04/12/2026. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Implémentation non commitée, fichiers suivis et nouveaux fichiers examinés.

Références : plan v1.2 et décisions 1 à 14, tâche courante, entrée T-31 de PROGRESS, revues du plan, CDC et consignes `AGENTS.md` / `CLAUDE.md`. Les choix de présentation validés et l'écart documenté sur le verrou d'entreprise sont pris en compte.

## Constats

### 1. Majeur — Le contrôle du jour J précède encore des attentes de clés étrangères

**Fichiers :** `backend/app/Services/Evaluations/EvaluationService.php:213` et `:226` ; `backend/app/Services/Evaluations/RecruiterService.php:51` et `:69`.

**Défaut confirmé par deux sondes MySQL.** L'heure est prise après les verrous explicites, mais les insertions suivantes vérifient des clés étrangères et peuvent attendre d'autres lignes. Une première évaluation référence `users` par `updated_by` ; le marqueur référence aussi cet utilisateur. L'ajout d'un recruteur référence `companies`. Ces parents ne sont pas systématiquement verrouillés avant le contrôle temporel.

**Scénario reproductible :** à 23:59:59 du jour J, une transaction garde un verrou exclusif sur le compte de l'entreprise. Une autre connexion lance une première sauvegarde de commentaire, sans choix de recruteur. Elle passe le contrôle horaire puis attend sur la FK vers `users`. Franchir minuit avant de libérer le verrou : la sauvegarde réussit et crée l'évaluation. Variante : garder `companies` verrouillée et lancer `RecruiterService::create` ; l'insertion du recruteur attend après le contrôle horaire et réussit après minuit.

**Résultat local :** respectivement `200`, une évaluation créée ; `ok`, un recruteur créé, au lieu de `409 passage_closed`. Les sondes constatent l'attente effective entre les connexions via le dispositif InnoDB des tests existants. Il ne s'agit pas d'un risque déduit seulement de l'ordre SQL.

**Impact :** écritures d'entreprise hors période autorisée, contrairement à la décision 6, RG-EVA-05 et au contrat de contrôle après la dernière attente.

**Correction minimale :** acquérir les verrous nécessaires sur les parents des FK avant de prendre l'heure, dans un ordre compatible avec entreprise → compte de T-11. Couvrir les chemins sans choix de recruteur et l'ajout d'un recruteur. Une autre solution doit recontrôler l'heure après les dernières attentes et annuler intégralement la transaction en cas de fermeture. Ajouter les deux scénarios à la suite de concurrence, avec absence de marqueur et d'audit sur refus.

**Fréquence / report :** rare, car nécessite une attente au changement de jour, mais touche une autorisation serveur et les services réutilisés ensuite ; à corriger dans T-31, pas à reporter comme détail sans impact.

### 2. Majeur — Une 422 pendant la finalisation est considérée comme une sauvegarde réussie

**Fichiers :** `frontend/src/companies/useEvaluationAutosave.ts:132`, `:228` et `:233` ; appelant `frontend/src/pages/CompanyInterviewPage.tsx:280`.

**Défaut confirmé par sonde du hook.** La branche 422 retire la requête en vol, restaure la rubrique refusée et appelle `pump()`. La barrière `flush()` ne considère comme échecs que la fermeture et un délai de nouvelle tentative. Si la file est alors vide, elle résout `true`, même si une rubrique vient d'être refusée. Si des rubriques valides repartent, leur succès peut aussi masquer le refus initial.

**Scénario :** sélectionner une étiquette qui vient d'être désactivée, puis cliquer sur Terminer avant la réponse du PATCH. Le serveur répond 422 sur `strength_ids`. La sonde obtient `flush() === true` au lieu de `false`. L'appelant exécute alors `write('finish', p)` : l'entretien peut être terminé malgré le choix refusé.

**Impact :** la décision 12 n'est pas respectée ; l'utilisateur quitte la grille avant de traiter l'erreur et l'évaluation devient en lecture seule dans T-31.

**Correction minimale :** mémoriser et notifier les refus pendant une finalisation, pour faire échouer cette barrière même si les autres rubriques sont ensuite enregistrées. Rendre la grille modifiable et laisser le message ciblé. Ajouter un test d'écran avec PATCH différé → clic Terminer → réponse 422, vérifiant qu'aucun POST `/finish` ne part, ainsi qu'une variante multi-rubriques.

**Fréquence / report :** scénario normal en cas de référentiel modifié pendant l'entretien ; affecte aussi les futures modifications d'évaluation. Non reportable.

### 3. Majeur — La relecture après une 422 ne rétablit pas l'état actuel du serveur dans la grille

**Fichiers :** `frontend/src/companies/useEvaluationAutosave.ts:46`, `:52` et `:140` ; `frontend/src/pages/CompanyInterviewPage.tsx:231`.

**Défaut confirmé par sonde du hook.** La rubrique refusée revient à `server.current`, qui contient seulement l'état initial ou la dernière réponse de sauvegarde reçue par ce hook. `onRejected` relit bien le passage, mais les nouvelles props `initial` ne sont jamais intégrées au hook. La relecture ne corrige donc pas cette ancienne copie.

**Scénario :** le client a reçu le point fort 11. Une autre session remplace ce choix par 12. Le premier client envoie un choix 99 désormais refusé ; la relecture du passage renvoie bien 12. Après la 422 et le nouveau rendu avec cette évaluation, la sonde constate encore `strength_ids === [11]`, au lieu de `[12]`, sans nouvelle saisie locale.

**Impact :** la grille peut afficher « modifications sauvegardées » avec une valeur différente de l'état relu. Le prochain changement de cette rubrique, envoyée comme ensemble complet, peut écraser le choix de l'autre session à partir de cette base périmée.

**Correction minimale :** transmettre au hook le résultat de la relecture et actualiser sa copie serveur. Réconcilier les rubriques refusées/non modifiées avec cette réponse en conservant les versions locales plus récentes et les changements en attente. Ne pas remplacer aveuglément toute la grille à chaque changement de props. Tester une 422 avec un état relu différent, puis une saisie plus récente pendant cette relecture.

**Fréquence / report :** nécessite deux sessions ou une modification entre-temps, cas explicitement prévu dans le plan ; concerne les sauvegardes de T-32. Non reportable.

### 4. Majeur — Une étiquette envoyée dans les deux rubriques contourne la validation de type

**Fichier :** `backend/app/Services/Evaluations/EvaluationService.php:187`, en particulier `:190`.

**Défaut confirmé par appel HTTP de test.** `$addedTags` est indexé seulement par identifiant. La seconde boucle (`improvement_ids`) remplace l'entrée issue de `strength_ids` pour un même identifiant. Le type n'est alors vérifié que pour la seconde rubrique.

**Scénario :** sur une évaluation vide, prendre l'identifiant N d'une étiquette active « à améliorer » et envoyer un UUID neuf avec `{"strength_ids":[N],"improvement_ids":[N]}`. Réponse obtenue : **200**, `strengths: []`, `improvements: [N]`, au lieu d'une 422 sur `strength_ids`. Le pivot ne conserve qu'une association, tandis que l'état `$after` et le journal décrivent aussi un point fort.

**Impact :** acceptation d'une entrée de mauvais type, accusé de sauvegarde ne correspondant pas aux rubriques demandées et incohérence entre état métier et audit.

**Correction minimale :** dédupliquer seulement les identifiants à verrouiller, puis contrôler chaque paire rubrique/identifiant contre les lignes verrouillées, ou refuser explicitement l'intersection des deux ensembles. La transaction entière doit rester sans effet sur refus. Ajouter un test vérifiant 422, aucune évaluation/pivot, aucun marqueur et aucun audit.

**Fréquence / report :** peu probable avec les options du client actuel, reproductible par requête directe autorisée ; ce n'est pas une hypothèse de concurrence. Le contrat de validation et l'audit sont réutilisés ensuite : à corriger ici.

### 5. Majeur — Confirmer l'annulation désactive la protection de départ avant son succès

**Fichier :** `frontend/src/pages/CompanyInterviewPage.tsx:411`, avec le prédicat de blocage `:239`.

**Défaut établi par le code, sans sonde d'écran dédiée :** le bouton Confirmer met `leaving` à vrai avant d'envoyer l'annulation. Le blocage du routeur teste ce drapeau ; il est donc désactivé pendant toute l'attente réseau. Le bouton Apprenants et les liens du menu restent utilisables. La procédure `write` possède déjà sa propre levée du blocage après succès (`:62`).

**Scénario reproductible :** une sauvegarde reste en attente ; confirmer l'annulation en retardant sa réponse, puis cliquer Apprenants ou un lien du menu. Le départ est autorisé sans la confirmation des choix non sauvegardés. Si l'annulation est ensuite refusée ou n'atteint pas le serveur, le passage reste « À évaluer » et les choix locaux peuvent être perdus au démontage.

**Impact :** perte possible de saisie et absence de retour sur l'annulation, alors que le prompt impose de lever le blocage après une annulation réussie.

**Correction minimale :** conserver la protection pendant l'appel et lever le blocage seulement dans le chemin de succès déjà présent dans `write`. Tester une annulation différée puis un départ par bouton/menu/retour ; sur refus, l'écran et les choix doivent rester disponibles, sur succès le retour automatique doit fonctionner sans confirmation supplémentaire.

**Fréquence / report :** possible avec une requête lente ou en échec ; affecte le mécanisme commun de départ. À corriger ici.

### 6. Mineur — La confirmation de départ ne contient pas le focus clavier

**Fichier :** `frontend/src/pages/CompanyInterviewPage.tsx:449`.

**Constat statique confirmé :** la fenêtre déclare `aria-modal="true"` et place le focus sur Rester, mais ne contient ni piège de focus, ni mise à l'écart du fond, ni restauration explicite du focus. `aria-modal` ne rend pas les boutons derrière la fenêtre inaccessibles au clavier.

**Scénario :** ouvrir la confirmation avec une sauvegarde en attente, puis continuer Tab depuis Rester, ou Maj+Tab depuis Quitter. Le parcours peut atteindre les commandes de la page ou du menu derrière la fenêtre ; Échap ne traite pas cette confirmation non plus.

**Impact :** contexte modal annoncé différent du fonctionnement clavier et possibilité d'agir sur le fond pendant la confirmation. Aucun parcours dans un vrai navigateur n'a été exécuté pour cette remarque.

**Correction minimale :** appliquer le mécanisme modal déjà employé dans le projet : focus contenu, fond inerte, Échap équivalent à Rester et focus rendu au déclencheur. Tester Tab/Maj+Tab, Échap et le retour du focus.

**Fréquence / report :** usage clavier courant, sans dépendance à une course rare ; à traiter avec ce composant avant sa réutilisation.

### 7. Mineur — Les boutons annoncés comme radios n'ont pas le comportement clavier d'un groupe radio

**Fichier :** `frontend/src/companies/EvaluationGrid.tsx:395` et `:433`.

**Constat statique confirmé :** `RecruiterOption` ajoute `role="radio"` et `aria-checked` à un bouton, sans navigation par flèches ni gestion du point d'entrée de tabulation. Tous les boutons restent dans l'ordre Tab ; le bouton Ajouter est aussi placé dans le `radiogroup`.

**Scénario :** activer la demande complémentaire, focaliser un recruteur et appuyer sur une flèche pour changer de choix. Rien ne change, alors que le contrôle est annoncé comme un groupe radio. Tab parcourt chaque option séparément.

**Impact :** fonctionnement incohérent pour les utilisateurs clavier/lecteur d'écran ; l'activation par Tab puis Espace reste possible. Vérification par lecture du code, sans recette avec lecteur d'écran.

**Correction minimale :** utiliser des radios natives de même nom, stylées comme actuellement, ou implémenter complètement le clavier et la tabulation du groupe. Placer Ajouter hors du groupe. Ajouter un test avec flèches et Espace.

**Fréquence / report :** usage clavier normal ; pas un cas rare sans impact sur les écrans futurs reprenant la rubrique.

### 8. Mineur — Le code d'erreur `save_id_conflict` prévu au contrat n'est pas émis

**Fichier :** `backend/app/Services/Evaluations/EvaluationService.php:127`.

**Écart confirmé par lecture du chemin d'erreur :** le conflit lève une `ValidationException` avec `errors.save_id`, sans champ `code: save_id_conflict`. Le plan §2.2 et PROGRESS nomment pourtant ce code.

**Scénario :** réutiliser le même UUID sur un autre passage autorisé ou avec un contenu différent : réponse 422 avec erreur de champ, mais pas le code annoncé. Le client actuel traite `errors.save_id`, donc sa récupération reste possible ; un consommateur suivant le contrat par code ne reconnaîtrait pas ce cas.

**Correction minimale :** compléter la réponse de conflit avec le code convenu, en conservant l'erreur de champ, et l'asserter dans le test existant de réutilisation d'identifiant.

**Fréquence / report :** rare avec des UUID correctement gérés ; aucun dysfonctionnement du client actuel démontré pour ce seul écart. Correction mineure, mais à aligner avant de réutiliser ce contrat dans les tâches suivantes.

## Points vérifiés sans autre remarque

- **Droits et confidentialité :** routes sous rôle entreprise, permissions côté serveur, entreprise déduite du compte, passage limité à son entreprise et à l'événement courant. Les tests de périmètre, autres rôles, permission retirée et recruteur étranger réussissent. Projections explicites ; aucune nouvelle route apprenant ne sert l'évaluation ou les coordonnées des recruteurs.
- **Renvois :** marqueur contrôlé avant création, passage et empreinte canonique comparés, renvoi identique sans réapplication ni audit, marqueur même pour une sauvegarde sans changement. Le conflit reçoit bien une 422 sur `errors.save_id`, sous la réserve de contrat du constat 8.
- **Effets automatiques :** opportunités implicitement vidées si suite retirée/Non retenu ; recruteur effacé si demande désactivée ; effacement explicite nul accepté. Valeurs désactivées conservables et retirables, nouveaux ajouts refusés. Réserve sur la validation commune des deux types d'étiquettes : constat 4.
- **Verrou d'entreprise avancé :** l'écart documenté est justifié pour le choix d'un recruteur. `companies` est pris avant les écritures qui peuvent verrouiller le compte par FK, conformément à entreprise → utilisateur dans T-11 ; la préférence est relue sous verrou et modifiée seulement sur choix explicite actif. Aucun nouveau cycle direct n'a été identifié avec les chemins T-30/T-02/T-11 examinés. Cela ne couvre pas les attentes implicites du constat 1.
- **Référentiels :** `EvaluationTagUsage` compte les pivots réels, passages annulés compris. L'association prend un verrou partagé ; changement de type exclusif et ordre par identifiant dans `reorder`, avec trois tentatives. Les tests croisés de type et de réordonnancement réussissent.
- **File :** une requête en vol, contenu/UUID figés, changements suivants regroupés par rubrique, reprises avec même contenu et même UUID ; garde contre les saisies plus récentes. Nettoyage des délais au démontage et réponses ignorées après démontage. Les refus 422 doivent encore être corrigés selon les constats 2 et 3.
- **Routage :** routeur de données créé hors rendu avec route `*` vers les routes descendantes ; tests d'entretien migrés. Les 288 tests frontend, gardes et redirections existantes compris, réussissent. Protection interne et `beforeunload` présents ; départ après succès exempté, sous la réserve du constat 5 concernant l'annulation encore en cours. Cela ne remplace pas une recette de rechargement réel.
- **Présentation :** structure CV/grille en parallèle sur grand écran, largeur bornée et mémorisée, séparateur nommé et réglable par flèches, bascule mobile et menu replié présents. Groupes nommés, boutons à état, interrupteur et indicateur de sauvegarde présents. Les tests JSDOM ne prouvent pas l'absence de débordement à 375 px ni le rendu d'un vrai PDF : la recette de PROGRESS est une preuve communiquée par l'implémenteur, pas une recette reproduite ici.

## Portée des tests et lacunes de couverture

Les 12 tests de concurrence utilisent deux connexions et vérifient une attente réelle via `performance_schema.data_lock_waits` ; ce ne sont pas de simples appels successifs. Ils couvrent utilement les chemins explicitement organisés, sans prouver l'absence de tous les cycles.

Le test de renommage (`EvaluationConcurrencyTest.php:311`) termine les écritures du parent avant de libérer l'enfant. Il peut encore réussir si l'enfant attend seulement sur la FK utilisateur, même sans le verrou d'entreprise avancé : il ne démontre pas à lui seul l'intérêt de cet ordre dans une course croisée. Les cas deux recruteurs choisis sur deux passages, identifiant identique sur deux passages simultanés, désactivation concurrente et ajout recruteur/préférence annoncés au plan ne sont pas tous présents dans ces 12 tests.

Le test frontend « 422 ciblé » (`evaluation.test.tsx:220`) refuse un seul champ puis effectue un autre choix : il ne vérifie pas le renvoi des champs valides du même PATCH refusé. Le test « sauvegarde impossible » couvre le réseau, pas une 422 pendant Terminer. Le test de valeur désactivée (`:165`) vérifie l'affichage, sans effectuer le retrait annoncé. Le test des libellés fixes backend (`EvaluationTest.php:477`) ne compare pas les textes frontend/backend. Les résultats verts ne suffisent donc pas à établir ces garanties du plan ; compléter les cas lors des corrections, avec assertions sur contenu, absence d'effets et ordre des appels.

## Tests locaux exécutés

Toutes les commandes backend ont été exécutées successivement avec `APP_ENV=testing`, `DB_DATABASE=jobdating_test` et `DB_URL=` explicitement transmis à Docker. Le disque local est simulé par `Tests\TestCase`.

| Contrôle | Résultat observé |
| --- | --- |
| `docker compose run --rm -T -e APP_ENV=testing -e DB_DATABASE=jobdating_test -e DB_URL= php php artisan test tests/Feature/Evaluations tests/Feature/Passages tests/Feature/Referentials` | **119 réussis, 724 assertions**, 482,36 s, code 0 ; dont 24 tests fonctionnels et 12 tests de concurrence d'évaluation. |
| `docker compose run --rm -T -e APP_ENV=testing -e DB_DATABASE=jobdating_test -e DB_URL= php php artisan test --exclude-group=lent` | **773 réussis, 4 181 assertions**, 394,24 s, code 0 ; trois avertissements de métadonnées PHPUnit dépréciées dans les tests d'import CV, sans échec. |
| `php vendor/bin/phpstan analyse --no-progress` | Résultat incomplet : un processus a atteint la limite mémoire locale de 128 Mo. |
| Même analyse avec `--memory-limit=512M` | **Aucune erreur**, code 0. Aucun changement de configuration du dépôt. |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies src/layout` | **95 tests réussis**, 7 fichiers, 20,76 s. |
| `npx vitest run` | **288 tests réussis**, 23 fichiers, 52,81 s ; extension du contrôle pour les régressions de routage. |
| `npm run build` | Réussi, TypeScript et Vite, 244 modules ; avertissement de taille des paquets, sans échec. |
| `git diff --check` | Réussi ; avertissements LF/CRLF sur des fichiers modifiés. |

**Sondes supplémentaires, hors dépôt :**

- `%TEMP%\jd31-autosave-review.cjs` : charge les sources réelles du hook et de son API, retire les types et adapte les imports pour le chargement Node, avec React/JSDOM et transport simulé. **Deux écarts reproduits** : finalisation à `true` après refus, ancienne valeur conservée après relecture. Code de sortie 0 signifie que les observations du défaut sont confirmées, pas que le comportement requis est satisfait.
- `%TEMP%\jd31-review-probes\ReviewEvaluationProbeTest.php` et `ReviewEvaluationConcurrencyProbeTest.php`, montés en lecture seule dans `/review` : réutilisent les fixtures fictives et les outils de concurrence existants, filtre `test_review_`. **3 tests en échec sur 3, 7 assertions, 44,698 s**, code 1 : attente `companies` jusqu'à minuit, attente `users` jusqu'à minuit, même étiquette dans les deux rubriques. Les échecs portent bien sur les statuts attendus, et non sur une erreur de montage des tests. Aucun fichier de test du dépôt modifié.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert. Aucune requête ni migration dans `jobdating`. Exclusions respectées. Pas de recette visuelle dans un navigateur ni de lecteur d'écran. Seul ce rapport est ajouté ; aucun fichier de code modifié, aucun commit ni push.

## Verdict

**À reprendre.** Les suites livrées réussissent sur le périmètre contrôlé, mais les sondes supplémentaires reproduisent des défauts de fermeture au jour J, de finalisation après refus, de réconciliation et de validation des étiquettes. La protection de départ est aussi levée trop tôt pendant l'annulation. Corriger ces cinq points majeurs et compléter les tests avant fusion ; traiter aussi les remarques d'accessibilité et l'écart de contrat mineur.
