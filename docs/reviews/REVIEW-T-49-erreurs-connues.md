# Revue du code T-49 — erreurs connues

**Date** 29 décembre 2026 · **Branche** `fix/T-49-erreurs-connues` · **Base `develop` et HEAD** `4295ea8`

**Tâche** JD-51 · **Événement** janvier 2027. Revue du diff de travail et des nouveaux fichiers T-49. Le tri E-01 à E-36 et les décisions validées servent de référence. [Fiche de tâche](../tasks/CURRENT_TASK.md) · [Plan T-49](../tasks/PLAN-T-49.md) · [Suivi](../PROGRESS.md) · [CDC V2](../reference/CAHIER_DES_CHARGES_V2.md)

## Constats

### 1. Majeure — Un ancien recruteur est enregistré après une relecture réussie (E-16)

**Confirmé dans Chromium avec une API fictive. Rare, touche aux données, à corriger.** Sur un passage en cours, choisir le recruteur B. L’enregistrement réussit, puis la relecture des options reçoit `503`. Entre-temps, un autre recruteur de l’entreprise choisit C sur un autre passage. Cliquer sur « Recharger les choix » reçoit `200` avec C comme dernier recruteur. Couper puis rallumer « Je souhaite revoir cet apprenant ». B est précoché, envoyé et enregistré automatiquement. Le banc a renvoyé `last_recruiter_id: 33` à la relecture, puis reçu et enregistré `recruiter_id: 32`. L’interface peut donc attribuer l’entretien complémentaire au mauvais contact et remettre à jour la préférence de l’entreprise.

**Correction minimale.** Solder la préférence locale dès qu’une relecture effectuée après la confirmation du choix réussit, y compris via « Recharger les choix ». Vérifier que la relecture concerne bien le dernier choix en cours. Tester la suite `503`, relecture manuelle `200` avec C, extinction et réactivation, puis contrôler l’identifiant sauvegardé. `frontend/src/pages/CompanyInterviewPage.tsx:375–402,657–669` · `frontend/src/companies/EvaluationGrid.tsx:578–584`

### 2. Majeure — Le succès d’un ancien lien ferme le formulaire du nouveau lien (E-03)

**Confirmé dans Chromium sur l’activation et la réinitialisation, avec une API fictive. Rare, touche à l’accès au compte, à corriger.** Soumettre le lien A et retenir le `200` du POST. Ouvrir le lien B dans le même onglet en changeant le fragment. B est vérifié et présente un formulaire vide. Saisir le nouveau mot de passe de B, puis rendre le succès de A. L’activation redirige vers `/pilotage` et la réinitialisation vers `/login`. Dans les deux cas, le formulaire de B et sa saisie disparaissent, avant tout envoi pour B. Il faut rouvrir le lien reçu par e-mail.

**Correction minimale.** Appliquer les effets de session du succès de A, puis réserver l’effacement du lien et la navigation au formulaire encore courant, identifié par `link.id`. Couvrir aussi une vérification de B qui finit après la transition de session de A. Le test actuel d’un `410` tardif couvre le refus de l’ancien envoi. Ajouter le témoin symétrique avec un succès tardif. `frontend/src/pages/ActivationPage.tsx:45–71` · `frontend/src/pages/ResetPasswordPage.tsx:44–70` · `frontend/src/passwords/useLinkToken.ts:34–73` · `frontend/src/passwords/passwords.test.tsx:469`

### 3. Mineure — Une erreur réseau de l’ancien `/me` masque le compte déjà connecté (E-01)

**Confirmé dans Chromium et dans un test Vitest temporaire. Rare, bloque l’accès à l’écran, à corriger.** Garder la première lecture `/me` en cours, puis réussir une activation dans le même onglet. Faire ensuite échouer la connexion réseau de cette lecture. Le cache contient l’identité fraîche, mais la requête passe en erreur et `/pilotage` affiche « Le serveur ne répond pas ». Le test temporaire retrouve l’identifiant du nouveau compte et échoue sur `isError`. Le cas couvre une requête rejetée par `fetch`, alors que les tests livrés couvrent deux réponses HTTP tardives (`200` et `401`).

**Correction minimale.** Comparer le numéro de session au départ de `/me` avec le numéro courant jusque dans le traitement des exceptions réseau. Conserver l’identité déjà installée lorsqu’une ancienne lecture échoue. Un échec de la session courante doit toujours être visible. Ajouter le rejet réseau au test de changement de compte. `frontend/src/auth/queries.ts:17–29` · `frontend/src/lib/api.ts:165–180` · `frontend/src/auth/guards.tsx:64–73` · `frontend/src/lib/session.test.ts:296–314`

