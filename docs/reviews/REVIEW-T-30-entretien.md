# Revue du code T-30 — Démarrer et terminer un entretien

Date : 03/12/2026. Branche : `feature/T-30-entretien`. Base : `develop`, `d48dff77a141dff827f24665e35e2cc86314f599`. Changements non commités.

## Références et périmètre

Revue de `git diff develop` et des fichiers non suivis T-30, selon le prompt, `AGENTS.md`, `CLAUDE.md`, le plan **v1.3**, `CURRENT_TASK.md`, l'entrée T-30 de `PROGRESS` et les trois revues du plan. Décisions 1 à 10 confirmées ; comparaison avec ENT-03/04 et les règles de passages, de confidentialité et de comptage. Backend : schéma, modèles, services de passages, routes, projections liste/fiche, journal et intégration T-14. Frontend : démarrage, fiche/fenêtre, écran d'entretien, badges, navigation et tests.

Seul ce rapport est ajouté. Les scripts et fixtures de vérification complémentaires sont temporaires et hors dépôt.

## Constats

### 1. Mineur — Démarrer reste actif sur une fiche devenue indisponible

**Fichier :** `frontend/src/companies/InterviewAction.tsx:85`, `:87` et `:170` ; traitement 404 à la ligne 64.

**Bug confirmé.** `canStart` et `last` sont tirés de `sheet.data` sans tenir compte de l'erreur de relecture. TanStack Query conserve les anciennes données après cette erreur. La fiche principale masque bien ces données en cas de 404, mais sa barre d'action continue d'utiliser l'ancien `can_start = true`.

**Reproduction :** sur la fiche mobile d'un apprenant autorisé à démarrer, faire retourner 404 au POST de démarrage puis au GET de fiche invalidé (apprenant retiré entre fiche et clic). Le contenu affiche « Fiche indisponible » mais Démarrer reste actif. Un contrôle local avec le véritable composant confirme simultanément `queryStatus = error`, fiche indisponible visible et bouton encore activé.

**Impact :** l'interface invite à relancer une opération sur un apprenant indisponible au lieu d'offrir la sortie sûre prévue au §3.4. Le serveur continue de refuser : aucun contournement d'autorisation constaté. Avec un dernier passage conservé dans le cache, les actions correspondantes peuvent également rester présentées à partir de données périmées.

**Correctif minimal :** ne pas rendre les actions de la fiche à partir des anciennes données après une erreur de périmètre ; désactiver/masquer le démarrage et proposer le retour à la liste. Couvrir aussi le cas de relecture en erreur générale pour ne pas présenter une autorisation périmée comme actuelle.

**Test :** compléter le test « 404 au démarrage » de `interview.test.tsx`, qui ne vérifie actuellement que le message : attendre la relecture 404, vérifier l'absence d'action activée et le retour vers la liste. Ce test passe aujourd'hui malgré le défaut.

**Fréquence / report :** occasionnel, après retrait ou changement de périmètre pendant une consultation ; aucun impact structurel sur les tâches suivantes. Report possible si accepté, mais correction locale souhaitable avant fusion.

### 2. Mineur — Après une mutation incertaine, la relecture est annoncée trop tôt

**Fichier :** `frontend/src/pages/CompanyInterviewPage.tsx:60` à `:68`.

**Bug confirmé.** Après une erreur de Terminer/Annuler, l'invalidation du passage est lancée sans attente. Le message affirme immédiatement que l'état « a été relu » et le `finally` réactive les commandes pendant que le GET est encore en cours. L'écran peut donc afficher son ancien état tout en le présentant comme vérifié.

**Reproduction :** Terminer renvoie 503 ou une erreur réseau ; conserver le GET de relecture en attente. Contrôle avec le véritable composant : requête en `fetchStatus = fetching`, bouton Terminer activé, message « L'état affiché a été relu » déjà visible. En résolvant ensuite le GET avec `status = evalue`, l'écran passe correctement à Entretien terminé : c'est bien la période de récupération qui est incorrecte.

**Impact :** information trompeuse et nouvel envoi possible avant connaissance du résultat précédent. L'idempotence backend limite les conséquences des demandes répétées, mais l'utilisateur doit pouvoir distinguer relecture en cours, réussie ou échouée.

**Correctif minimal :** garder un état de récupération et les commandes désactivées jusqu'à la fin de la relecture ; annoncer « Vérification en cours », puis choisir le message selon le résultat réel. En cas d'échec de lecture, conserver un état incertain avec Réessayer, sans prétendre avoir confirmé l'état.

