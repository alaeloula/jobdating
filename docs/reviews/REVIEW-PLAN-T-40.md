# Revue du plan T-40 — Espace apprenant

Date : **01/12/2026**. Plan examiné : **v1.0**. Branche : `feature/T-40-espace-apprenant`. Base : `develop`, **921d105**, également HEAD. Documents non commités ; aucun changement backend/frontend T-40 présent.

## Références et périmètre

Lecture du plan, CURRENT_TASK et de la nouvelle décision T-40 du 01/12 ; références APP-00, APP-01, APP-03, décisions du 23/11 et du 01/12 concernant T-45/T-15. Les deux maquettes apprenant-01 et apprenant-02 ont été ouvertes et examinées. Les décisions 1 à 4 sont conservées, y compris l'écart explicite avec APP-01 pour description et site web, et le report de « Rencontrée »/Mes passages.

Code examiné : learnerView, MyEventController, CvConsultationController::mine et ownLearner, routes et périmètre Learner ; LearnerDayPage, MyCvPage, types et requêtes Events, menu/routage et composants programme. Lecture des tests Events, CV T-21, suggestions et exemples de changements de filtres/contexte côté entreprise.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Autres exclusions respectées.

## Avis sur les propositions 5 à 8

| Proposition | Avis |
|---|---|
| **5 — Aucune route nouvelle, caches partagés** | **Favorable.** `/me/learner-event` renvoie déjà la liste complète autorisée, ordonnée et enrichie des suggestions ; `/me/cv` fournit les seules métadonnées du CV du compte connecté. Partager les clés existantes `['me', 'learner-event']` et `['me', 'cv']`. Extraire au besoin un hook/type léger pour le CV ; afficher son état dans l'accueil ne nécessite ni aperçu PDF ni demande de lien de fichier. |
| **6 — Filtres locaux, état dans l'adresse** | **Favorable**, au volume annoncé. Le serveur détermine déjà la liste autorisée : le filtrage local ne remplace aucun contrôle d'accès. L'adresse convient au retour arrière et aux liens directs ; préciser sa normalisation et les valeurs obsolètes avant implémentation, voir constats 1 et 2. |
| **7 — Options déduites de la liste reçue** | **Favorable**, à partir de la liste complète avant filtrage, afin que les options ne disparaissent pas à chaque recherche. La projection existante suffit, même sans identifiant de secteur. Préciser le cas d'un étage absent mais d'une table connue et distinguer les valeurs manquantes des vrais libellés. |
| **8 — État du CV sans événement courant** | **Favorable.** La route CV n'utilise pas l'événement. Cela vaut aussi pour un apprenant auquel l'événement courant ne s'applique pas : la réponse événement est alors `null`, mais son état CV reste consultable. Le bloc doit être indépendant de la condition de rendu de l'événement. |

## Constats

Précisions à apporter au **plan**, pas bugs confirmés dans une implémentation T-40 encore inexistante. Aucun constat bloquant ou majeur établi.

### 1. Mineur — Définir les valeurs manquantes et une normalisation cohérente des filtres

**Plan : décisions 6–7, § 3.2 et § 5**, lignes **16–17, 35–39, 62**.

**Problème :** le plan annonce des filtres sans accents ni majuscules, puis des étages « comparés tels quels après suppression des espaces ». Il ne précise ni si cela signifie rogner les bords ou enlever les espaces internes, ni le sens de « Sans emplacement » lorsqu'une table seule est renseignée.

**Scénarios :** `floor=null, table_label='B12'` est une valeur autorisée : cette entreprise possède un emplacement partiel, mais aucun étage utilisable dans le filtre. Dans le code existant, « sans emplacement » signifie au contraire étage **et** table nuls (`EventParticipantController.php:39`). De plus, un étage libre peut réellement s'appeler « Sans emplacement » ; une valeur technique identique à ce texte confondrait ce libellé et l'absence de valeur. Les variantes `Étage A`/`etage a` doivent aussi être traitées de la même manière dans les options, l'adresse et le filtre si la proposition 6 est retenue.

