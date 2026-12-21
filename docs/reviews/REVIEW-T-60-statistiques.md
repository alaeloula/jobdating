# Revue du code T-60 — Service de statistiques unique et filtres

Date : **07/12/2026**. Branche vérifiée : **`feature/T-60-statistiques`**. Base `develop` : **`2e1bc9502c6c75c3df4194b8b6503bf0fadcf427`**. Implémentation non commitée.

Revue du diff et des fichiers non suivis indiqués dans le prompt, selon AGENTS.md et CLAUDE.md, le plan **v1.4** et ses décisions 1 à 16, CURRENT_TASK, PROGRESS, DECISIONS et les deux revues du plan. Références : CDC 5.1 à 5.8 et 11.4. Les décisions validées, dont les ajouts de vue croisée, volet entreprise et recherche restreinte, sont conservées.

## Constats

### 1. Majeur — Les volets masquent une erreur de relecture lorsqu'un détail est déjà en cache

**Fichier :** `frontend/src/pages/StatsPage.tsx:665`, `:684` et `:694` (`Drawer`, commun aux apprenants et entreprises).

**Bug confirmé dans le navigateur.** TanStack Query conserve les données d'une requête qui avait réussi lorsque sa relecture échoue. Le volet n'affiche une erreur que si `!d`, puis affiche systématiquement `children(d)` dès qu'une donnée existe. Une réponse 404 ou 500 après succès laisse donc le dernier détail visible sans erreur, indication d'ancienneté ni bouton Réessayer. Le composant de liste `Loaded` traite déjà le cas de relecture en échec avec données, contrairement au volet.

**Scénario reproductible :** ouvrir le détail de A avec succès, le fermer, puis le rouvrir avec la même adresse et une relecture renvoyant 404 ou 500. Une sélection fondée sur l'événement courant peut notamment devenir différente entre les deux consultations ; une panne transitoire suffit pour le cas 500.

**Preuve locale :** application compilée servie par un serveur statique sans proxy API ; réponses fictives injectées dans Chromium à **375 × 812**. Après un premier succès, les **quatre tentatives** de relecture renvoient 404 : le commentaire fictif reste visible, **0 alerte, 0 bouton Réessayer, 0 message hors sélection**. Même résultat après quatre réponses 500. Aucun appel API inattendu ; aucune connexion à Laravel ou à une base pour cette sonde.

**Impact :** un détail que le serveur ne confirme plus, voire refuse comme hors sélection, reste présenté comme consultable normalement. L'utilisateur ne peut pas distinguer un résultat actuel du cache ni demander explicitement une reprise. Aucun contournement des droits serveur n'est démontré : le défaut concerne l'affichage et la portée du détail après relecture.

**Correction minimale :** traiter l'erreur même lorsque des données existent. Sur 404, retirer l'ancien détail et afficher le message hors sélection ; sur erreur transitoire, afficher clairement l'échec et proposer Réessayer, en signalant toute donnée conservée comme ancienne. Appliquer la même règle à l'en-tête du volet. Ajouter les séquences succès A → fermeture → réouverture A en 404/500 → reprise réussie, pour le composant partagé.

Les tests existants couvrent notamment A réussi → **autre clé B** en échec et un premier chargement 404, mais pas une relecture échouée de la **même clé déjà en cache**. Les 374 tests verts ne détectent donc pas ce cas.

**Rareté / report :** réouverture et panne transitoire sont des situations ordinaires ; le 404 dépend d'un changement de sélection effective. À corriger dans T-60 avant fusion, notamment avant la réutilisation de cet écran pour la Direction.

### 2. Mineur — Le focus sort des volets modaux et n'est pas rendu au déclencheur

**Fichier :** `frontend/src/pages/StatsPage.tsx:647` à `:660` et `:669` (`Drawer`).

**Bug confirmé.** Le composant annonce `role="dialog"` et `aria-modal="true"`, et place initialement le focus sur Fermer. Il ne contient toutefois aucun dispositif pour retenir Tab/Shift+Tab dans le volet, rendre l'arrière-plan inactif ou restituer le focus à la fermeture.

**Scénario / preuve locale :** dans la même application fictive, ouvrir le volet apprenant ; depuis Fermer, **Shift+Tab** place le focus sur le bouton de l'apprenant dans le tableau derrière le voile. `dialog.contains(document.activeElement)` vaut `false`. Après fermeture par Fermer, l'élément actif devient **BODY**, au lieu du déclencheur. La sonde ne dépend d'aucune donnée réelle.

**Impact :** une personne utilisant le clavier peut agir sur l'arrière-plan alors qu'une fenêtre est annoncée modale et perd son point de reprise après fermeture. Le même cadre sert aux deux types de détail.

**Correction minimale :** contenir le focus ou rendre le reste de l'interface inactif pendant l'ouverture ; mémoriser et rétablir un déclencheur encore présent, avec un repli cohérent lors du passage d'un volet entreprise au volet apprenant. Conserver le traitement Échap par la pile de couches. Vérifier au clavier Tab, Shift+Tab, Échap et fermeture explicite avec retour du focus.

