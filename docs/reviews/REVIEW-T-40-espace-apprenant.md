# Revue du code T-40 — Espace apprenant

Date : **01/12/2026**. Branche : `feature/T-40-espace-apprenant`. Base : `develop`, **921d105**, également HEAD. Changements non commités.

## Références et périmètre

Comparaison du diff et des fichiers non suivis avec PLAN-T-40 **v1.1**, CURRENT_TASK, la décision T-40 du 01/12, PROGRESS et la revue du plan. Références : APP-00, APP-01, APP-03 ; maquettes apprenant-01 et apprenant-02 ouvertes et examinées. Les décisions 1 à 8 sont conservées.

Fichiers examinés : companyFilters.ts, LearnerCompanyCard.tsx, learner/cv.ts, LearnerCompaniesPage, LearnerDayPage, MyCvPage, AppRoutes, AppLayout, icônes et tests associés. Vérification des contrats existants `/me/learner-event` et `/me/cv`. Aucun changement backend dans le diff.

Aucun fichier de code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Exclusions respectées. Les reproductions utilisent des données fictives, des réponses HTTP simulées et des fixtures temporaires extérieures au dépôt.

## Constat

### 1. Mineur — Le nettoyage de l'adresse peut supprimer des filtres valides pendant une actualisation avec données en cache

**Fichier :** `frontend/src/pages/LearnerCompaniesPage.tsx:45`, suppression des paramètres lignes **51–59**. Test concerné : `frontend/src/learner/learnerSpace.test.tsx:277`.

**Bug confirmé.** La condition `day.isSuccess && day.data != null` peut être vraie pendant une relecture : TanStack Query conserve les données et le statut de succès précédents avec `fetchStatus='fetching'`. L'effet vérifie alors les filtres contre l'ancienne liste et les retire avant de recevoir la nouvelle réponse. La protection couvre un premier chargement sans cache, mais pas cette situation normale de cache partagé avec « Ma journée ».

**Scénario reproductible :** le cache contient l'événement A, dont les entreprises sont dans le secteur Banque, étage 1. Le serveur a depuis un nouvel événement courant B, ou une liste dont les secteurs/emplacements ont changé. Ouvrir `/ma-journee/entreprises?q=Alpha&secteur=s%3Aindustrie&etage=f%3A2`, en retardant la relecture. B contient « Alpha industrie », secteur Industrie, étage 2, et « Alpha banque », secteur Banque, étage 1. Les filtres du lien sont valides pour B.

**Preuve locale :** composant réel monté dans jsdom avec MemoryRouter, QueryClient prérempli et GET fictif retenu par une promesse. Avant toute nouvelle réponse : cache événement A, `status='success'`, `fetchStatus='fetching'`, mais adresse déjà réduite à `?q=Alpha`. Après libération de B : menus secteur/étage revenus à Tous, **deux entreprises** affichées au lieu de la seule entreprise Industrie attendue. Les paramètres ont été remplacés dans l'historique et ne sont pas restaurés à la réception de la réponse.

**Impact :** perte de la sélection au chargement d'un lien ou au changement de liste ; aucune fuite de données ni modification du périmètre serveur. Le résultat contredit la conservation des filtres valides et la règle de ne pas nettoyer pendant une lecture en cours.

**Correctif minimal :** attendre la fin réussie de l'actualisation avant de retirer des valeurs sur la base des options reçues ; la seule présence de données en cache avec `isSuccess` ne suffit pas. Inclure l'état d'actualisation dans la condition et les dépendances de l'effet, et ne pas nettoyer sur une lecture suspendue ou en erreur. Ajouter un test avec ancienne liste préchargée, réponse retardée rendant les filtres valides, puis une variante où la relecture échoue. Le test actuel part d'un cache vide et resterait vert avec ce défaut.

**Fréquence et suites :** occasionnel lorsque le courant, les participants ou leurs informations changent ; le cache partagé rend le scénario possible après une visite ordinaire de « Ma journée ». Sans incidence sur les contrats des tâches suivantes, mais défaut direct de cette fonctionnalité. Correction conseillée avant fusion ; aucun report inscrit dans ERREURS_A_CORRIGER.

## Points vérifiés sans remarque