**Correction minimale :** définir une seule normalisation pour options, comparaison et lecture de l'adresse, en conservant les libellés originaux pour l'affichage. Préciser le traitement des espaces. Pour le filtre étage, une option « Étage non renseigné » correspondant à l'absence de `floor` inclurait naturellement la table seule ; si « Sans emplacement » est conservé, en définir explicitement le sens. Utiliser des valeurs techniques qui distinguent absence et libellé réel, sans collision. Tester null/null, null/table, étage/table nulle, variantes d'accents/casse/espaces et libellé ressemblant à l'option spéciale. Même distinction pour « Secteur non renseigné ».

**Impact et fréquence :** valeurs partielles ou non renseignées prévues par le modèle, donc pas un cas exceptionnel. Risque de masquer ou mal classer des entreprises dans la liste filtrée ; aucune fuite ni incidence serveur. À préciser maintenant plutôt qu'à reporter comme anomalie rare.

### 2. Mineur — Fixer le comportement des filtres inconnus ou devenus obsolètes dans l'adresse

**Plan : décision 6, § 3.2 et § 4**, lignes **16, 35–38, 53**.

**Problème :** la conservation de `q`, `secteur` et `etage` est prévue, mais pas leur traitement au chargement direct, au retour arrière ou lorsque le courant/la liste change. Les options n'existent pas encore pendant la première lecture ; un contrôle prématuré pourrait effacer un filtre valide.

**Scénarios :** ouvrir `?secteur=Banque&etage=2` alors que les données sont en cours de chargement ; revenir ensuite après une nouvelle édition ne contenant plus cet étage ; ou ouvrir un lien avec un secteur inconnu. Conserver silencieusement une valeur absente des menus peut produire zéro résultat sans filtre visible ; tout effacer dès que la liste momentanée est vide casse au contraire la conservation au retour.

**Correction minimale :** annoncer une règle explicite. Proposition : attendre une lecture réussie avant de vérifier les options ; ignorer/retirer les valeurs inconnues en remplaçant l'entrée d'historique, sans supprimer la recherche ni les filtres encore valides. Ne pas réinitialiser sur un chargement ou une erreur. Une autre politique est acceptable si la valeur obsolète reste visible et effaçable. Tester le lien direct avec réponse retardée, retour arrière/avant, changement d'événement et paramètres inconnus. L'adresse ne doit jamais fournir un identifiant d'événement ou élargir le périmètre de l'API.

**Impact et fréquence :** navigation ordinaire et liens conservés d'une édition à l'autre ; aucune incidence sur les droits, mais filtre potentiellement inutilisable. Précision locale à intégrer à cette tâche, sans report conseillé.

### 3. Mineur — Compléter la matrice des deux requêtes indépendantes dans « Ma journée »

**Plan : décision 8, § 3.3 et § 4**, lignes **18, 43–46, 52–54**.

**Problème :** l'erreur propre au CV sans masquer l'événement est bien prévue. Le sens inverse, les chargements indépendants et les rafraîchissements d'un ancien état CV sont moins explicités dans les tests. Un `null` CV réussi signifie « manquant » ; `undefined`, un échec ou une réponse non reçue ne le signifient pas.

**Scénarios :** l'événement échoue mais le CV est disponible ; le CV reste en chargement alors que le programme est reçu ; ou un CV auparavant disponible est retiré, mais son actualisation échoue. Le bloc ne doit ni bloquer tout l'accueil, ni afficher un faux état « manquant », ni présenter une ancienne disponibilité comme fraîchement vérifiée. Après deux erreurs indépendantes, deux boutons Réessayer doivent rester clairement associés à leur bloc.

**Correction minimale :** spécifier les états et reprises séparément. Ajouter aux tests : événement en erreur/CV réussi, CV en erreur/événement réussi, réponse retardée de chacun sans bloquer l'autre, succès CV → erreur → succès avec `null`, et succès `null` → erreur → CV disponible. Choisir pour le CV en cache soit un avertissement explicite de données anciennes, soit son remplacement par l'erreur du bloc ; ne pas afficher à la fois erreur complète et état courant supposé. Vérifier la disparition des anciens messages/date après réussite et le ciblage de chaque reprise, y compris sans événement. Deux alertes pour deux échecs indépendants ne constituent pas le doublon interdit d'une même requête.

**Impact et fréquence :** situations usuelles de réseau et de changement de CV ; effet direct sur la fiabilité de l'accueil, sans défaut d'autorisation démontré. À couvrir maintenant ; ce n'est pas un incident rare sans incidence à repousser.

## Points vérifiés sans autre remarque