### 4. Mineure — La décision sort de la zone visible après un déplacement de cette zone (E-27)

**Confirmé avec une surface visible simulée dans Chromium. Fréquence réelle inconnue, gêne l’écran d’évaluation, à corriger.** Ouvrir l’entretien à 1 180 × 820 px avec un pointeur tactile et cliquer dans « Commentaire ». Simuler une surface visible haute de 240 px à partir de 350 px. La décision occupe les ordonnées 204 à 320 et est entièrement hors de la surface visible. À 270 px de décalage, elle est partiellement masquée. En abaissant ensuite la fenêtre à 490 px avec le champ toujours actif, `--haut-colonne` conserve 52 px alors que la colonne a cessé de défiler. À 1 280 × 382 px, le contrôle de référence passe dans les deux grilles.

**Correction minimale.** Lors du changement de zone de défilement, supprimer le décalage de la colonne dès qu’elle disparaît. Recalculer le placement depuis la surface visible quand le champ et la décision peuvent y tenir ensemble, et vérifier les rectangles des deux éléments après défilement. Refaire le scénario sur tablette en paysage avec clavier réel. `frontend/src/companies/useKeyboardArea.ts:19–28,67–112` · `frontend/src/companies/EvaluationGrid.tsx:185` · `frontend/src/index.css:3–5`

### 5. Mineure — Le focus reste dans la liste quand la confirmation défile à l’écran (E-04)

**Confirmé dans Chromium à 375 px. Systématique dans ce parcours au clavier, à corriger.** Dans « Toutes les entreprises », ouvrir « Désactiver » sur la sixième carte. La confirmation apparaît en haut, mais « Désactiver » reste focalisé à plus de 2 100 px du haut. Une pression sur Tab sélectionne « Modifier » dans la carte suivante et fait défiler la page à 1 961 px, hors de la confirmation. La confirmation de retrait dans « Participantes à l’événement » emploie le même défilement. Le test d’écran vérifie les appels à `scrollIntoView` et ne vérifie ni le focus ni l’ordre de tabulation.

**Correction minimale.** Donner le focus à « Annuler » à l’ouverture et le rendre au bouton déclencheur à la fermeture. Vérifier au clavier que Tab mène aux choix de confirmation sur les deux onglets. `frontend/src/lib/reveal.ts:2–8` · `frontend/src/pages/CompaniesPage.tsx:123–137` · `frontend/src/events/ParticipantsPanel.tsx:222–232` · `frontend/src/companies/companies.test.tsx:90–107`

### 6. Mineure — « Précédent » disparaît pendant une relance lente de l’historique (E-06)

**Confirmé par deux tests Vitest temporaires. Rare et sans impact sur les imports enregistrés, à consigner.** Dans chacun des deux historiques, la page 2 reçoit `503`. « Précédent » et « Réessayer » apparaissent. Cliquer sur « Réessayer » avec une réponse retenue. La requête repasse en chargement, le bloc d’erreur disparaît avec « Précédent » et l’historique reste vide pendant l’attente. Les tests livrés vérifient le retour après l’erreur et un nouvel essai qui réussit.

**Correction minimale.** Afficher « Précédent » dès que la page est supérieure à 1 et que l’historique courant n’a pas de données. Afficher séparément l’état de chargement. Tester le retour pendant une relance en cours. `frontend/src/pages/CompanyImportPage.tsx:456–469,484–496` · `frontend/src/pages/LearnerImportPage.tsx:394–407,433–445`

## Critères vérifiés et limites

