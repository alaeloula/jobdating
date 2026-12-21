# Revue du plan T-33 — Tableau de bord entreprise et « Mes passages »

Date : **07/12/2026**. Plan v1.0. Branche vérifiée : `feature/T-33-mes-passages`. Base `develop` : `8834ac5b02a1b4bfbf078258d0c72b411b6aa8ac`. Documents non commités ; implémentation T-33 non écrite.

## Références et périmètre

Lecture du prompt, du plan, de CURRENT_TASK, d'AGENTS.md et de CLAUDE.md ; comparaison avec ENT-01, ENT-07, ENT-06, RG-STAT-01/02 et les décisions des 23/11, 30/11, 03/12 et 04/12. Les cinq maquettes demandées ont été effectivement consultées : accueils téléphone/ordinateur, Mes passages téléphone/ordinateur, accueil après l'événement.

Lecture des services de passages/comptage et du périmètre des apprenants, des ressources, des routes et des parcours frontend de référence. Les décisions 1 à 9 sont conservées. Les constats portent sur le contrat du plan et son intégration au code existant ; aucun défaut d'un code T-33 déjà exécuté n'est allégué.

## Avis sur les deux sous-points proposés

- **Pas de recherche par nom dans Mes passages : avis favorable.** ENT-07 ne l'impose pas, les maquettes de cette liste n'en montrent pas et les filtres prévus permettent déjà de réduire le périmètre. L'accès à la recherche d'Apprenants reste disponible selon la décision du 30/11. À réexaminer seulement si le volume réel rend la liste difficile à parcourir.
- **Pas de compteur Retenu : avis favorable.** Les trois compteurs du CDC sont conservés ; le filtre de suite donne accès aux passages retenus. C'est un écart explicite à la maquette ordinateur, qui comporte ce quatrième compteur, sans suppression d'une exigence d'ENT-01/07. Consigner ce choix avec les décisions de livraison.

## Constats

### 1. Mineur — Le rang doit être calculé avant les filtres et la limitation aux cinq derniers passages

**Plan :** § 2.1, lignes 28–33 ; tests § 2.3, ligne 45. **Référence existante :** `backend/app/Services/Passages/CompanyMeetings.php`, méthode `number`.

**Problème :** le plan présente une base filtrée puis un calcul par fenêtre ou en PHP sur les passages chargés, sans préciser que le rang porte sur toutes les rencontres non annulées du couple entreprise/apprenant dans l'événement. Une fenêtre appliquée après le filtre de suite ou de statut renumérote les seuls résultats ; un calcul sur les cinq lignes récentes fait de même si une rencontre antérieure n'est plus chargée.

**Scénario :** un apprenant a un premier passage Évalué/Retenu à 09:00 et un second À évaluer/suite vide à 10:00. Avec le filtre `outcome=none`, le second ne doit pas devenir « 1er entretien ». Son écran de détail utilise `CompanyMeetings::number` et affiche actuellement le rang 2. Même principe si le premier passage se trouve hors des cinq derniers passages de l'entreprise.

**Impact :** deux numéros pour la même occurrence selon la page ou le filtre ; confusion entre rencontres légitimes. Les totaux peuvent rester corrects malgré ce défaut de rang.

**Correction minimale :** définir une base complète du couple pour le rang, calculer la fenêtre avant les restrictions d'affichage puis appliquer filtres/statut/limite dans une requête externe, ou charger en lot les informations nécessaires. Conserver l'ordre `started_at, id` et l'exclusion des annulés. Tester un second passage seul après filtrage, un premier passage hors du résumé et des heures identiques avec identifiants distincts ; comparer le rang au détail. Le budget de requêtes doit rester constant.

**Fréquence / report :** concerne les rencontres répétées, cas légitime explicitement pris en charge. Correction locale mais utile aux listes et exports suivants ; à préciser dans T-33 plutôt qu'à reporter comme sans impact.

### 2. Mineur — Le maintien de l'accès au profil sur téléphone nécessite un nouveau point d'entrée