- **Périmètre entreprises :** MyEventController déduit l'apprenant du compte connecté ; learnerView vérifie l'événement courant et l'inscription non retirée d'un compte actif avant sa projection. Entreprises limitées aux participantes du courant, comptes actifs/non supprimés. La liste est actuellement complète, sans pagination : aucune recherche serveur supplémentaire n'est nécessaire pour filtrer cette réponse.
- **Tests serveur :** `EventTest::test_apprenant_retire_ou_non_inscrit_recoit_un_etat_vide` couvre déjà le cas APP-01 signalé par le plan. Les tests T-45 vérifient intersection des raisons, désactivations et périmètre ; les tests T-15 couvrent le programme du courant. Ne pas dupliquer ce test d'inscription si aucune logique serveur ne change.
- **CV propre au compte :** route protégée par rôle apprenant et `cv.view` ; ownLearner filtre sur le compte de la requête. La réponse ne contient que version, source et date. `CvConsultationTest::test_mon_cv` couvre absence/présence, projection et refus d'accès à un autre CV. L'état n'est pas conditionné à un événement ; ne pas demander le contenu du PDF pour afficher ce résumé.
- La nouvelle décision T-40 autorise explicitement l'absence de description/site web et diffère les mentions de rencontre. Ne pas enrichir la réponse avec contacts, profils recherchés complets ou évaluations. Les filtres locaux n'ont besoin d'aucune donnée nouvelle.
- Garder les clés de cache et le mécanisme existant de nettoyage à la déconnexion/changement de compte. Partager une requête ne doit pas introduire un cache indépendant qui garderait l'état d'un autre utilisateur.
- Le résumé se calcule sur la liste complète autorisée : conserver son ordre puis prendre les trois premières, sans tri local divergent. « Tout voir (N) » et le total d'entreprises utilisent la liste complète ; le nombre de résultats filtrés est distinct. Prévoir un jeu de plus de trois entreprises dans les tests pour rendre la limite réellement vérifiable.
- Adapter les tests T-45/T-15 sans supprimer leurs protections : liste exhaustive sur Entreprises, trois cartes sur Ma journée, intersection des raisons et programme inchangés. Le menu apprenant conserve `end: true` pour Ma journée afin de ne pas marquer simultanément les deux onglets actifs sur la nouvelle sous-route. Protéger aussi l'accès direct à cette route par le rôle apprenant.
- Réutiliser le formatage de date CV existant, qui applique `Africa/Casablanca` à `added_at`, plutôt qu'un simple découpage UTC. Le bandeau ne propose aucun téléversement ; le lien Mon CV conserve le parcours actuel.
- La recette à 375 px doit couvrir noms/secteurs/étages longs, mots sans espace, raisons multiples, menus, compteur et bouton d'effacement. Les cartes suggérées et non suggérées restent présentes ; un filtre ne change pas la validité d'une suggestion.

## Validation et limites

Lectures locales, contrôle branche/base, comparaison des documents et examen des deux maquettes. **Aucun test exécuté pendant cette revue de plan**, aucune recette authentifiée ni mesure sur données métier. Aucun changement de code T-40 à valider.

Résultats de départ **communiqués dans PROGRESS, non rejoués ici** : frontend lint, **210 tests** et build réussis ; suite backend complète, groupe lent compris, **742 tests réussis, 3 936 assertions**, code de sortie 0. Ils portent sur l'existant et ne valident pas la future implémentation T-40.

Après implémentation, communiquer les contrôles frontend et non-régressions prévus ; pour tout lancement backend, une seule suite à la fois, après vérification des processus Docker, sur la base de test.

## Questions au responsable technique

- Confirmer les propositions **5 à 8** avec les précisions ci-dessus : API et caches existants, filtrage local avec adresse, options issues de la liste complète, CV indépendant de l'événement.
- Pour une entreprise dont seule la table est connue, confirmer le libellé de l'option du filtre étage : « Étage non renseigné » est proposé pour éviter de la qualifier de « Sans emplacement ».

Les décisions 1 à 4 restent acquises. Aucun autre arbitrage métier bloquant identifié.

## Verdict

**Plan validé après corrections mineures.** Le périmètre peut être réalisé avec les API et garanties serveur existantes. Préciser les valeurs des filtres, leur traitement dans l'adresse et les transitions indépendantes événement/CV avant implémentation. Ce verdict concerne le plan, pas une autorisation de fusion du code futur.
