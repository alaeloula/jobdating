# Contre-revue du code T-62 — Espace Direction et actualisation automatique

**17 décembre 2026** · `feature/T-62-direction` · base `develop` (`e309979`) · modifications locales · première contre-revue.

La contre-revue reprend le plan v1.3, les corrections décrites dans PROGRESS et les six constats de la première revue. Les cas E-01 à E-17 restent acceptés. La décision du 17/12 réserve l’actualisation automatique du suivi à la liste. [Première revue](REVIEW-T-62-direction.md) · [Plan T-62](../tasks/PLAN-T-62.md)

## Suivi des six constats

| N° | Constat de la première revue | État | Preuve |
| --- | --- | --- | --- |
| 1 | Écriture différée sous la session suivante | **Partiel** | Les deux tests comptent les PATCH et confirment que le contrôle avant envoi bloque une écriture après incrément du numéro, y compris après 419. La relance normale passe. La protection laisse encore une fenêtre entre l’installation du nouveau cookie et cet incrément. Voir le nouveau constat 1. [api.ts:150](../../frontend/src/lib/api.ts#L150) · [session.test.ts:94](../../frontend/src/lib/session.test.ts#L94) |
| 2 | Fin d’une ancienne opération qui relit le suivi de la session suivante | **Corrigé** | Avec purge, changement de compte et brouillon dans la nouvelle session, aucune relecture supplémentaire après une ancienne réponse de statut, d’ajout, de correction ou de suppression. Quatre sondes 500 dans la session courante confirment l’affichage de l’erreur et la relecture de la liste et de la fiche. Les 409 existants passent. [FollowUpsPage.tsx:701](../../frontend/src/pages/FollowUpsPage.tsx#L701) · [FollowUpsPage.tsx:928](../../frontend/src/pages/FollowUpsPage.tsx#L928) · [FollowUpsPage.tsx:1020](../../frontend/src/pages/FollowUpsPage.tsx#L1020) |
| 3 | Fiche de suivi relue à la reconnexion pendant une saisie | **Corrigé** | Le test avec un deuxième GET configuré en 404 conserve le brouillon et compte un seul GET de fiche. Le même test échoue quand la relecture native est réactivée. Les relectures demandées restent couvertes. [followups/api.ts:265](../../frontend/src/followups/api.ts#L265) · [followups.test.tsx:781](../../frontend/src/followups/followups.test.tsx#L781) |
| 4 | Requêtes du repli lancées pendant que l’onglet est masqué | **Partiel** | Les deux bascules initialement signalées passent et le retour déclenche le cycle prévu. Un cycle peut encore continuer après démontage ou reprendre hors des conditions communes au retour du réseau. L’interruption à l’ouverture a aussi un effet distinct. Voir les nouveaux constats 4 à 6. [DashboardPage.tsx:71](../../frontend/src/pages/DashboardPage.tsx#L71) · [stats.test.tsx:833](../../frontend/src/stats/stats.test.tsx#L833) · [stats.test.tsx:886](../../frontend/src/stats/stats.test.tsx#L886) |
| 5 | Repli périmé conservé sans avertissement | **Partiel** | Une lecture par défaut réussie, suivie d’un catalogue à 503, conserve les chiffres et l’heure avec le bandeau. Un catalogue vide lu avec succès retire le repli et le lien. Un 503 sur la lecture par défaut ou une nouvelle bascule peut encore donner un affichage incohérent. Voir les nouveaux constats 2 et 3. [DashboardPage.tsx:81](../../frontend/src/pages/DashboardPage.tsx#L81) · [stats.test.tsx:916](../../frontend/src/stats/stats.test.tsx#L916) |
| 6 | Lien détaillé ouvrant un événement différent de celui affiché | **Corrigé** | La sonde change le courant côté faux serveur avant le clic. La route et la requête des statistiques conservent l’identifiant de l’événement affiché. Le test du repli confirme le même comportement. [DashboardPage.tsx:149](../../frontend/src/pages/DashboardPage.tsx#L149) · [stats.test.tsx:720](../../frontend/src/stats/stats.test.tsx#L720) |

## Nouveaux constats

### 1. Bloquant — Le nouveau cookie peut être actif avant l’invalidation de l’ancienne session côté client

**Bug confirmé à l’envoi avec un faux serveur.** L’expiration met l’utilisateur à `null` sans invalider immédiatement le numéro de session. À la connexion suivante, Laravel ouvre la nouvelle session avant de renvoyer le JSON. Le client attend la lecture du corps et incrémente le numéro seulement lors du rappel de succès. Un test Chromium sur un serveur fictif a confirmé que le cookie reçu dans les en-têtes est déjà envoyé sur une autre requête alors que le JSON de connexion est encore en cours de lecture. [guards.tsx:33](../../frontend/src/auth/guards.tsx#L33) · [LoginController.php:67](../../backend/app/Http/Controllers/Auth/LoginController.php#L67) · [SessionOpener.php:23](../../backend/app/Services/Auth/SessionOpener.php#L23) · [queries.ts:50](../../frontend/src/auth/queries.ts#L50) · [api.ts:181](../../frontend/src/lib/api.ts#L181)

Dans la sonde du suivi, un premier PATCH reste en attente. Après la réception des en-têtes de la connexion fictive suivante et avant la fin de son corps, le premier PATCH répond 419. Le client renouvelle le jeton puis renvoie le PATCH avec le nouveau jeton. Le contrôle de la ligne 152 passe car le numéro a encore l’ancienne valeur. Une seconde sonde confirme la fenêtre pour une écriture qui attend le jeton initial. Si le nouveau compte a les droits et que la révision est toujours applicable, l’écriture peut être attribuée à ce compte. Les sondes observent le départ de la requête avec le jeton fictif et n’effectuent aucune écriture en base. [api.ts:128](../../frontend/src/lib/api.ts#L128) · [api.ts:150](../../frontend/src/lib/api.ts#L150) · [api.ts:169](../../frontend/src/lib/api.ts#L169)

**Correction minimale.** Invalider les anciennes opérations dès l’expiration et avant d’envoyer la requête qui ouvre une autre session. Conserver la purge à l’installation de l’utilisateur et le contrôle avant envoi. Rejouer les cas avec le corps de connexion retenu, en vérifiant les appels HTTP, et couvrir connexion refusée et relance 419 sous la même session.

**À corriger dans T-62.** Course rare qui touche à l’attribution et à l’intégrité des écritures. Le client HTTP est commun aux prochaines tâches.

### 2. Majeur — Un 503 sur la lecture par défaut peut changer les chiffres ou masquer l’erreur

**Bug confirmé.** `base.refetch()` peut rendre une erreur avec l’ancienne réponse en cache. Le cycle contrôle les 401 et 403 mais utilise encore cette réponse pour décider qu’il n’y a aucun courant. Le catalogue peut alors choisir un nouvel événement de repli et faire avancer l’heure affichée. Lorsque l’état mémorisé est vide, le rendu de l’état vide précède le traitement de l’erreur. [DashboardPage.tsx:125](../../frontend/src/pages/DashboardPage.tsx#L125) · [DashboardPage.tsx:181](../../frontend/src/pages/DashboardPage.tsx#L181) · [DashboardPage.tsx:195](../../frontend/src/pages/DashboardPage.tsx#L195)

Avec un repli A déjà affiché, la sonde fait répondre 503 à la lecture par défaut puis fournit un catalogue qui désigne B. L’écran charge et présente B avec une nouvelle heure, alors que le bandeau annonce les derniers chiffres chargés et que l’absence de courant n’a pas été confirmée. Dans une autre sonde, après un premier catalogue vide, le même 503 laisse « Aucun événement pour l’instant » sans avertissement.

**Correction minimale.** Exiger le succès de la lecture par défaut avant les étapes dépendantes. En cas d’échec, conserver le dernier résultat complet et son heure, signaler l’échec même si le dernier résultat était vide et offrir une reprise du cycle depuis la lecture par défaut.

**À corriger dans T-62.** Une panne en période de pilotage peut rendre le périmètre des chiffres ou leur fraîcheur trompeurs.

### 3. Majeur — Un repli d’un cycle antérieur remplace les chiffres courants avant la nouvelle réponse

**Bug confirmé.** Le repli reste mémorisé quand l’écran affiche un courant. À la bascule suivante, la seule absence de courant suffit à rendre cet ancien repli candidat, même si le catalogue du nouveau cycle est encore en vol. [DashboardPage.tsx:136](../../frontend/src/pages/DashboardPage.tsx#L136) · [DashboardPage.tsx:144](../../frontend/src/pages/DashboardPage.tsx#L144)

Afficher le repli A, rendre B courant et laisser l’écran afficher B. Retirer ensuite le statut courant de B et retenir la réponse du catalogue. La sonde observe immédiatement le retour d’A et le lien vers A, sans nouveau GET de sa vue. Le plan impose de garder la dernière réponse complète pendant cette bascule. [PLAN-T-62.md:94](../tasks/PLAN-T-62.md#L94)

**Correction minimale.** Publier un repli uniquement à la réception d’une vue valide du cycle en cours. Retirer l’ancien repli des candidats lorsqu’un courant a été publié et garder B affiché jusqu’au nouveau résultat complet, y compris si ce résultat confirme un catalogue vide.

**À corriger dans T-62.** La succession des bascules est peu fréquente, mais elle peut orienter une consultation ou un export sur un événement périmé.

### 4. Majeur — Un cycle du tableau de bord continue après navigation et peut rediriger la page active

**Bug confirmé.** Le numéro de cycle sert à départager les réponses, mais il n’est pas invalidé au démontage. Une lecture du catalogue lancée avec `fetchQuery` peut finir après la sortie de la page et déclencher le GET dépendant. Le démontage du contrôle commun arrête ses minuteries, mais ne coupe pas ce chemin asynchrone. [DashboardPage.tsx:63](../../frontend/src/pages/DashboardPage.tsx#L63) · [DashboardPage.tsx:75](../../frontend/src/pages/DashboardPage.tsx#L75) · [DashboardPage.tsx:85](../../frontend/src/pages/DashboardPage.tsx#L85) · [autoRefresh.ts:99](../../frontend/src/lib/autoRefresh.ts#L99)

La sonde retient le catalogue puis ouvre « Mon profil ». Après la navigation, la réponse du catalogue déclenche un GET de repli. Avec un 403 fictif sur ce GET, l’événement global ramène l’utilisateur à `/pilotage` alors qu’il a quitté l’écran. [guards.tsx:33](../../frontend/src/auth/guards.tsx#L33)

**Correction minimale.** Invalider le cycle au démontage et à la perte du droit. Annuler ses lectures propres en vol et vérifier qu’il est encore actif avant tout envoi dépendant et avant tout effet d’une réponse. Préserver les lectures que consomme un autre écran.

**À corriger dans T-62.** Une navigation pendant une lecture lente suffit. Le défaut touche au traitement des refus d’accès et à la navigation sur une autre page.

### 5. Majeur — Le retour réseau peut envoyer une lecture périodique mise en pause

**Bug confirmé sur le tableau de bord et la liste du suivi.** `refetchOnReconnect: false` empêche une nouvelle relecture à la reconnexion. Il n’empêche pas la reprise d’un appel mis en pause par TanStack Query avant l’envoi. Le contrôle de visibilité et de saisie a eu lieu lors de l’échéance et n’est pas rejoué au moment de cette reprise. [autoRefresh.ts:51](../../frontend/src/lib/autoRefresh.ts#L51) · [statsApi.ts:352](../../frontend/src/stats/statsApi.ts#L352) · [followups/api.ts:251](../../frontend/src/followups/api.ts#L251)

La sonde coupe le réseau avant l’échéance. Pour le tableau de bord, elle masque l’onglet avant de rétablir le réseau et observe un GET alors que l’onglet est caché. Pour le suivi, elle commence un commentaire après l’échéance et observe un GET de liste au retour du réseau, pendant la saisie. Dans cette seconde sonde le détail reste intact et le brouillon est conservé.

**Correction minimale.** Garder la décision d’envoi des lectures périodiques dans le contrôle commun, y compris après une coupure. Éviter la reprise native d’un appel planifié ou revérifier les conditions au point d’envoi. Couvrir le passage hors ligne à l’échéance, puis le retour réseau pendant une interruption.

**À corriger dans T-62.** Une coupure réseau pendant l’usage suffit à reproduire les lectures hors des conditions acceptées.

### 6. Mineur — Un premier repli interrompu peut laisser le tableau de bord en chargement pendant près d’une minute

**Bug confirmé.** Le premier effet marque l’ouverture comme traitée avant d’appeler `fallbackSteps`. Il laisse passer le résultat `pending` sans le transmettre au contrôle commun. [DashboardPage.tsx:112](../../frontend/src/pages/DashboardPage.tsx#L112) · [DashboardPage.tsx:125](../../frontend/src/pages/DashboardPage.tsx#L125)

Ouvrir le tableau de bord sans courant. Masquer l’onglet pendant le premier GET et le réafficher juste après sa réponse. La sonde observe le chargement sans GET du catalogue jusqu’à l’échéance périodique, alors que le reste du premier chargement pourrait reprendre au retour.

**Correction minimale.** Faire gérer le premier repli et sa reprise par le même contrôle que les cycles périodiques. Vérifier le retour avant 60 s après interruption du chargement initial.

**Rare et sans impact sur les tâches suivantes.** L’effet est une attente sur l’écran d’ouverture, sans incidence observée sur les données, les droits ou les écritures. Report possible dans `docs/ERREURS_A_CORRIGER.md`.

## Sensibilité des tests

- Six suppressions ou inversions temporaires en mémoire ont fait échouer les tests ciblés. Elles portent sur le contrôle avant envoi, l’invalidation d’une ancienne opération, la reconnexion du détail, les deux contrôles de visibilité du repli et le bandeau d’échec du catalogue.
- La suppression de `retry: false` sur le détail laisse passer les deux tests ciblés de reconnexion et de 409. Le client du banc désactive déjà les tentatives par défaut, contrairement à celui de production. Pour couvrir ce réglage, tester une première lecture de détail à 503 avec la configuration de production et compter les GET avant toute action explicite. [followups.test.tsx:109](../../frontend/src/followups/followups.test.tsx#L109) · [App.tsx:5](../../frontend/src/App.tsx#L5)

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `npm run lint` | Réussi, code 0 |
| `npx vitest run` | 29 fichiers, 490 tests réussis, 55,23 s, code 0 |
| `npm run build` | TypeScript et Vite réussis, code 0. Avertissement de taille du bundle |
| Sondes Vitest ponctuelles avec données fictives | 20 scénarios exécutés en plus de la suite. Ils couvrent les opérations du suivi, les changements de session, les transitions et pannes du tableau de bord, « Réessayer », le démontage, le retour réseau et le lien détaillé |
| Chromium avec serveur local fictif | Cookie suivant observable avant la fin de la lecture du corps de connexion. Aucun serveur applicatif ni donnée réelle utilisé |
| Mutations ponctuelles en mémoire | 6 détectées sur 7. La tentative interne du détail reste neutralisée par la configuration du banc |
| `git diff --check develop` sur le backend et le frontend, avec gestion des fins de ligne CRLF | Réussi, code 0 |

Les corrections examinées concernent le frontend. Les 358 tests backend et 2 234 assertions de la première revue restent la référence serveur pour ce lot. Aucune suite backend ni suite `npm run e2e` relancée lors de cette contre-revue.

## Verdict

**À reprendre.** Le contrôle avant envoi reste insuffisant tant que le numéro de session change après l’installation du cookie suivant. Les incohérences du tableau de bord et les lectures qui se poursuivent hors des conditions convenues doivent aussi être corrigées avant fusion. Le délai de reprise du premier repli peut être reporté.
