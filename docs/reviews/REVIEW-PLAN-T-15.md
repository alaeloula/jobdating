# Revue du plan T-15 — Programme de l'événement

Date : **01/12/2026**. Plan examiné : **v1.0**. Branche : `feature/T-15-programme`. Base : `develop`, **c179972**, également HEAD. Documents non commités ; aucun code T-15 encore livré.

## Références et périmètre

Lecture de PLAN-T-15, CURRENT_TASK, de la nouvelle décision du 01/12 et des décisions du 23/11 ; comparaison avec ADM-08, RG-PRG-01 à 03, APP-00, APP-01, ENT-01, la matrice des droits et le modèle `event_program_items`. Maquette `admin-02-evenement-programme.png` ouverte et examinée.

Code de référence examiné : contrôleurs Event/MyEvent, services Event/EventParticipation, modèle Event, permissions/rôles et actions d'audit, routes, tests Events et leur mécanisme de concurrence ; pages Events/LearnerDay/CompanyHome, API Events, routage et menu AppLayout. Les décisions 1 à 4 ne sont pas remises en cause.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Autres exclusions du prompt respectées.

## Avis sur les propositions 5 à 9

| Décision proposée | Avis |
|---|---|
| **5 — Heures sans date** | **Favorable.** L'événement porte déjà sa date et dure une journée. Définir des heures locales de cette journée, en `HH:MM`, avec validation stricte de `00:00` à `23:59`, sans secondes ni conversion de fuseau dans React. La règle fin > début exclut les créneaux traversant minuit ; les durées MySQL TIME négatives ou supérieures à 23 h ne sont pas des heures acceptables ici. |
| **6 — Ordre horaire, sans déplacement manuel** | **Lecture acceptable d'ADM-08, à faire confirmer.** Un programme sans chevauchement est naturellement ordonné par début. Modifier l'horaire change son rang : cela peut constituer le « réordonne » du CDC. En revanche, le CDC ne dit pas explicitement que le réordonnancement manuel est exclu ; ne pas présenter cette interprétation comme une décision déjà validée. La maquette montre Modifier/Supprimer, sans commande de déplacement. Aucun besoin démontré de colonne de position ni de glisser-déposer. |
| **7 — Contigus permis** | **Favorable.** Le prédicat strict prévu autorise une frontière commune sans durée partagée. Les exemples 12:30–12:45 puis 12:45–14:15 sont cohérents avec RG-PRG-01 et RG-PRG-02. |
| **8 — Archivé en lecture seule ; terminé modifiable** | **Favorable.** L'archivage en lecture seule prolonge la décision du 23/11 et le service existant. Aucun texte cité n'impose de figer le programme dès la fin de la journée. Distinguer les deux états dans les tests des trois mutations. |
| **9 — Page CME/Direction sur le courant** | **Favorable comme choix d'interface, à confirmer.** Cela donne un point d'entrée à deux rôles qui n'ont pas `events.manage`. Les routes de consultation par identifiant restent, selon le plan, ouvertes à l'administration, à la CME et à la Direction pour tout événement. Le choix de la page courante ne doit pas devenir implicitement une nouvelle restriction serveur de la CME aux seules mutations du courant. |

## Constats

Les constats concernent des précisions du **plan**, pas des bugs confirmés dans un code T-15 inexistant. Aucun blocage de conception établi.

### 1. Mineur — Expliciter le contrôle de rôle en complément de `program.view`

**Plan : § 2.3 et § 4**, lignes **38–40, 59** ; références `backend/app/Enums/Role.php`, `backend/routes/api.php`, `frontend/src/AppRoutes.tsx`.

**Problème :** l'intention est correcte — entreprise et apprenant refusés sur `/events/.../program` — mais la permission nommée sur les routes, `program.view`, appartient aux **cinq rôles**. Son middleware seul ne produit donc pas les refus annoncés. À l'inverse, placer les nouvelles routes dans le groupe existant `events.manage` bloquerait la CME et la Direction. Le plan n'indique pas encore comment combiner ces contraintes.

**Scénario à prévenir :** un apprenant appelle `GET /events/{autreEvenement}/program` ou `/events/current/program`. Avec seulement `program.view`, la lecture contournerait la vérification d'inscription des réponses `/me/...`. Aucun contournement actuel n'est affirmé : ces routes ne sont pas encore écrites.

**Correction minimale :** annoncer explicitement la combinaison permission + contrôle des rôles/policy sur les routes de lecture administratives, hors du groupe `events.manage`. Pour les mutations, utiliser `program.manage` et vérifier le rattachement `{item}` à `{id}` ; ne jamais permettre de déplacer un élément via un `event_id` fourni dans le corps. Tester les cinq rôles sur les deux lectures et les trois mutations, avec inscription ou non au courant. Pour le menu `/programme`, ne pas utiliser `program.view` seul comme condition puisque les participants ont aussi cette permission.

**Impact et fréquence :** ambiguïté d'implémentation courante, avec conséquence possible sur le périmètre visible ; préciser maintenant. Pas un cas rare sans impact reportable après publication. Harmoniser aussi CURRENT_TASK, qui parle encore d'une gestion administrateur/CME dans « Événements », avec la répartition des pages des décisions 1–4 du plan.

