# Revue du code T-24 — Fiche apprenant côté entreprise

Date : **01/12/2026**, nouvelle exécution de la revue après la demande d'inclure explicitement la refonte du 30/11. Branche : `feature/T-24-fiche-apprenant-entreprise`. Base : `develop`, commit `0f0295c`, également HEAD. Modifications non commitées.

## Périmètre

Revue indépendante du diff avec `develop` et des nouveaux fichiers T-24 : périmètre entreprise, accès CV, contrôleurs, ressource de fiche, routes et journal ; page et fenêtre entreprise, état de liste dans l'URL, pile modale, visionneuse partagée et tests. **La refonte du 30/11 est incluse** : bascule Tableau/Cartes, lignes espacées, cartes cliquables, chargement du CV, fenêtre sans défilement horizontal, styles et animations. `src/companies/ui.tsx` et `src/test/setup.ts` ont été lus et font explicitement partie de la revue. Ces ajouts sont des retours fonctionnels autorisés et documentés dans PROGRESS.

Références : plan T-24 v1.1, décisions 1 à 6, CURRENT_TASK, décisions du 30/11, PROGRESS, CDC ENT-03/RG-CV-01 à 04, RG-ENT-01, PC-15, UX-09, les deux maquettes demandées ; AGENTS.md et CLAUDE.md appliqués. Les décisions métier validées sont conservées.

Aucun code applicatif ni test du dépôt modifié, aucun commit ni push ; seul ce rapport est ajouté. Reproductions complémentaires dans un répertoire temporaire extérieur au dépôt, données et octets PDF fictifs uniquement. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base `jobdating`, aucun appel partenaire. Exclusions respectées.

## Constats

Les constats 1 à 3 de la revue précédente ont été rejoués sur le code actuel : ils restent confirmés. Le constat 4 est ajouté après la vérification visuelle de la refonte dans un navigateur isolé.

### 1. Mineur — Le retour mobile oublie le changement d'événement et conserve l'ancienne page

**Bug confirmé par reproduction React, également sous StrictMode.** Fichier : `frontend/src/pages/CompanyLearnersPage.tsx:67` et `:91` ; état initial relu dans l'URL à `:48`.

Le numéro de page est conservé, mais pas l'événement auquel il correspondait. Au remontage de la liste, `eventId` vaut `null` ; la première réponse de B est donc traitée comme un premier chargement, sans retour en page 1. La condition `eventId !== null` empêche précisément ce retour dans ce chemin.

**Scénario reproductible :** sur mobile, ouvrir la liste de A en page 2, puis une fiche. Pendant cette ouverture, le courant devient B, auquel l'entreprise participe aussi et qui possède au moins deux pages. Revenir à la liste. **Résultat observé :** l'en-tête affiche B, la dernière requête demande toujours `page=2` et l'écran reste « Page 2 sur 2 ». Le plan § 3.4 exige de conserver le retour en page 1 au changement d'événement.

**Impact :** l'entreprise commence au milieu du nouvel événement et peut manquer ses premiers résultats. Les données servies appartiennent bien à B : aucune fuite serveur n'est démontrée. Le test de retour mobile garde le même événement ; celui de changement de courant conserve la liste montée, donc aucun ne détecte cette combinaison.

**Correctif minimal :** conserver avec l'état de retour l'identifiant du dernier événement connu, puis le comparer à la réponse fraîche au remontage ; réinitialiser durablement la page si le courant a changé. Cet identifiant client ne doit jamais choisir le périmètre serveur. Ajouter le test A/page 2 → fiche → B → Retour, avec une page 2 également valide dans B.

**Fréquence et suites :** rare, liée à un changement de courant pendant la consultation mobile. Sans impact structurel démontré sur les tâches suivantes ; le parcours sera toutefois réutilisé par T-30. Report possible si explicitement accepté comme mineur ; correction recommandée dans T-24.

### 2. Mineur — Ouvrir une fiche avant la fin du délai de recherche perd la saisie au retour

**Bug confirmé par reproduction React, également sous StrictMode.** Fichier : `frontend/src/pages/CompanyLearnersPage.tsx:51`, `:75` et `:81`.

L'URL est construite à partir de la recherche stabilisée après 300 ms. La saisie visible peut déjà avoir changé lorsque l'utilisateur ouvre une fiche ; la navigation mobile démonte alors la liste et annule le délai en cours. La valeur visible n'a pas encore été conservée dans l'adresse et n'est pas transmise à la fiche.