| Périmètre | Résultat |
| --- | --- |
| Évaluation et correction | La suite couvre le commentaire sauvegardé avant la fin du passage, les refus `409` et `422`, le réseau et les relectures en échec. Le serveur refuse le recruteur d’une autre entreprise. En Chromium, la correction administrateur affiche « Autre », son texte et le choix historique désactivé à partir du champ singulier. La proposition après une relecture réussie reste à reprendre (constat 1). |
| Heure du Maroc (E-30, RG-STAT-08) | Les onze fichiers rejoignent le formateur commun. La recherche des usages d’`Intl` et des calculs en heure locale n’a relevé aucun format d’heure oublié. Les tests vérifient juillet 2026, la bascule exacte du 20 septembre et janvier 2027 avec un fuseau ancien simulé. L’échantillonnage du calendrier concorde avec Node sur la période du test. |
| Session et liens | Les scénarios Laravel couvrent l’expiration, la désactivation et les refus de droits. Les sondes Chromium n’ont retrouvé les fragments ni dans les adresses stabilisées, ni dans les entrées d’historique accessibles à la page, ni dans les stockages local et de session. La lecture du code montre un état React sans entrée TanStack pour le jeton. Les cas tardifs réseau et succès restent ouverts (constats 2 et 3). |
| Entreprises et imports | Les deux onglets passent à 375, 820 et 1 280 px. À 375 px, leur largeur reste de 375 px, y compris avec le formulaire de modification ouvert dans le catalogue. Chargement, liste vide et `503` initial vérifiés. Chromium expose les rôles de tableau, d’en-tête et de cellule sur mobile. Le focus et la relance lente restent en défaut (constats 5 et 6). |
| Champ d’évaluation retiré | La réponse d’évaluation utilise `opportunity` et `opportunity_other`. Les usages restants de `opportunities` portent sur les options, les libellés internes dérivés, les projections de suivi/statistiques ou le contrat de « Mes passages ». La suite Laravel vérifie l’absence du champ dans les réponses de sauvegarde et la projection de « Mes passages ». |

Restent hors validation indépendante l’usage d’un lecteur d’écran, le clavier d’une vraie tablette, les forts niveaux de zoom, la recette utilisateur EXI-ERG-02 et la comparaison complète écran/export du CDC § 11.8. Les refus sont couverts par les scénarios cités et les suites, sans matrice exhaustive de tous les statuts HTTP sur chaque écran. La sauvegarde et la mise à jour ont été relues dans `deploy/`. Leur exécution et un import réel de bout en bout restent hors de ce banc.

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. Vitest `run --maxWorkers=2` donne **748 tests réussis dans 36 fichiers, en 278,39 s**. Vite signale un fichier JavaScript minifié de 1 088,19 kB.
- **Laravel.** `php artisan test tests/Feature/Auth tests/Feature/Passwords tests/Feature/Evaluations tests/Feature/Passages --exclude-group=lent` via Docker Compose, sur une copie isolée et une base MySQL 8.0 `jobdating_test` dédiée. Premier lancement sans configuration d’environnement fictive complète **2 échecs, 214 avertissements, 1 727 assertions, 206,91 s**. Les deux scénarios d’authentification avant douze heures utilisaient la valeur par défaut de deux heures. Après ajout d’un `.env` fictif dans la copie avec `SESSION_LIFETIME=720`, **216 tests réussis, 1 730 assertions, 128,80 s**. Pint `--test` réussi sur les **2 fichiers PHP** modifiés.
- **Chromium.** Application compilée et API fictive, intégralement interceptées. Cas concurrents E-01, E-03 et E-16, deux listes d’entreprises, focus en cartes, grilles entreprise et administrateur. À 1 280 × 382 px, décision et commentaire restent visibles après le clic. Le test paysage utilise une simulation de `visualViewport`.
- **Arrêt des conteneurs (E-31).** Image locale de recette `jobdating-php:84ac985ded3c`, conteneurs isolés. Pour un démarrage ralenti simulé, arrêt en **0,37 s avec `SIGQUIT`** et **0,41 s avec `SIGTERM`** avec `init`. Sans `init`, Docker force l’arrêt après **4,38 s** et **4,43 s**. `php-fpm` prêt s’arrête proprement en **0,37 s**. Les workers `default` et `imports` terminent chacun leur tâche Laravel fictive de sept secondes pendant l’arrêt, respectivement en **7,21 s** et **7,30 s**, avec code de sortie `0` et file vide. La file du banc utilise SQLite. Les scripts de déploiement gardent leurs appels Compose de sauvegarde et de mise à jour.
- **Sensibilité des tests.** Les trois variantes temporaires font échouer les témoins attendus. Retirer la reprise de `fetchMe` fait échouer **2** cas E-01. Accepter le résultat d’une vérification de lien obsolète fait échouer **2** cas E-03. Reproposer uniquement la préférence en cache fait échouer **4** cas E-16. Les sondes supplémentaires échouent comme attendu sur **1** cas réseau E-01 et **2** cas de relance lente E-06 avec le code de travail.
- **Diff.** `git diff develop --check` réussi, avec avertissements de conversion de fins de ligne. Revue effectuée avec des données fictives. Suites E2E et tests de charge hors périmètre.

## Verdict

**À reprendre.** Préserver le formulaire du dernier lien ouvert et l’accès de la session courante. Faire prévaloir la préférence de recruteur relue avec succès avant toute présélection enregistrée automatiquement. Recontrôler le positionnement et le focus sur les parcours concernés.
