# Contre-revue n° 2 du code T-62 — Espace Direction et actualisation automatique

**17 décembre 2026** · `feature/T-62-direction` · base `develop` (`e309979`) · modifications locales · deuxième et dernière contre-revue.

La revue suit les corrections décrites dans PROGRESS, le plan T-62 v1.3 et les décisions du 17/12. Les cas E-01 à E-18 restent acceptés. L’actualisation automatique du suivi concerne la liste. [Revue du code](REVIEW-T-62-direction.md) · [Première contre-revue](REVIEW-T-62-contre-revue.md) · [Plan](../tasks/PLAN-T-62.md)

## Constats suivis

| Référence | Constat | État | Preuve et décision |
| --- | --- | --- | --- |
| Contre-revue 1, n° 1 | Cookie de connexion posé avant l’invalidation des opérations précédentes | **Partiel** | Avec une seule transition de session, la sonde retient le corps JSON après réception du nouveau cookie. Une écriture qui attend son jeton et une relance 419 sont abandonnées sans départ supplémentaire. Le test d’expiration au 401 passe. Une activation encore en vol peut cependant changer le cookie après une autre connexion. Voir le constat 1, à corriger avant fusion. [session.test.ts:111](../../frontend/src/lib/session.test.ts#L111) · [queries.ts:50](../../frontend/src/auth/queries.ts#L50) |
| Contre-revue 1, n° 2 | Lecture par défaut à 503 suivie d’un repli ou d’un état vide sans avertissement | **Partiel** | À l’échéance, un 503 stoppe les étapes dépendantes, conserve l’heure et affiche le bandeau, y compris sur l’état vide. À l’ouverture avec un résultat déjà en cache, le tableau de bord peut encore lancer et publier un nouveau repli avant que la lecture par défaut échoue. Voir le constat 3, à corriger avant fusion. [DashboardPage.tsx:127](../../frontend/src/pages/DashboardPage.tsx#L127) · [DashboardPage.tsx:139](../../frontend/src/pages/DashboardPage.tsx#L139) · [stats.test.tsx:938](../../frontend/src/stats/stats.test.tsx#L938) |
| Contre-revue 1, n° 3 | Ancien repli réaffiché après un courant | **Partiel** | La bascule entièrement périodique A → B → absence de courant garde B pendant la lecture du nouveau catalogue. Si B est arrivé par la lecture du montage avec cache, l’ancien repli A peut encore revenir. Voir le constat 3, à corriger avant fusion. [DashboardPage.tsx:149](../../frontend/src/pages/DashboardPage.tsx#L149) · [stats.test.tsx:980](../../frontend/src/stats/stats.test.tsx#L980) |
| Contre-revue 1, n° 4 | Effets d’un cycle après démontage | **Partiel** | Le catalogue à 200 reçu après navigation ne déclenche plus le GET de la vue de repli. Un 403 sur le catalogue ou la vue déjà en vol redirige encore l’écran actif. Voir le constat 2, à corriger avant fusion. [DashboardPage.tsx:65](../../frontend/src/pages/DashboardPage.tsx#L65) · [stats.test.tsx:1014](../../frontend/src/stats/stats.test.tsx#L1014) |
| Contre-revue 1, n° 5 | Lecture périodique mise en pause puis envoyée au retour du réseau | **Corrigé** | Les lectures périodiques concernées utilisent `networkMode: 'always'`. Les tests de reconnexion passent pour le tableau de bord masqué et pour la liste du suivi pendant une saisie. La fiche ouverte conserve son propre contrôle. [statsApi.ts:352](../../frontend/src/stats/statsApi.ts#L352) · [followups/api.ts:251](../../frontend/src/followups/api.ts#L251) · [followups.test.tsx:797](../../frontend/src/followups/followups.test.tsx#L797) |
| Contre-revue 1, n° 6 | Attente à l’ouverture quand le premier repli est interrompu | **Reporté** | E-18 reprend le déclencheur et l’attente jusqu’à l’échéance. Cas rare et sans impact sur les données, les écritures, les droits ou les tâches suivantes. [E-18](../ERREURS_A_CORRIGER.md#L28) |
| Revue du code, n° 1 | Écriture différée sous la session suivante | **Partiel** | Le contrôle avant envoi protège les opérations qui retiennent un ancien numéro, y compris lors du 419. Deux transitions concurrentes peuvent encore déboucher sur des requêtes utilisant une identité différente du compte affiché. Voir le constat 1, à corriger avant fusion. [api.ts:128](../../frontend/src/lib/api.ts#L128) |
| Revue du code, n° 4 | Requêtes dépendantes du repli hors des conditions prévues | **Partiel** | Les deux bascules avec onglet masqué passent. Le démontage coupe les nouveaux envois dépendants, mais laisse les effets globaux de réponses déjà en vol. E-18 couvre l’attente initiale. Voir le constat 2, à corriger avant fusion. [DashboardPage.tsx:79](../../frontend/src/pages/DashboardPage.tsx#L79) · [stats.test.tsx:833](../../frontend/src/stats/stats.test.tsx#L833) · [stats.test.tsx:886](../../frontend/src/stats/stats.test.tsx#L886) |
| Revue du code, n° 5 | Repli périmé ou état vide incohérent | **Partiel** | Un 503 du catalogue conserve le résultat complet avec son heure et le catalogue vide retire le lien. La réutilisation du cache à l’ouverture reste incohérente avec la lecture courante. Voir le constat 3, à corriger avant fusion. [stats.test.tsx:916](../../frontend/src/stats/stats.test.tsx#L916) |

## Nouveaux constats

### 1. Bloquant — Une activation tardive peut dissocier le compte affiché de la session HTTP

**Bug confirmé dans Chromium avec le frontend compilé et un serveur fictif.** Le formulaire d’activation laisse le lien de retour à la connexion disponible pendant l’envoi. `useLogin` peut donc lancer une connexion dans le même onglet alors que l’activation précédente est encore en vol. Le numéro de session permet d’écarter son JSON tardif, mais le navigateur traite le cookie de cette réponse. Les deux opérations ouvrent une session côté Laravel. [ActivationPage.tsx:40](../../frontend/src/pages/ActivationPage.tsx#L40) · [ActivationPage.tsx:111](../../frontend/src/pages/ActivationPage.tsx#L111) · [queries.ts:50](../../frontend/src/auth/queries.ts#L50) · [ActivationController.php:59](../../backend/app/Http/Controllers/Auth/ActivationController.php#L59) · [LoginController.php:67](../../backend/app/Http/Controllers/Auth/LoginController.php#L67)

Soumettre l’activation fictive de la Direction et retenir sa réponse avant les en-têtes. Revenir à la connexion, se connecter comme CME et attendre son tableau de bord. Rendre ensuite la réponse d’activation. Chromium continue d’afficher le compte CME alors que l’appel fictif suivant à `/me` identifie le compte Direction. Dans une variante Vitest où la seconde tentative est refusée en 422, l’écran reste sur la connexion alors que l’activation en attente a ouvert sa session. Le test Chromium confirme la divergence entre identité affichée et identité utilisée par les requêtes. Il n’effectue aucune écriture métier.

**Correction minimale.** Sérialiser les opérations qui ouvrent ou ferment la session, à l’échelle de l’application et au-delà du montage des formulaires. Attendre que la transition en cours soit résolue avant d’en lancer une autre. Couvrir une réponse d’activation tardive suivie d’une connexion réussie ou refusée, en vérifiant l’identité du GET suivant. Garder la purge et la protection avant envoi.

**À corriger avant fusion.** La concurrence est rare, mais affecte le périmètre des données consultées et l’identité sous laquelle les écritures peuvent être reçues.

### 2. Majeur — Un refus en vol peut encore rediriger après la sortie du tableau de bord

**Bug confirmé.** L’incrément du numéro de cycle au démontage bloque les étapes suivantes et les appels à `setState`. Le catalogue et la vue de repli déjà envoyés utilisent encore `apiRequest` avec émission globale des refus. Le 403 est émis avant que le `catch` du tableau de bord vérifie le numéro. [DashboardPage.tsx:65](../../frontend/src/pages/DashboardPage.tsx#L65) · [DashboardPage.tsx:79](../../frontend/src/pages/DashboardPage.tsx#L79) · [DashboardPage.tsx:106](../../frontend/src/pages/DashboardPage.tsx#L106) · [api.ts:184](../../frontend/src/lib/api.ts#L184) · [guards.tsx:47](../../frontend/src/auth/guards.tsx#L47)

Retenir le catalogue du repli, ouvrir « Mon profil », puis répondre 403 à ce catalogue. La navigation revient à `/pilotage`. L’autre sonde obtient la même redirection avec un 403 sur la vue de repli déjà envoyée. Le test ajouté déclenche un 200 sur le catalogue et place le 403 sur une requête suivante qui ne part plus, ce qui vérifie la coupure du cycle mais laisse ce chemin sans couverture. [stats.test.tsx:1014](../../frontend/src/stats/stats.test.tsx#L1014)

**Correction minimale.** Lier les lectures du repli à la durée de vie de leur cycle, jusqu’au traitement de la réponse HTTP. Empêcher les effets globaux d’une lecture abandonnée, préserver les lectures partagées et conserver le traitement normal du refus pour le cycle actif. Tester le refus sur la requête déjà partie pour chacune des deux étapes.

**À corriger avant fusion.** La navigation pendant une lecture lente est ordinaire. Le refus tardif perturbe le traitement des droits sur la page devenue active.

### 3. Majeur — À l’ouverture, le cache peut réintroduire un repli périmé

**Bug confirmé dans deux transitions.** Lorsque la clé des statistiques globales est déjà en cache avec « aucun courant », l’effet d’ouverture déclenche les étapes du repli depuis cette ancienne réponse. Le succès de la lecture en cours est exigé seulement par le cycle périodique. De plus, l’ancien repli est oublié seulement quand ce cycle reçoit un courant. Un courant affiché via la lecture du montage ne déclenche pas cet oubli. Cette clé est partagée avec la vue globale des statistiques. [DashboardPage.tsx:56](../../frontend/src/pages/DashboardPage.tsx#L56) · [DashboardPage.tsx:125](../../frontend/src/pages/DashboardPage.tsx#L125) · [DashboardPage.tsx:139](../../frontend/src/pages/DashboardPage.tsx#L139) · [DashboardPage.tsx:157](../../frontend/src/pages/DashboardPage.tsx#L157)

- Avec « aucun courant » déjà en cache, retenir la lecture par défaut au montage. Le tableau de bord publie un nouveau repli, son heure et son lien avant la réponse par défaut. Un 503 sur cette réponse conserve le repli désormais affiché avec un bandeau, alors qu’aucune lecture du cycle n’a confirmé l’absence de courant.
- Dans la même ouverture, laisser le repli A s’afficher puis rendre B courant dans la réponse par défaut. Quand B cesse ensuite d’être courant, retenir le nouveau catalogue. La sonde constate le retour immédiat des chiffres et du lien d’A, sans nouveau GET de sa vue, alors que B était la dernière réponse complète affichée.

**Correction minimale.** Exiger une lecture par défaut réussie du cycle d’ouverture avant de publier un repli. Invalider l’ancien résultat de repli dès qu’un courant est publié, quelle que soit l’origine de la lecture. Sur une bascule, conserver la dernière réponse complète jusqu’au nouveau résultat cohérent.

**À corriger avant fusion.** La présence d’un cache est normale après navigation. Les chiffres, l’heure ou le lien peuvent désigner un événement que le cycle actif n’a pas confirmé.

## Effets de bord et sensibilité des tests

- Les appels silencieux de connexion, de vérification de lien et de réinitialisation traitent leurs erreurs sans passer par l’expiration globale. La sonde avec un 401 silencieux conserve le compte et laisse aboutir l’écriture de la session courante. Les parcours ordinaires de refus et de réessai passent dans la suite. Le cas où un refus de connexion laisse aboutir une activation déjà en vol est couvert par la variante du constat 1. [queries.ts:56](../../frontend/src/auth/queries.ts#L56) · [useLinkToken.ts:37](../../frontend/src/passwords/useLinkToken.ts#L37) · [ResetPasswordPage.tsx:47](../../frontend/src/pages/ResetPasswordPage.tsx#L47)
- Deux sondes font échouer le transport à l’échéance. Le tableau de bord et la liste du suivi conservent le dernier résultat et son heure, avec le bandeau d’échec. Le retour du réseau ne relit rien lorsque l’onglet est masqué ou que la saisie a commencé. Les tests du dépôt qui font seulement basculer l’état réseau couvrent le décompte d’appels, tandis que ces sondes vérifient aussi l’affichage.
- Les tests d’activation mesurent le numéro au départ de chaque tentative. Le test de fiche en panne utilise maintenant un client où les tentatives sont actives par défaut. Le test de connexion déjà en cours retient la réponse avant lecture du cookie et termine par un refus fictif. La sonde complémentaire couvre une connexion réussie dont le cookie est arrivé alors que son corps est encore retenu. [passwords.test.tsx:150](../../frontend/src/passwords/passwords.test.tsx#L150) · [followups.test.tsx:819](../../frontend/src/followups/followups.test.tsx#L819) · [session.test.ts:224](../../frontend/src/lib/session.test.ts#L224)
- Trois mutations ciblées sont détectées en mémoire : retrait de l’incrément au 401, retrait de l’incrément avant la connexion et rétablissement des tentatives natives de la fiche du suivi. Le test hors ligne du tableau de bord passe encore si le catalogue et la vue de repli reviennent au mode réseau `online`, car il ne traverse que le cas avec événement courant. Pour tester ces deux réglages, faire tomber le réseau entre la réponse par défaut et l’envoi de l’étape dépendante. [stats.test.tsx:1036](../../frontend/src/stats/stats.test.tsx#L1036)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `npm run lint` | Réussi, code 0 |
| `npx vitest run` | 29 fichiers, 499 tests réussis, 58,67 s, code 0 |
| `npm run build` | TypeScript et Vite réussis, code 0. Avertissement de taille du bundle |
| Sondes Vitest en mémoire, avec API fictive | 10 scénarios exécutés, dont cinq sur le tableau de bord |
| Mutations testées en mémoire | Trois détectées sur quatre dans les tests ciblés |
| Chromium sur le build avec serveur local fictif | Une activation tardive a modifié l’identité HTTP alors que l’interface gardait le compte connecté ensuite |
| `git diff --check develop` sur le backend et le frontend avec gestion des fins de ligne CRLF | Réussi, code 0 |

Le code serveur est inchangé depuis la première revue de T-62, qui avait donné 358 tests backend réussis et 2 234 assertions. La suite backend et `npm run e2e` n’ont pas été relancées pour cette contre-revue.

## Verdict

**À reprendre.** La concurrence entre deux transitions d’authentification peut dissocier le compte affiché de la session utilisée pour les requêtes. Elle doit être corrigée avant fusion, de même que les redirections après démontage et la publication d’un repli périmé au montage. L’attente du premier repli après interruption reste reportée en E-18.