**Scénario reproductible :** sur mobile, attendre la liste, saisir `nom5` puis cliquer immédiatement sur la carte visible, avant les 300 ms. Cliquer sur « Retour ». **Résultat observé :** le champ de recherche est vide au lieu de contenir `nom5`. Le test actuel de retour mobile attend explicitement 350 ms avant l'ouverture et reste vert.

**Impact :** perte de la recherche saisie et retour à une liste plus large ; pas de modification des autorisations. Cela contredit la conservation de recherche prévue au § 3.4 du plan.

**Correctif minimal :** conserver la saisie courante avant la navigation, avec filtres et page cohérents, indépendamment du délai utilisé pour lancer les requêtes. Distinguer l'état à restaurer de la valeur stabilisée envoyée à l'API ; conserver le retour en page 1 lorsqu'une nouvelle recherche le requiert. Ajouter un aller-retour avant 300 ms.

**Fréquence et suites :** occasionnel lors d'un enchaînement rapide sur mobile, sans impact établi sur les tâches suivantes ni sur la confidentialité. Report possible comme mineur si accepté.

### 3. Mineur — La fenêtre reste ouverte sur un 404, contrairement au plan

**Écart fonctionnel confirmé par reproduction React.** Fichiers : `frontend/src/companies/CompanyLearnerSheet.tsx:34` et `frontend/src/companies/CompanyLearnerDialog.tsx:91`.

**Scénario reproductible :** sur ordinateur, ouvrir une fiche dont la requête retourne 404, ou retirer l'apprenant puis relire une fiche déjà ouverte. Le composant affiche « Cet apprenant n'est plus disponible » et invalide bien la liste, mais aucun signal ne ferme la fenêtre : `CompanyLearnerDialog` reste monté et la liste demeure inerte derrière.

**Référence :** plan v1.1, § 3.6 : 404 → « fiche fermée sur ordinateur, message sur mobile ». Le test existant de 404 vérifie au contraire le message à l'intérieur du dialogue, sans vérifier sa fermeture.

**Impact :** fermeture manuelle supplémentaire et comportement différent de celui validé. L'ancienne identité et le CV ne restent pas présentés comme disponibles : le masquage des données est correct, sans fuite confirmée.

**Correctif minimal :** remonter l'indisponibilité au parent sur ordinateur, fermer la fenêtre et présenter le message dans la liste ; conserver le message dans la page mobile. Prévoir une destination de focus valide si la ligne d'origine a disparu après relecture. Adapter le test de 404 à ce comportement. Si conserver la fenêtre est voulu, faire valider et documenter cet écart de présentation.

**Fréquence et suites :** occasionnel en cas de retrait, désactivation ou changement de périmètre pendant la consultation. Sans impact sur les tâches suivantes ; report possible comme écart mineur si accepté.

### 4. Mineur — Le tableau fait déborder la page entière à 768 px

**Bug confirmé dans Edge sans interface, avec données fictives et CSS compilée.** Fichier : `frontend/src/pages/CompanyLearnersPage.tsx:331`.

Le tableau est rendu dès `md` dans un conteneur `hidden md:block`, sans défilement horizontal local. Sa largeur minimale peut dépasser l'espace restant à côté de la navigation entreprise. La refonte des cellules espacées et des badges non sécables rend ce cas visible avec des valeurs ordinaires ou longues.

**Scénario reproductible :** afficher la vue Tableau à une largeur de 768 px, avec une ligne fictive comportant nom composé, e-mail long, filière, classe et badge CV. Fermer toute fenêtre. **Mesure observée :** `innerWidth=768`, `document.documentElement.scrollWidth=1000` ; le tableau mesure environ 680 px et son bord droit atteint environ 1 000 px. Le débordement provient du tableau et se reporte sur toute la page. La fenêtre de fiche n'est pas la cause : son propre conteneur reste contenu à cette largeur.

**Impact :** défilement horizontal de l'espace entreprise et colonnes hors écran sur tablette ou ordinateur étroit. Le contrôle à 375 px ne détecte pas ce défaut, car le tableau y est masqué au profit des cartes. Les tests DOM vérifient les contenus et les clics, pas les dimensions CSS réelles.