- **Filtres :** même normalisation pour les options, le texte recherché et les valeurs d'adresse préfixées : décomposition des accents, minuscules, espaces rognés et espaces internes regroupés. Les options viennent de la liste complète, avant filtrage. Les valeurs `s:`/`f:` distinguent un vrai libellé de `aucun`. Une table seule est incluse dans « Étage non renseigné ». Le filtrage conserve l'ordre serveur ; recherche, secteur et étage se combinent.
- **Adresse hors du cas signalé :** un premier chargement sans cache n'efface pas les paramètres ; les valeurs inconnues sont ensuite retirées par remplacement, en conservant recherche et filtres connus. Pas de nettoyage sur `null` ni sur un état d'erreur. Le code ne réinjecte pas les paramètres retirés : aucune boucle de navigation relevée. La recherche utilise replace ; les sélections de menus créent des entrées permettant le retour arrière. Les paramètres ne fournissent aucun identifiant d'événement à l'API.
- **Compte et périmètre :** aucune route, permission, migration ou donnée serveur nouvelle. LearnerCompaniesPage réutilise la réponse complète déjà autorisée par learnerView, après contrôle du compte, du courant et de l'inscription non retirée. Les entreprises désactivées/non participantes restent exclues côté serveur. Les raisons restent l'intersection projetée en T-45 ; aucun profil complet, contact, évaluation ou contenu de CV ajouté.
- **Navigation :** nouvelle route dans le groupe apprenant ; onglet Entreprises actif et Ma journée non actif grâce à `end: true`. Le montage de la page remet explicitement le défilement en haut. Les décisions d'absence de détail/description/site et de report de Mes passages ne sont pas contournées.
- **Résumé :** trois premières entreprises de l'ordre reçu, avec un jeu de cinq entreprises dans le test qui prouve la limite. Le lien Tout voir utilise le total complet. La page complète conserve les badges/raisons et distingue compteur de résultats filtrés et total. La carte partagée reprend le bornage des noms, emplacements, secteurs et raisons.
- **CV indépendant :** hook léger partagé avec Mon CV et clé `['me', 'cv']` conservée. Aucun lien de téléchargement ni contenu PDF demandé par le nouveau bloc d'accueil. Chargement, erreur et reprise CV ne bloquent pas l'événement ; l'erreur remplace l'ancienne disponibilité. « Manquant » apparaît sur le succès `null`, pas pendant un échec. Les transitions disponible → erreur → manquant et inverse sont couvertes. La date utilise le formatage existant explicitement réglé sur `Africa/Casablanca`.
- **États et régressions :** erreur complète et avertissement de données anciennes exclusifs pour une même requête, y compris après `null`. Reprise événement sans requête CV superflue et reprise CV sans requête événement ; état CV visible sans événement. Programme T-15 et suggestions T-45 conservés. Les adaptations des anciens tests ajoutent les réponses CV nécessaires sans retirer les assertions de confidentialité ou de suggestion.
- **Mobile :** mesures Edge isolées à 375 px, CSS du build exécuté pendant la revue, contenu issu des composants réels : page Entreprises sans filtre, page filtrée avec Effacer et compteur, Ma journée. Nom de 150 caractères sans espace, secteur de 100 caractères, étage/table de 50 caractères, plusieurs raisons : largeur du cadre **375 px**, défilement **375 px** dans les trois cas. Les deux menus mesurent chacun **149 px**. Le résumé contient bien trois cartes. Aucun débordement horizontal reproduit sur ces fixtures.

## Tests et limites

**Exécutés pendant cette revue :**

- `npm run lint` : réussi, code de sortie **0**.
- `npx vitest run src/learner src/events src/layout` : **7 fichiers, 91 tests réussis**, code de sortie **0**.
- `npm run build` : TypeScript et Vite réussis, code de sortie **0** ; avertissement de taille de certains bundles, sans échec du build.
- Reproduction jsdom du nettoyage prématuré avec le vrai composant, son hook, MemoryRouter et QueryClient, réponse retardée ; aucune modification des sources ni test ajouté au dépôt.
- Trois mesures mobiles Edge décrites ci-dessus, profil temporaire isolé, HTML rendu par les vrais composants et CSS du build local. Aucun parcours authentifié ni appel de l'API métier. Les maquettes ont été comparées, sans ouvrir de données de démonstration ou de CV réel.

**Backend non relancé** : aucune modification backend dans cette tâche. Résultats **communiqués dans PROGRESS, non rejoués ici** : dernière suite complète backend **742 tests réussis, 3 936 assertions**, code de sortie 0 ; frontend lint, **224 tests** et build réussis. PROGRESS signale un échec ponctuel sous charge du test T-24 « fenêtre au clavier », puis sa réussite ; il n'est pas reproduit par la sélection ciblée de cette revue. La suite frontend complète n'a pas été relancée.

Les tests ciblés passent malgré le constat, car le test d'adresse retardée ne commence pas avec une ancienne réponse dans le cache. Les mesures mobiles portent sur le contenu isolé ; elles ne constituent pas un audit exhaustif d'accessibilité ni de l'historique réel du navigateur.

## Verdict

**À fusionner après corrections mineures.** Attendre une actualisation terminée avec succès avant de nettoyer les filtres à partir des options reçues, et couvrir le cas de cache déjà rempli. Aucun autre défaut établi dans le périmètre examiné ; aucune fuite ni régression serveur identifiée.