**Rareté / report :** usage normal au clavier, sans impact sur les calculs ; correction limitée de l'interface à intégrer dans T-60.

### 3. Mineur — Un identifiant numérique inconnu de plus de dix chiffres est supprimé silencieusement de l'adresse

**Fichier :** `frontend/src/stats/statsApi.ts:52`–`:53` et `:76`. Référence serveur : `StatsRequest::rules()` (entier positif, sans cette limite de dix chiffres).

**Bug confirmé par exécution du parseur.** Le filtre `/^[1-9]\d{0,9}$/` supprime un identifiant positif tel que **10000000000**, pourtant représentable exactement en JavaScript. La sélection devient une absence de filtre, contrairement au contrat « sélection inconnue ≠ filtre absent ».

**Preuve locale :** module réel `statsApi.ts` évalué en mémoire après effacement des types, sans requête réseau :

| Adresse reçue | État et requête produits |
| --- | --- |
| `event_ids=9999999999` | Identifiant conservé ; `/stats/overview?event_ids[]=9999999999` |
| `event_ids=10000000000` | `event_ids: []` ; `/stats/overview`, donc retour implicite au courant côté serveur |
| `company_ids=10000000000` | `company_ids: []` ; `/stats/overview`, donc disparition du filtre entreprise |

**Impact :** une adresse demandant une sélection inconnue peut afficher les données du courant ou de toutes les entreprises, au lieu de l'absence de passages correspondants. Les autorisations serveur restent appliquées ; aucun accès hors rôle n'est démontré.

**Correction minimale :** conserver les entiers positifs représentables exactement, ou afficher une erreur explicite lorsque la valeur est hors des limites supportées ; ne pas la transformer silencieusement en absence de filtre. Pour les valeurs au-delà de la précision numérique, éviter également l'arrondi silencieux. Ajouter un test d'adresse contenant un identifiant positif de onze chiffres.

**Rareté / report :** rare avec les identifiants actuels et des adresses issues uniquement des sélecteurs. Une adresse saisie/manipulée peut le provoquer. Sans impact sur l'utilisation normale de T-61 tant que les identifiants restent petits ; report possible dans ERREURS_A_CORRIGER si explicitement accepté, avec cette limite du contrat documentée.

## Points vérifiés sans remarque

- **Calculs de référence :** la description du jeu fictif concorde avec ses insertions et les attendus manuels : X 4/2/1, Y 1/1/1, A 4/1/2, B 1/1/1, global 5/2/2 ; quatre passages Retenu pour un seul apprenant retenu, cinq passages intéressants pour deux apprenants distincts. Les quatre passages évalués sur cinq donnent 80 %. Technique : valeurs 4/2/3, moyenne 3 sur trois valeurs ; communication : 3/2, moyenne 2,5 sur deux valeurs.
- **Populations :** cinq inscrits distincts malgré les inscriptions multiples de A/D ; comptes désactivé D et supprimé F présents et signalés ; G retiré exclu. Les populations utilisent `EXISTS`, sans filtre sur l'activation du compte ni multiplication par inscription.
- **Passages et agrégats :** base commune `StatsService::passages()`, exclusion des annulés, évaluation jointe unique, opportunités filtrées par `EXISTS`. Suites en passages, retenus/intéressants en apprenants distincts avec leurs passages ; évalués/à évaluer selon le statut. Total par entreprise recalculé ; valeurs nulles des agrégats transformées en 0, taux/moyennes sans données à `null`.
- **Matrice des filtres :** entreprises et critères d'apprenant réduisent les populations concernées et les passages ; suite/opportunité/statut ne réduisent pas les populations. Les identifiants inconnus restent des restrictions côté serveur ; les tests vérifient les lignes à zéro et les détails sans faux 404. Le défaut du constat 3 se situe dans la lecture de certaines adresses par le frontend.
- **Lecture complète :** `LearnerSelection` partage le même builder et le même mapping pour `page()` et `all()`, avec tri stable et départage par identifiant. Les nombres de raccourcis sont calculés hors raccourci, avant pagination. `cross()` reprend la sélection d'apprenants, raccourci compris, et le même périmètre de passages ; les rencontres répétées restent des nombres de passages dans les cases pour T-61.
- **Détails et recherche :** détail entreprise restreint à sa population et aux passages correspondants ; détail apprenant chargé par lots avec son évaluation, ses opportunités et ses étiquettes. Recherche des inscrits restreinte aux événements/filière/campus/classe ; libellés des identifiants choisis renvoyés séparément pour préserver la sélection.
- **Droits serveur :** groupe authentifié avec session valide, rôle administrateur/CME et permission par route ; permission `evaluations.view` supplémentaire sur les deux détails. Entreprise, apprenant et Direction refusés même s'ils possèdent certaines permissions ; retrait de permission également testé. Recherche limitée à 20, tableaux plafonnés, identifiants positifs, valeurs et tris validés ; colonnes SQL issues de listes autorisées.
- **Performance et MySQL :** agrégats SQL, jointures et chargements groupés ; budgets constants testés avec ajout de passages et d'apprenants, maximum de 30 requêtes dans le test API. Tests locaux réussis sur MySQL en configuration du projet, dont les regroupements et tris. Aucun N+1 constaté dans les chemins examinés.
- **États frontend couverts :** clés fondées sur l'URL complète envoyée, changement de filtre/raccourci ramenant à la page 1, réponses tardives de A ne remplaçant pas B, listes de filtres en erreur sans suppression des sélections, erreur distincte d'un résultat vide. `Loaded` indique une erreur de relecture avec données pour les vues principales. La lacune restante est celle du volet au constat 1.
- **Affichage ciblé :** dans la sonde navigateur à 375 px, la vue par apprenant et son volet n'entraînent pas de débordement horizontal global. La sonde ne constitue pas une recette complète de toutes les vues et tailles d'écran.