### 2. Mineur — Compléter le protocole de mutation sous verrou et ses tests

**Plan : § 2.2 et § 4**, lignes **29–34, 60–66** ; références `EventService::archive/delete`, `EventParticipationService::lockWritable` et `EventConcurrencyTest`.

**Problème :** le verrou de la ligne événement est un bon choix et suffit à sérialiser les ajouts si la vérification de chevauchement lit l'état validé après son acquisition. Le plan ne mentionne toutefois ce verrou que pour ajout/modification, et son seul test concurrent oppose deux ajouts. La suppression, l'archivage simultané et la reconstruction d'un PATCH partiel restent à préciser.

**Scénarios à prévenir :** sur un créneau 09:00–10:00, deux PATCH préparés depuis cet état demandent respectivement un début à 09:30 et une fin à 09:15. Chaque changement serait valide contre l'ancienne paire ; la paire finale ne l'est plus. La validation doit porter sur les valeurs fusionnées avec le créneau **relu après le verrou**, même si une validation de format a déjà eu lieu. Autre cas : un DELETE contrôle l'archivage avant la transaction et supprime ensuite un créneau après l'archivage concurrent.

**Correction minimale :** préciser pour **POST, PATCH et DELETE** : transaction, verrou événement en premier, relecture de son état, puis du créneau rattaché pour PATCH/DELETE ; fusion des champs partiels et contrôle des règles dans cette transaction. Ne pas établir une ancienne vue de lecture des créneaux avant d'attendre le verrou. Conserver l'ordre de verrous événement → créneau, cohérent avec les services existants. Réutiliser leur stratégie de reprise des interblocages et réponse 409 après épuisement ; pas besoin de verrou global `event_locks` pour une simple mutation du programme.

Ajouter au test de deux ajouts une modification concurrente affectant l'intervalle et une écriture face à l'archivage ; vérifier aussi le DELETE archivé. Tester la suppression autorisée d'un événement : cascade du programme, plus aucune lecture/mutation de ses éléments, sans élargir les conditions existantes de suppression des événements. L'audit de la mutation doit être dans la même transaction et ne pas survivre à son annulation.

**Impact et fréquence :** concurrence occasionnelle mais structurante pour RG-PRG-01/02 et la lecture seule. Ce n'est pas un défaut démontré du protocole proposé ; c'est une couverture incomplète à expliciter avant de coder, sans report conseillé.

### 3. Mineur — Transformer les états frontend annoncés en tests de transitions

**Plan : § 3 et § 4**, lignes **49–54, 68** ; références `events/api.ts`, `LearnerDayPage.tsx`, `CompanyHomePage.tsx`, tests frontend Events.

**Problème :** « réponse tardive ignorée » et « erreur + Réessayer » sont annoncés, mais les tests listés portent surtout sur des états isolés. Le programme sera affiché dans plusieurs caches et un formulaire pourra rester ouvert pendant un changement d'événement ou son archivage. L'accueil entreprise conserve déjà les anciennes données lorsqu'un rafraîchissement échoue ; son nouveau programme hériterait de ce comportement sans politique explicite.

**Scénarios :** l'administrateur ouvre un brouillon sur A puis sélectionne B ; une réponse de A arrive après celle de B. Ou la CME apprend que le courant a changé pendant l'édition. Ou une mutation aboutit, mais le rechargement de la liste échoue : la traiter comme un échec de création pourrait encourager une nouvelle soumission. Enfin, après succès `null` puis erreur, les branches « sans données » et « données anciennes » doivent rester exclusives, comme corrigé en T-45.

**Correction minimale :** préciser l'identité des requêtes par événement, la remise à zéro du brouillon/confirmation/erreurs au changement d'identifiant et l'absence de données de A modifiables dans B. Invalider les lectures administratives, le courant et les deux réponses `/me/...` après une mutation, même si son ancien formulaire n'est plus affiché. Distinguer mutation refusée et mutation réussie suivie d'un échec de lecture ; conserver les saisies sur 422/409 utiles à corriger.

Ajouter les transitions succès → erreur → nouvel échec → succès avec liste différente ou `null`, `null` → erreur, et changement d'événement pendant lecture/écriture. Vérifier la disparition des avertissements, une seule alerte/action de reprise, l'absence de notification tardive dans B et la lecture seule après archivage. Pour une réponse réussie avec programme vide, choisir explicitement l'affichage du message « Le programme sera bientôt publié » ; aucun message de publication si aucun événement n'est accessible. Tester le menu et l'accès direct Direction/CME séparément des contrôles serveur.

**Impact et fréquence :** situations usuelles de réseau ou de navigation, avec risque d'afficher/modifier le mauvais contexte. Précision utile dès cette tâche et pour les écrans participants ; pas un cas rare sans incidence à repousser.

### 4. Suggestion — Fixer le contenu durable des traces d'audit

**Plan : § 2.2 et § 4**, lignes **34, 64** ; référence `backend/app/Services/AuditLogger.php` et `AuditAction`.