**Plan :** § 3.4, ligne 67 ; § 4, ligne 79. **Code de référence :** `frontend/src/layout/AppLayout.tsx`, branche entreprise, navigation et en-tête mobile.

**Problème :** le plan annonce trois onglets « Accueil · Apprenants · Mes passages » et indique que Profil reste accessible « comme aujourd'hui ». Dans le code actuel, le lien Profil entreprise fait partie de cette même navigation ; l'en-tête mobile entreprise propose la déconnexion, sans autre lien vers le profil. Remplacer l'onglet retire donc son accès mobile courant. Le risque est identifié au § 4, mais sa résolution n'est pas définie.

**Scénario :** à 375 px, après remplacement des trois liens de la barre du bas, chercher à ouvrir `/profil` depuis l'interface entreprise. Le lien auparavant disponible a disparu ; le pied du menu ordinateur est masqué sur téléphone.

**Impact :** régression d'accès à une fonctionnalité existante, sans lien avec le contenu des passages.

**Correction minimale :** conserver les trois onglets validés et préciser un accès Profil visible et accessible, par exemple dans l'en-tête via un bouton de compte. Ajouter un test de navigation mobile qui rejoint réellement le profil, ainsi qu'un contrôle de focus/nom accessible. L'aperçu doit vérifier cet accès, pas seulement la présence des trois nouveaux onglets.

**Fréquence / report :** tous les utilisateurs entreprise sur téléphone sont concernés. Petit ajustement d'intégration à faire dans T-33 ; pas un défaut rare à reporter.

### 3. Suggestion — Expliciter le dernier passage et le nombre affichés dans la vue par apprenant filtrée

**Plan :** décision 4 ; § 2.1, ligne 31 ; § 3.5.

**Ambiguïté :** « sur la même base filtrée » suggère que `meetings` et `last` portent sur les passages correspondant aux filtres. « Dernier passage » peut toutefois être compris comme le dernier du couple, ce que fournit la fiche actuelle. L'ordre d'application du statut par rapport au regroupement mérite un exemple explicite.

**Scénario :** un apprenant a un ancien passage À évaluer et un récent Évalué. Dans l'onglet À évaluer, la ligne groupée doit permettre d'ouvrir le passage à compléter ; utiliser le dernier passage global ouvrirait l'évaluation récente et masquerait le travail restant. Avec une suite filtrée, `meetings` peut également différer du badge global « Rencontré × n » de la fiche sans qu'il s'agisse d'un mauvais comptage.

**Proposition minimale :** préciser « dernier passage correspondant aux filtres et à l'onglet » et « nombre de passages correspondants », puis tester ce couple de statuts et deux suites différentes pour le même apprenant. Les compteurs d'en-tête et d'onglets restent calculés sans l'onglet conformément au choix explicite du plan ; ne pas les remplacer par le nombre de lignes groupées.

**Fréquence / report :** cas normal de rencontres répétées ; précision et test peu coûteux, utiles avant T-61. Aucun défaut exécuté n'est affirmé.

## Points vérifiés sans remarque

