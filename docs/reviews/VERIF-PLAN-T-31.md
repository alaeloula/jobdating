# Vérification du plan T-31 — version 1.2

Date : 04/12/2026. Version examinée : **1.2**. Branche : `feature/T-31-evaluation`. Base : `develop`, `ba6f7695b3d9f0fa42df52c3a0c4e71d27552647`. Plan et documents de revue non commités.

Vérification courte selon le prompt, `AGENTS.md`, `CLAUDE.md`, les deux revues précédentes et `CURRENT_TASK.md`. Les décisions **1 à 14 sont acquises**. Lecture du plan, des références CDC pertinentes, du routeur installé, des gardes et des tests existants ; sonde locale isolée. Aucune implémentation T-31 n'est approuvée ici.

## Suivi des deux constats

| Constat de la contre-revue | État | Vérification dans la v1.2 |
| --- | --- | --- |
| 1 — Identifiant de sauvegarde non lié au passage et au contenu | **Corrigé** | Décision 10, §2.1 et §2.2 étapes 2/8 : unicité par utilisateur, passage et empreinte canonique comparés, 422 `save_id_conflict` sans écriture en cas de différence. La lecture verrouillante du marqueur précède toute création d'évaluation. Collision concurrente : rollback puis nouvelle transaction et même contrôle. Les tests §4 couvrent autre passage successif/simultané, autre contenu, ordre différent des ensembles et renvoi sans changement. |
| 2 — Blocage de navigation incompatible avec le routeur actuel | **Corrigé** | Décision 14, §3.3/3.5 : remplacement explicite de `BrowserRouter` par `createBrowserRouter` et `RouterProvider`, route `*` conservant les routes descendantes. La sonde avec la version installée confirme que `useBlocker` fonctionne dans cette structure. Les tests de l'entretien passent à `createMemoryRouter` ; les autres tests peuvent conserver `MemoryRouter` tant qu'ils ne rendent pas le composant utilisant ce hook. |

## Nouveaux constats

Aucun nouveau défaut évident identifié dans le plan révisé. Aucun constat à reporter dans `docs/ERREURS_A_CORRIGER.md`.

## Points vérifiés sans remarque

**Identité et reprise.** Le marqueur reste enregistré même pour une sauvegarde acceptée sans changement. Le renvoi identique rend l'état actuel sans réappliquer d'anciennes valeurs ni produire de journal. L'empreinte doit être celle des rubriques effectivement envoyées, après normalisation déterministe : les effets automatiques dépendant de l'état courant ne doivent pas modifier l'identité d'un renvoi identique. Distinguer champ omis et champ explicitement nul, et trier les ensembles, applique le contrat décrit au §2.1. Les scénarios backend annoncés restent à exécuter.

**Effacements et refus 422.** §2.2 étapes 4/5 : retirer implicitement les opportunités ou le recruteur est permis ; envoyer explicitement une association incompatible est refusé. `recruiter_id: null` avec une demande inactive est explicitement accepté. §3.2 : une 422 annule tout le PATCH, puis les rubriques valides de cette requête sont remises en file avec un nouvel identifiant, sans écraser une saisie plus récente. Cela corrige la perte possible des champs valides de la requête refusée.

**Préférence recruteur.** §2.2 étape 6 : `last_recruiter_id` ne change que sur un choix explicite non nul dans une demande active, après relecture sous verrou. Commentaire, désactivation et reprise ne changent pas cette préférence. Le test de deux passages choisissant des recruteurs différents est prévu.

**Verrous et heure limite.** §2.1/2.2/4 : clés étrangères explicitées, marqueur avant évaluation, validation sur les lignes verrouillées, heure après le dernier verrou susceptible d'attendre, entreprise comprise, et recalcul après reprise. Les tests à minuit et contre le renommage T-11 / l'ajout d'un recruteur sont annoncés. L'ordre des étapes numérotées ne doit pas être traduit en une lecture définitive de l'heure avant les verrous ultérieurs : le texte impose bien le contrôle final après leur acquisition. Les reprises doivent annuler aussi marqueur et audit ; aucune absence d'interblocage réel n'est déduite de cette lecture de plan.

**Routeur et tests existants.** `frontend/src/App.tsx` utilise encore `BrowserRouter` ; `AppRoutes.tsx` contient les routes déclaratives, gardes, `Outlet` et redirections `Navigate`. Ces éléments peuvent rester descendants de la route `*` proposée. `useBlocker` utilise le contexte du routeur de données, disponible aussi dans ces pages descendantes. Aucun besoin de convertir toutes les routes en objets n'est démontré pour cette tâche.

`frontend/src/companies/interview.test.tsx:89` utilise actuellement `MemoryRouter` et rend effectivement l'entretien : il est donc inclus dans les tests à migrer au §3.5, y compris ses scénarios Démarrer/Reprendre. À l'inverse, le montage de `frontend/src/auth/auth.test.tsx:62` peut conserver `MemoryRouter` pour ses pages sans blocage. Le simple import de `AppRoutes` ne monte pas toutes les pages. La suite frontend complète et la recette des routes authentifiées restent nécessaires après migration ; la sonde ne valide pas l'authentification réelle.

**Départ et finalisation.** Le commentaire est mis en file immédiatement, la grille figée et les confirmations attendues avant Terminer. L'échec empêche Terminer. Le blocage interne couvre les départs SPA et reste distinct de `beforeunload`. L'exemption du départ automatique après succès et le cas où la file se vide pendant la confirmation sont prévus ; leur comportement applicatif reste à tester.

**Confidentialité et références.** Rôle et périmètre serveur, projection sur liste blanche et exclusion des routes apprenant restent explicites. La référence aux coordonnées des recruteurs est maintenant **RG-EVA-15**. Aucun changement contraire aux règles CDC examinées n'a été identifié.

## Vérifications locales et limites

Sonde exécutée hors dépôt : `%TEMP%\jd31-router-v12-probe.cjs`, avec React, React DOM, JSDOM et **React Router 7.18.5 installés dans le projet**. Structure testée : `createMemoryRouter([{ path: '*', element: <AppRoutes /> }])`, routes descendantes, garde avec `Outlet`, page avec `useBlocker`.

Résultat : **6 contrôles réussis**, code de sortie 0 :

1. Accès direct à la page descendante d'entretien sous la garde.
2. Lien bloqué, puis refus du départ conservant l'adresse.
3. Appel `navigate` bloqué, puis départ confirmé.
4. Retour d'historique (`POP`) bloqué, refusé, puis confirmé.
5. Redirection descendante avec `Navigate`.
6. Départ sans blocage quand les changements sont confirmés.

Branche, base et état du dépôt vérifiés. `git diff --check` réussit, avec avertissement LF/CRLF sur `CURRENT_TASK.md`. Aucun test applicatif backend/frontend, aucune simulation MySQL de concurrence ni recette dans un vrai navigateur exécutés. Les tests du §4 sont des engagements d'implémentation, pas des résultats acquis.

Aucun vrai CV, fichier Téléchargements, classeur ou `.env` ouvert ; aucune interrogation de `jobdating`. Exclusions respectées. Seul ce rapport est ajouté au dépôt ; aucun code modifié, aucun commit ni push.

## Verdict

**Plan validé.** Les deux constats résiduels sont corrigés et la stratégie de routage est réalisable avec la version installée. Cette validation permet de passer à l'implémentation ; elle ne vaut pas approbation du futur code sans résultats de tests locaux.