Les trois actions et leur catégorie sont prévues, mais pas leur contenu exact. Deux éditions peuvent avoir un créneau « Accueil » à la même heure ; après suppression du créneau ou de l'événement, leurs relations ne permettront plus de reconstituer le contexte depuis la base.

**Précision proposée :** conserver l'identifiant du créneau et l'identité de l'événement dans le contexte/sujet de la trace, avec les champs pertinents avant/après, dont horaires, salle et intervenants. Création : nouvelles valeurs ; suppression : anciennes valeurs ; modification : changements effectifs. Prévoir les libellés des nouvelles actions dans `AuditAction`, pas seulement leur valeur technique. Une mutation refusée ou annulée ne doit pas produire une trace de succès. Tester le contenu et le maintien de sa lisibilité après suppression, sans exiger une trace individuelle pour chaque ligne supprimée par la cascade de l'événement.

**Impact et fréquence :** qualité de traçabilité, notamment sur les éditions suivantes ; aucun bug actuel ni fuite supposée. Peut être précisé pendant l'implémentation, sans bloquer les autres tâches.

## Points vérifiés sans autre remarque

- Le prédicat de chevauchement couvre intersection partielle, inclusion et égalité, exclut le créneau courant en modification et permet les contigus. Il doit rester limité au même événement ; deux programmes d'événements différents peuvent partager les horaires.
- La nouvelle décision autorise salle et intervenants comme **textes facultatifs destinés aux participants**. Le plan n'invente pas de relation avec les recruteurs ni de carnet de contacts. Projeter les sept champs annoncés explicitement et rendre les textes comme du texte, sans interprétation HTML.
- La clé étrangère en cascade et l'index événement/début conviennent à cette petite liste. Le programme ne doit pas compter comme un passage ni bloquer à lui seul la suppression d'un événement autrement supprimable. Aucun lien avec statistiques, évaluations ou rencontres multiples n'est nécessaire.
- L'ajout à `learnerView` doit intervenir après sa vérification d'inscription ; l'ajout à `companyView` après la vérification de participation au courant. Les réponses `null` restent `null`, même si un autre événement possède un programme. Ne pas ajouter de sélecteur historique aux participants.
- `companyView` réutilise actuellement `credentialsContext` et la projection d'emplacement, également utilisée pour les fiches de connexion : enrichir la réponse d'accueil au bon niveau afin de ne pas modifier involontairement ce contrat partagé.
- La CME n'a pas `events.manage`, la Direction non plus ; la nouvelle page et sa lecture du courant évitent de leur ouvrir la gestion des événements. Les boutons seuls ne constituent pas l'autorisation de modification.
- Aucun changement du rôle, de l'année scolaire, du statut calculé ou de la date des événements n'est requis. La saisie des huit créneaux réels reste une recette du responsable technique, sans seeder de données métier ni accès à la base locale pendant cette revue.
- Pour la recette à 375 px, inclure libellés/salles/intervenants longs, mots sans espace, description à sa borne et plusieurs lignes ; vérifier formulaire, confirmation de suppression et erreurs, pas seulement la liste nominale. Le nombre réduit de créneaux ne justifie pas de pagination.

## Validation et limites

Lectures locales, contrôle de branche/base, diff des documents et examen de la maquette. **Aucun test exécuté pendant cette revue de plan** ; aucun code T-15 n'existe à valider. Aucune recette authentifiée ni mesure de concurrence réalisée.

Résultats de départ **communiqués dans PROGRESS, non rejoués ici** : frontend lint, **192 tests** et build réussis ; backend Events **84 tests réussis** lors de la contre-revue T-45 ; dernière suite backend complète **692 tests réussis, 3 712 assertions**, antérieure à l'ajout du test de plafond T-45. Ils concernent l'existant, pas T-15. Ils ne constituent pas une autorisation de fusion de la future implémentation.

Après implémentation, communiquer les tests T-15 et de non-régression, dont les vrais tests MySQL de concurrence, puis les contrôles complets prévus ; une seule suite backend à la fois sur la base de test, après vérification des processus Docker.

## Questions au responsable technique

- Confirmer les propositions **5 à 9**, en particulier la décision **6** comme interprétation de « réordonne » : changement de l'ordre par modification des horaires, sans déplacement manuel indépendant.
- Confirmer que la page CME/Direction centrée sur le courant est un choix d'interface ; les droits par identifiant restent ceux décrits au § 2.3. Aligner CURRENT_TASK sur la page Programme pour la CME.

Les décisions 1 à 4 et l'ajout salle/intervenants restent acquis. Aucune autre décision métier bloquante identifiée ; les précisions techniques peuvent être intégrées au plan sans nouvelle fonctionnalité.

## Verdict

**Plan validé après corrections mineures.** Le modèle, la règle de chevauchement et le verrou événement proposés sont adaptés. Préciser les contrôles de rôle, les mutations sous verrou et les transitions frontend ; formaliser les propositions métier 5 à 9 avant implémentation. Ce verdict porte uniquement sur le plan.