**Test :** différer explicitement la réponse du GET après l'erreur de mutation ; vérifier le message et les boutons avant puis après sa résolution, et la branche où le GET échoue. Le test existant résout immédiatement la relecture et ne détecte pas cette fenêtre.

**Fréquence / report :** possible dès qu'une récupération réseau est lente ; fréquence réelle inconnue. Pas de remaniement des tâches suivantes ; report possible si accepté, correction locale recommandée.

### 3. Mineur — Un test préexistant dépend d'une adresse aléatoire

**Fichier :** `backend/tests/Feature/Accounts/StaffAccountTest.php:40` et `:252`. Fichier non modifié par T-30.

**Défaut de test confirmé par la suite élargie.** Le compte administrateur reçoit un prénom et un nom fixes, mais garde l'adresse aléatoire de la factory. Le test de recherche « 0 » attend uniquement `review0@example.test`, alors que cette adresse d'administrateur peut légitimement contenir elle aussi un zéro.

**Reproduction observée :** l'adresse fictive générée `monique60@example.org` apparaît dans les résultats avec `review0@example.test`. L'API applique donc bien le filtre ; c'est l'attente du test qui suppose à tort que les autres comptes ne correspondent pas.

**Impact :** échec intermittent de la suite/CI, sans régression applicative T-30 démontrée. **Correctif minimal :** fixer aussi l'e-mail de l'administrateur à une valeur ne contenant pas le caractère recherché. **Fréquence / report :** occasionnel selon les données générées ; reportable hors T-30, sans dépendance fonctionnelle pour les tâches suivantes. Aucun correctif de test appliqué pendant cette revue.

### 4. Suggestion — Les tests de badges ne distinguent pas vraiment les présentations

**Fichier :** `frontend/src/companies/interview.test.tsx:388` et `:393`.

Le test paramétré Tableau/Cartes utilise `findAllByText('Rencontré × 2')` sur tout le document et demande seulement un résultat. La liste mobile reste dans le DOM ; jsdom n'applique pas les classes responsive de Tailwind comme un navigateur. Un badge présent uniquement dans cette liste suffirait donc à faire réussir les deux variantes même si les badges du tableau et des cartes de bureau étaient supprimés.

**Impact :** protection insuffisante contre une régression ciblée d'affichage ; aucun badge manquant constaté dans le code actuel.

**Amélioration minimale :** limiter chaque assertion avec `within` au tableau ou à la liste de cartes de bureau, et vérifier la liste mobile séparément. Un contrôle navigateur par largeur complète la vérification de visibilité.

**Fréquence / report :** faiblesse de test, pas un incident utilisateur actuel ; reportable, sans impact sur les tâches suivantes.

## Points vérifiés sans remarque

- **Création et tentatives :** aucune unicité métier ; UUID validé et normalisé ; auteur/entreprise/événement/heures/statut imposés par le serveur. Aucune affectation de champs injectés. Les tentatives A et B peuvent rester associées au même passage ; la reprise de B au-delà de 10 s et son refus après annulation passent localement.
- **Verrous :** événement partagé → participation entreprise exclusive → tentative exclusive → passage exclusif. Les reprises et le filet sont des lectures verrouillantes. Terminer/Annuler suivent événement → passage ; les mutations T-14 prennent l'événement exclusif. Aucun ordre inverse identifié dans les chemins examinés. Le contrôle temporel final est effectivement placé après les lectures susceptibles d'attendre ; le test à deux connexions d'une annulation débloquée après minuit passe.
- **Transactions :** passage, tentative et audit sont dans la transaction ; la collision d'unicité est rattrapée après rollback et relancée dans une nouvelle transaction. Le service prévoit trois essais d'interblocage puis `event_busy`. Les tests T-30 ne provoquent pas directement une collision d'unicité ni l'épuisement des reprises : ces garanties sont examinées statiquement, pas annoncées comme éprouvées par les 47 tests.
- **Droits :** middleware d'authentification/session, rôle entreprise et permissions par route ; administrateur refusé sur ces routes malgré ses permissions. GET/Terminer/Annuler sont bornés à l'entreprise du compte et au courant. Les réponses 404 identiques pour inexistant/étranger/ancien événement passent. Lecture après le jour J autorisée, écritures refusées ; aucun passage étranger trouvé dans les projections examinées.
- **Transitions :** Terminer conserve la première heure de fin ; Annuler conserve ses premières métadonnées ; Terminer après Annuler ne ressuscite rien. L'annulation sur Évalué est admise le jour J et les écritures sont fermées ensuite.
- **Comptages :** `PassageEventUsage` compte les lignes historiques, annulées comprises, pour protéger événements et participants. Les rencontres et leur rang excluent les annulés, avec périmètre événement/entreprise/apprenant. Les quatre méthodes de protection, les règles T-14 avec vraies lignes et les compteurs liste/fiche sont couverts par les tests locaux. Le nombre de requêtes de liste reste constant.
- **Audit et confidentialité :** actions et catégorie correctes, une trace par transition réelle, aucune pour les reprises/opérations sans effet ; pas de données d'évaluation dans ces actions. Ressources sur liste blanche, aucune tentative technique exposée. CV via le composant et les liens T-24 ; aucun fichier privé rendu directement par le nouveau service.
- **Navigation :** Reprendre et rechargement de l'entretien n'émettent pas de POST de création ; nouvelle rencontre confirmée marquée `new_meeting`. Identifiant et paramètres gardés après une issue incertaine ; réponse tardive sans navigation, mais caches actualisés. Retour avec recherche et message testé, ainsi que les états Annulé et lecture seule. Les réserves de récupération sont celles des constats 1/2.