**Correctif minimal :** contenir le tableau dans un élément de largeur bornée avec `overflow-x-auto`, ou réserver le tableau à une largeur suffisante et utiliser les cartes en dessous. Vérifier à 768/1 024 px avec des noms et e-mails longs que seul le tableau peut défiler et que la largeur du document ne dépasse pas celle de la fenêtre.

**Fréquence et suites :** reproductible dans cette plage de largeur ; pas un problème rare de serveur ou de concurrence. Aucun impact sur les autorisations ou les données des tâches suivantes. Report possible comme défaut mineur si accepté, mais correction recommandée pour la refonte responsive.

## Points vérifiés sans autre remarque

- `CompanyLearnerScope` réutilise la participation au courant et `participatingIn` ; aucun identifiant reçu ne choisit l'entreprise ou l'événement. L'extraction préserve les réponses et les filtres de la liste T-23, les clés et le nombre constant de requêtes des réponses sérialisées.
- Routes de fiche et de lien dans les groupes authentification, session valide, rôle entreprise et permissions prévues. Entreprise sans fiche → 403 ; inexistants et hors périmètre → même réponse 404 générique. `no_cv` est distingué seulement après autorisation. Les routes du personnel restent fermées à l'entreprise.
- `CvAccess` vérifie compte et `cv.view` puis le périmètre entreprise à l'émission et au service ; les autres rôles conservent leur règle. Les pertes de périmètre après émission sont refusées sans consultation journalisée ; autre compte, version remplacée et fichier illisible sont couverts.
- Ressource de fiche distincte : identité autorisée, seules compétences actives triées, seules métadonnées `version`, `added_at`, `source` pour le CV. Aucune CNIE, téléphone, chemin, empreinte, évaluation, historique ou auteur CV sérialisé. Ressource de liste inchangée.
- Journal : une ligne `cv.viewed` pour l'aperçu et une `cv.downloaded` pour le téléchargement, entreprise déduite côté serveur et nom conservé en instantané, utilisateur et apprenant corrects, version/date présentes. Aucun enregistrement à l'émission du lien ni après les refus testés. Fichier illisible sans ligne ; panne du journal sans envoi de PDF. Journal du personnel sans champs entreprise.
- Fiche/CV après le jour J et compétences actives conformes aux décisions du 30/11. Lien relatif signé, compte/version liés, expiration et renouvellement borné T-21 conservés ; service PDF privé et isolé. Aucune création de passage ni ouverture d'évaluations dans ce diff.
- Propriétaire CV primitif et clé apprenant/version ; une relecture de fiche inchangée ne recharge pas le PDF, une nouvelle version remonte la visionneuse. `onOutdated` relit fiche et liste ; une erreur de périmètre n'est pas renouvelée en boucle.
- Échap traite la couche supérieure ; premier appui quitte le plein écran, second ferme la fenêtre. Piège de Tab, restauration du focus, remise à zéro d'`inert` et démontage pendant le plein écran passent avec le vrai `CvViewer`, pdf.js simulé, y compris sous StrictMode. La modification partagée conserve les tests de visionneuse du personnel et de « Mon CV » verts.
- Lignes/cartes cliquables avec bouton nommé pour le clavier, titre de fenêtre, action d'entretien réellement désactivée et expliquée. Retour mobile nominal avec recherche stabilisée, filtre et page 2 conservés ; arrivée directe avec retour vers la liste. Une seule présentation de fiche choisie au clic.
- Les ajouts visuels, la bascule Tableau/Cartes et les animations réduites sont documentés comme retours autorisés ; aucune dépendance ajoutée. Les passages légitimes multiples, statistiques et exports ne sont pas modifiés.
- `ui.tsx` : icônes SVG décoratives masquées aux lecteurs d'écran, avatars décoratifs accompagnés d'un nom visible, états de chargement avec rôle et nom accessibles. Les animations emploient `motion-safe`. Aucun rendu HTML brut ni source de données supplémentaire introduit par ces composants.
- `test/setup.ts` : `asyncUtilTimeout: 3000` allonge l'attente des requêtes de test `findBy`/`waitFor` ; il ne supprime aucune assertion et ne change ni les faux timers ni le délai de recherche de l'application. Ce réglage n'apporte toutefois aucune couverture CSS supplémentaire ; le constat 4 exige une vérification navigateur.

## Validation et limites

### Exécuté pendant cette revue

