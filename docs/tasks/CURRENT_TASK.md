# Tâche courante – T-34 (JD-31) : test de bout en bout du parcours entreprise sur mobile (375 px)

Branche : `feature/T-34-e2e-mobile` (base `develop`, `d54d709`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint S4 « Rencontre et évaluation ».

## Références

- CDC V2 : **11.1** (« tests de bout en bout des parcours de la section 6.5, au minimum le parcours entreprise du jour J ») ; **6.5** « Entreprise, le jour J » ; ENT-01 à ENT-07.
- ARCHITECTURE 1.2 : tests frontend « **Playwright** pour le parcours entreprise de bout en bout » (§ outils, choix **proposé**, ARCH-02) ; « Test de bout en bout Playwright du parcours entreprise du jour J : avant chaque mise en production » (§ CI).
- DECISIONS : 23/11 (événement courant), 30/11, 03/12 (T-30), 04/12 (T-31, T-32), 07/12 (T-33).
- Code : parcours livré par T-04 (connexion), T-23 / T-24 (liste, fiche, CV), T-30 à T-33 (passage, grille, compléter / modifier / annuler, « Mes passages », tableau de bord).

## Ce que dit la référence (parcours 6.5, entreprise, jour J)

1. Connexion sur mobile → accueil de l'événement en cours.
2. Recherche de l'apprenant par nom ou e-mail → fiche avec son CV validé.
3. « Démarrer l'entretien » → suite envisagée, niveaux, commentaire → « Terminer l'entretien ».
4. Interrompue, l'entreprise reprend plus tard le passage « À évaluer » avec « Compléter ».
5. Fin de journée → « Mes passages » → vue par apprenant → export Excel (**T-61**, pas encore livré).

## But de la tâche

Un test **automatique** qui pilote un **vrai navigateur à 375 px** contre l'application **réelle** (API Laravel, base de **test**, session et CSRF Sanctum, écran React), sans faux serveur, et rejouable avant chaque mise en production. Les tests Vitest (faux serveur) et PHPUnit (serveur seul) restent en place ; ce test vérifie la **chaîne complète**.

## Points à trancher (proposés le 07/12)

1. **Outil : Playwright** (`@playwright/test`, dépendance de **développement**, avec le navigateur Chromium téléchargé par Playwright). Nouvelle dépendance : **accord requis** ; vaut validation de ce choix « proposé » d'ARCHITECTURE (ARCH-02). Un seul navigateur (Chromium, profil téléphone 375 × 812).
2. **Données** : un seeder **dédié et fictif** (`E2eSeeder`) sur une base **`jobdating_e2e`** séparée (jamais `jobdating`, ni `jobdating_test` utilisée par PHPUnit) : un événement courant **daté du jour où le test tourne** (le parcours exige le jour J), une entreprise participante avec ses identifiants, 2 à 3 apprenants inscrits dont un avec un **CV PDF factice** généré, les valeurs de référentiels nécessaires (suites, opportunités, étiquettes). Base remise à zéro au début de chaque exécution (`migrate:fresh --seed`).
3. **Parcours couvert** (6.5 étapes 1 à 4, plus T-32 / T-33) : connexion → tableau de bord → recherche → fiche + CV → Démarrer → grille (suite, opportunité, niveau, commentaire) avec sauvegarde automatique → Terminer → « Mes passages » (« Évalué », compteurs) → Modifier → Enregistrer ; second apprenant : Démarrer, quitter (reste « À évaluer »), **Compléter** depuis « Mes passages », Terminer ; troisième passage annulé ; retour au tableau de bord (« 2 passages », le troisième étant annulé ; compteurs justes) ; vue par apprenant. **Export : hors périmètre** (T-61), ajouté au test avec T-61.
4. **Où et comment il tourne** : commande locale unique (`npm run e2e`) qui démarre l'API (`php artisan serve` dans le conteneur, sur la base e2e) et Vite, puis lance Playwright. **CI** : nouveau job GitHub séparé, à la demande et sur `main` (pas à chaque push, pour ne pas allonger la CI de chaque PR) — ou à chaque PR si tu préfères.
5. **Sur échec** : capture d'écran et trace Playwright conservées (artefact CI, dossier local ignoré par git). Aucune donnée réelle dans ces traces (seeder fictif uniquement).

## Hors périmètre

- Export (T-61) ; parcours CME, administrateur, apprenant (autres tâches) ; tests de charge ; corrections fonctionnelles autres que celles qu'éventuellement révèle le test (signalées d'abord).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
- Nouveau : `npm run e2e` (après validation du point 1)