Les dix tests de concurrence exécutés couvrent deux démarrages avec snapshot antérieur, le même UUID simultané, retrait apprenant dans les deux ordres, retrait entreprise avant démarrage, date dans les deux ordres, retrait du courant avant démarrage, annulation débloquée à minuit et Terminer après annulation concurrente. Ils observent une attente InnoDB réelle. Ils ne couvrent pas toutes les permutations annoncées au plan : notamment suppression concurrente, retrait entreprise dans l'autre ordre et contrôles de minuit sur Terminer/Annuler.

## Contrôles locaux

Backend lancé exclusivement avec `APP_ENV=testing`, `DB_DATABASE=jobdating_test`, `DB_URL` vide et le service PHP Docker. `phpunit.xml` cible la base de test ; `Tests\TestCase` isole le stockage local avec `Storage::fake('local')`. Une seule suite backend à la fois : la suite élargie commence après la fin de la suite Passages. PHPStan est une analyse statique distincte.

| Contrôle | Résultat local |
| --- | --- |
| `docker compose run --rm -T … php php artisan test tests/Feature/Passages` | **47 tests réussis, 259 assertions**, durée 176,71 s ; les 10 tests de concurrence sont inclus |
| `docker compose run --rm -T … php php artisan test --exclude-group=lent` | **748 réussis, 1 échec, 4012 assertions**, durée 390,48 s ; échec préexistant décrit au constat 3 |
| Relance isolée : `php artisan test tests/Feature/Accounts/StaffAccountTest.php --filter=test_la_recherche_zero_filtre` via le même service Docker et les mêmes variables de test | **1 test réussi, 2 assertions**, durée 7,98 s ; ne remplace pas le résultat de la suite élargie |
| `docker compose run --rm -T … php vendor/bin/phpstan analyse --no-progress` | Succès, aucune erreur |
| `npm run lint` | Succès |
| `npx vitest run src/companies` | **5 fichiers, 67 tests réussis**, durée 12,97 s |
| `npm run build` | Succès TypeScript/Vite ; 241 modules transformés |

Dans les commandes Docker ci-dessus, `…` correspond aux options explicites `-e APP_ENV=testing -e DB_DATABASE=jobdating_test -e DB_URL=`. Le build avertit que certains chunks dépassent 500 kB, sans échec. Les nombres de la suite complète annoncés dans `PROGRESS` ne remplacent pas ces résultats locaux.

Contrôles complémentaires : deux scénarios React/jsdom à réponses différées reproduisent les constats 1/2. Edge headless, styles du build local et DOM issu du véritable composant : écran d'entretien normal et confirmation à 375 × 812 et 1280 × 812, sans débordement horizontal, commandes visibles. La fixture reproduit l'enveloppe de contenu responsive ; elle ne constitue pas une recette authentifiée de toute la navigation. Aucun CV réel utilisé : scénario avec CV absent. Navigateurs de contrôle fermés.

## Limites et verdict

Aucune migration ou requête sur la base locale `jobdating`, aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert. Aucun fichier de code modifié, aucun commit ni push.

**À fusionner après corrections mineures.** Corriger les deux défauts de récupération frontend. La suite Passages, le frontend et PHPStan passent ; la suite backend élargie n'est pas entièrement verte, en raison du test préexistant instable décrit au constat 3. Aucune anomalie majeure de droits, de concurrence ou de comptage relevée dans le périmètre audité.