- Branche/base vérifiées ; diff suivi et nouveaux fichiers examinés ; contrôle des espaces du diff suivi sans erreur, avertissements LF/CRLF uniquement.
- `docker ps` avant les tests : seulement MySQL et Mailpit, aucun conteneur de tests actif. Une seule commande backend exécutée ; configuration PHPUnit vérifiée avec `APP_ENV=testing`, `DB_DATABASE=jobdating_test`. Stockage CV isolé par les tests, PDF construits par `FakePdf`.
- `docker compose run --rm -T php php artisan test tests/Feature/Companies tests/Feature/Cv/CvConsultationTest.php` : **116 tests réussis, 783 assertions**, code de sortie 0, **218,86 s** au passage du 01/12. Inclut fiche entreprise, liste T-23, non-régression Companies et consultation T-21.
- `npm.cmd run test -- src/companies src/cv src/layout` : **91 tests réussis, 8 fichiers**, code de sortie 0, **21,93 s** au passage du 01/12.
- Rejeu temporaire **sous StrictMode**, incluant les trois reproductions des constats précédents et les deux tests existants de plein écran/démontage : **5 réussis, 9 désélectionnés**, code de sortie 0, **15,35 s**. Le composant `CvViewer` est réel ; seuls pdf.js et les réponses réseau fictives sont simulés. Les trois reproductions affirment les comportements erronés pour les démontrer, pas des corrections.
- **Contrôle navigateur réel isolé du 01/12** : Edge en mode sans interface, profil temporaire, bundle de fixture statique reprenant les composants actuels et leurs classes CSS ; nom/e-mail longs fictifs, API entièrement simulée et PDF construit par `FakePdf::classic`, rendu par le vrai pdf.js. Aucun serveur Laravel ni base métier utilisé. La compilation de cette fixture est distincte du build complet du projet.
- Fenêtre de fiche mesurée à 768, 1 024, 1 280 et 1 440 px : largeur de défilement de son conteneur égale à sa largeur visible, respectivement 720, 976, 1 024 et 1 024 px. Le défilement interne de l'aperçu PDF est distinct du conteneur de fenêtre. Le débordement du document à 768 px est attribué au tableau, constat 4.
- Sur cette fixture, bascule Tableau/Cartes et mémorisation vérifiées ; plein écran puis premier Échap → une fenêtre restante et focus sur « Ouvrir en plein écran » ; second Échap → aucune fenêtre, aucun enfant de `body` inerte, focus rendu au bouton de la ligne. À **375 px**, fiche mobile avec noms/e-mail longs : largeur du document **375 px**, sans débordement horizontal observé.
- Captures et scripts conservés hors dépôt dans le répertoire temporaire de revue. Les deux maquettes restent les références examinées ; aucune recette sur données réelles ni téléchargement vers le dossier utilisateur effectué. Les mesures retenues proviennent de la fixture statique, après exclusion d'un premier serveur de développement perturbé par les fichiers du profil temporaire du navigateur.

### Communiqué dans PROGRESS, non rejoué intégralement

Pint et PHPStan sans erreur ; backend complet **684 tests réussis, 3 682 assertions**, code de sortie 0 ; derniers contrôles frontend : lint, **184 tests** (deux passages complets consécutifs) et build réussis. Recettes navigateur ordinateur/mobile, rendu pdf.js réel et ouverture des cartes communiqués par l'implémenteur. Les protections annoncées vérifiées rouges n'ont pas été retirées pendant cette revue.

Les suites complètes, l'analyse statique, le lint et le build complet du projet n'ont pas été relancés ici. PROGRESS signale la fragilité antérieure d'une attente frontend T-20 ; le délai global de test est désormais de 3 s. Aucun échec de cette nature pendant la suite ciblée de cette revue. La recette visuelle isolée couvre les largeurs et les interactions précisées, sans certifier tous les états de la page.

Pas de test de charge ni de validation d'une API partenaire. Le scénario de session expirant pendant les deux couches n'a pas été reproduit de bout en bout : la validité de session relève du middleware existant, et le nettoyage des couches a été exercé par démontage sous StrictMode. Aucun défaut d'autorisation ou de confidentialité confirmé dans le périmètre examiné.

## Verdict

**À fusionner après corrections mineures.** Le périmètre serveur, la journalisation et l'intégration de la visionneuse sont satisfaisants dans les contrôles réalisés. Les trois constats précédents restent applicables ; ajouter la correction du débordement du tableau à 768 px. Corriger ces quatre points ou consigner les reports/écarts acceptés. Aucun défaut bloquant ou majeur confirmé.