## Tests lancés et résultats

| Contrôle | Résultat exécuté dans cette revue |
| --- | --- |
| `docker compose run --rm -T php php artisan test tests/Feature/Stats` | **36 tests réussis, 546 assertions**, 69,47 s. |
| `docker compose run --rm -T php vendor/bin/phpstan analyse --memory-limit=1G` | **Réussi**, aucune erreur. |
| `docker compose run --rm -T php vendor/bin/pint --test` | **Réussi**, 287 fichiers. |
| `npm run lint` | **Réussi**. |
| `npx vitest run` | **374 tests réussis, 25 fichiers**, 62,70 s. |
| `npm run build` | **Réussi** ; avertissement de taille des chunks supérieur à 500 kB. |
| `npm run e2e` — une seule exécution, après les suites | **Réussi, code 0** ; scénario entreprise à 375 px : **16,1 s**, 16,9 s annoncées par Playwright. Base fictive `jobdating_e2e` uniquement. |
| Mutations backend en mémoire, exécutées successivement sur `jobdating_test` | Retirer l'exclusion des annulés fait échouer le test de référence (X devient 5 passages/3 apprenants au lieu de 4/2). Remplacer le distinct des apprenants par un compte de passages fait également échouer le test (4 apprenants au lieu de 2 chez X). **Deux échecs attendus, code PHPUnit 1 dans chaque mutation**, sans modification des fichiers. |
| Chromium avec réponses API fictives et serveur statique sans proxy | Cache puis 404/500 : défaut reproduit après quatre échecs par statut ; focus hors dialogue par Shift+Tab et BODY après fermeture ; **aucune requête API inattendue**. |
| Parseur d'adresse réel évalué en mémoire | Identifiant positif de onze chiffres supprimé, requête produite sans filtre ; cas dix chiffres conservé. |
| `git diff --check` | **Réussi**, avertissement LF/CRLF sur CURRENT_TASK. |

Les deux mutations backend supplémentaires ont tourné **après** la fin de l'e2e, une à la fois, via la configuration PHPUnit et des variables de connexion imposant `jobdating_test`. Elles réutilisent le véritable test et ses fixtures ; seule une copie de la classe du service chargée en mémoire est altérée. Elles démontrent la sensibilité des protections de comptage examinées, pas celle de tous les tests. Les autres mutations annoncées dans PROGRESS restent des résultats communiqués par l'implémenteur.

La suite backend complète **903 tests / 5172 assertions** et la recette des trois vues figurent dans PROGRESS ; cette revue ne les a pas réexécutées. L'e2e entreprise est une vérification de non-régression, pas un scénario de la nouvelle page administrateur/CME. Les tests frontend existants passent malgré les deux défauts de volet reproduits ci-dessus.

## Limites et périmètre des actions

Les sondes navigateur servent uniquement les fichiers compilés et injectent des réponses fictives ; elles n'utilisent ni le serveur local branché sur `jobdating`, ni la plateforme CME. Leurs serveurs et navigateurs ont été arrêtés. Après l'e2e, aucun conteneur e2e restant ; MySQL et Mailpit de développement restent actifs.

Aucun vrai CV, fichier de Téléchargements, classeur ou contenu de `backend/.env` consulté manuellement. Aucune requête directe à `jobdating` ni à `jobdating_test` hors tests ; aucun appel à l'API réelle CME. Aucun fichier source ou test modifié, aucun commit ni push. Seul livrable ajouté : ce rapport.

## Verdict

**À reprendre.** Les calculs, les droits et les contrôles automatisés examinés sont satisfaisants, mais la réutilisation silencieuse d'un détail après 404/500 doit être corrigée. Traiter également le focus modal et le filtre numérique supprimé, ou faire accepter explicitement le report de ce dernier. Ajouter les tests des séquences reproduites avant une nouvelle validation.