- **Périmètre :** événement courant seul, sans historique ni sélecteur, conforme à la décision du 23/11 qui remplace la partie historique du CDC. Non-participation et absence d'événement courant sont explicitement prévues. Une entreprise sans fiche reste un refus 403 comme `companyOf`, distinct de `not_participating`.
- **Après le jour J :** lecture maintenue et libellés de consultation conformes à T-32. La décision du 30/11 laisse aussi Apprenants ouvert tant que l'événement est courant ; ne pas réintroduire ici une restriction aux seuls apprenants rencontrés à partir de l'ancien texte d'ENT-02.
- **Comptage :** `counted()` et le double périmètre entreprise/événement préservent les passages répétés tout en excluant les annulés. `learners` doit compter les identifiants distincts, pas les lignes de passage. `none` couvre absence d'évaluation et `outcome` nul même si d'autres rubriques existent. Joindre les opportunités pour la projection ne doit pas multiplier les passages ni les totaux.
- **Portée des compteurs :** le résumé global est sans filtres ; les compteurs de Mes passages suivent filière/campus/suite, sans le statut d'onglet. L'égalité avec le résumé s'attend donc à filtres vides. Sous filtre, vérifier les mêmes règles de calcul sur des périmètres différents, pas exiger les mêmes nombres. Le badge global doit rester indépendant des filtres ouverts dans la page.
- **Confidentialité et budget :** la nouvelle ressource dédiée est préférable à `PassageResource`, qui charge des informations de fiche/CV et calcule son rang par requête. La liste blanche proposée exclut commentaires, niveaux, contacts et CV. Le test 1/30 passages est pertinent ; l'appliquer aussi à la vue groupée et au résumé, avec plusieurs opportunités par évaluation.
- **Routes et droits :** rôle entreprise et permission de lecture existante `passages.create` sont cohérents avec T-30. La route de détail est déjà contrainte par `whereNumber('id')` ; préserver cette contrainte avec `/summary`. Aucun nouvel identifiant entreprise/événement fourni par le client ne doit élargir le périmètre.
- **Navigation :** filtres et vue dans l'adresse, `listUrl` transmis au même passage et message de retour sont prévus. Étendre `listUrlFrom` aux chemins autorisés exacts et conserver leur requête ; les ouvertures depuis les derniers passages et le bandeau doivent elles aussi préciser l'adresse de retour voulue. Aucune création lors d'un clic Compléter/Modifier/Voir.
- **Invalidations :** les nouvelles clés sont prévues pour démarrage, Terminer, Annuler et ACK d'évaluation. Il faudra effectivement raccorder `onSaved` à leur invalidation : il met actuellement à jour le cache du passage et les libellés, sans appeler `invalidateAfterPassage`. Préserver cette mise à jour et les protections T-32 contre les relectures passives.
- **États d'erreur :** le résumé en échec ne doit pas supprimer l'événement, l'emplacement et le programme déjà chargés. Compléter les tests avec écriture réussie puis échec du rafraîchissement liste/résumé, reprise après Réessayer et réponse retardée d'un ancien filtre. Un résumé inconnu ne vaut pas zéro ; ne pas annoncer silencieusement zéro À évaluer après un 503. Tester aussi les invalidations après démarrage et annulation, en plus de Terminer/sauvegarde déjà listés.
- **Écarts visuels :** suppression du sélecteur d'événement et report de l'export sont explicitement décidés ; trois compteurs et absence de recherche dans cette liste sont acceptables. La note de bas de page devra être adaptée au report de l'export, sans promettre un bouton encore absent.

## Questions au responsable technique

1. Confirmer les deux sous-points proposés : absence de recherche par nom et absence du compteur Retenu. Avis favorable aux deux.
2. Confirmer la lecture de la vue groupée proposée au constat 3, notamment le lien vers le passage À évaluer même lorsqu'un passage Évalué plus récent existe.
3. Préciser la source du contexte événement utilisé par Mes passages et le tableau de bord : le contrat de liste ne contient pas son nom/date. Réutilisation du contexte existant ou ajout d'un contexte minimal à la réponse sont possibles. Il faut pouvoir distinguer avant/après le jour J : `can_write=false` seul ne signifie pas que l'événement est terminé. Garder nom, compteurs et état de participation cohérents lors d'un changement d'événement courant ou d'une erreur de chargement.

## Contrôles locaux et limites

`npx vitest run src/companies`, dans `frontend` : **130 tests réussis, 6 fichiers, 26,41 s, code 0**. Ces tests concernent le socle existant, pas l'implémentation T-33 encore absente. `git diff --check` : réussi, avertissement LF/CRLF sur CURRENT_TASK. Branche et base vérifiées.

Aucun test backend, lint ou build exécuté pour cette revue de plan. Aucune requête ni migration sur `jobdating` ; aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert. Aucun code ni test modifié, aucun commit ni push. Seul livrable : ce rapport.

## Verdict

**Plan validé après corrections mineures.** Le périmètre, les règles de comptage et l'organisation des parcours sont cohérents avec les décisions applicables. Préciser le calcul du rang et maintenir un accès mobile effectif au profil avant réalisation ; clarifier la vue groupée et compléter les tests d'erreurs proposés.
