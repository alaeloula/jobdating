# Plan T-31 (JD-28) — Grille d'évaluation avec sauvegarde automatique

Version 1.2 — 04/12/2026. Branche `feature/T-31-evaluation` (base `develop`, `ba6f769`).

Références : `docs/tasks/CURRENT_TASK.md` (points 1 à 6 validés le 04/12) ; CDC ENT-05, RG-EVA-01 à 10, RG-PAS-11, ENT-04 « perte de connexion », PC-23, PC-40, PC-42, modèle 8.2 (`evaluations`, `evaluation_opportunities`, `evaluation_tags`) ; présentation V2 évolution 1 (rubrique 6, RG-EVA-11 à 15, matrice des droits page 10) ; DECISIONS du 16/11 et du 03/12 ; maquettes entreprise-05, entreprise-ordi-03 ; contrat `TagUsage` (T-02) ; `PassageService` (T-30).

**Changements depuis la v1.0** (revue Codex `docs/reviews/REVIEW-PLAN-T-31.md`, « Plan à revoir », corrections validées le 04/12) : décisions 7 à 9 confirmées (référence de la 8 corrigée : RG-EVA-13) ; nouvelles décisions 10 à 13 ; constat 1 → identifiant de sauvegarde (§2.1, §2.2, §3.2) ; constat 2 → refus 422 limité à la rubrique (§2.2, §3.2) ; constat 3 → finalisation avant Terminer et protection de départ (§3.3) ; constat 4 → contrôles de l'ajout d'un recruteur (§2.3) ; constat 5 → doublons sérialisés (§2.3) ; constat 6 → ordre des verrous des référentiels (§2.4) ; constat 7 → dernier recruteur choisi (§2.1, décision 13).

**Changements depuis la v1.1** (contre-revue `docs/reviews/CONTRE-REVUE-PLAN-T-31.md`, « Plan à revoir », corrections validées le 04/12) : constat 1 → identifiant de sauvegarde lié au passage et au contenu (décision 10, §2.1, §2.2 étape 2) ; constat 2 → routeur de données pour le blocage de navigation (décision 14, §3.3, §3.5) ; précisions : effacement explicite du recruteur accepté, rubriques valides d'une requête refusée remises en file, `last_recruiter_id` changé seulement sur un choix, jour J après le dernier verrou (entreprise comprise), clés étrangères, tests contre le renommage d'une entreprise, RG-EVA-15.

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Périmètre | Grille complète (rubriques 1 à 6) sur l'écran d'un passage **« À évaluer »**, le jour J. Passage « Évalué » : évaluation **en lecture**. Modifier / Compléter : T-32 / T-33. Suivi CME : T-44 (T-31 enregistre la demande et le recruteur) | validé 04/12 |
| 2 | Sauvegarde | Une écriture par choix, **une requête à la fois, dans l'ordre** ; commentaire après ≈ 1 s sans frappe et en quittant le champ ; nouvelle tentative automatique ; la dernière valeur reçue l'emporte pour **deux changements distincts** (décision 10 pour un renvoi) | validé 04/12 |
| 3 | Journal | Une ligne `evaluation.updated` par sauvegarde qui change quelque chose (anciennes et nouvelles valeurs des champs changés, effacements automatiques compris) ; aucune sinon | validé 04/12 |
| 4 | Choix modifiables | Tout se change pendant l'entretien ; un choix unique se retire en le touchant de nouveau ; valeur **désactivée dans Référentiels** : non proposée, gardée si déjà choisie, retirable | validé 04/12 |
| 5 | Recruteurs | Ajout depuis la grille (nom, e-mail, téléphone obligatoires ; fonction facultative) ; ni modification ni suppression | validé 04/12 |
| 6 | Fermeture | Écriture le jour J seulement, passage « À évaluer » non annulé, événement courant ; lecture tant que l'événement est courant | validé 04/12 |
| 7 | Opportunités et suite | Opportunités acceptées seulement avec Retenu / À l'étude ; **vidées** quand la suite devient « Non retenu » **ou est retirée** (RG-EVA-07 étendu au retrait) | confirmé 04/12 |
| 8 | Entretien complémentaire | Désactiver l'interrupteur efface le recruteur choisi ; l'activer sans recruteur = « Recruteur non précisé » (RG-EVA-13) | confirmé 04/12 |
| 9 | Libellés fixes | Suites, critères et niveaux (PC-23) : constantes côté serveur et côté écran, couvertes par un test de concordance | confirmé 04/12 |
| 10 | Identifiant de sauvegarde | Chaque sauvegarde porte un identifiant (`save_id`, UUID) lié à **son passage et à l'empreinte de son contenu** ; un renvoi identique n'est jamais rejoué : le serveur rend l'état actuel, sans écriture ni journal ; même identifiant avec un autre passage ou un autre contenu → 422 `save_id_conflict`, rien d'écrit | validé 04/12 |
| 11 | Refus 422 | Limité à la rubrique en cause : message sous la rubrique, options relues, autres rubriques sauvegardées normalement, grille toujours modifiable ; effacements automatiques (décisions 7 et 8) faits par le serveur, jamais refusés | validé 04/12 |
| 12 | Terminer | Finalisation : commentaire envoyé immédiatement, grille figée, toutes les sauvegardes confirmées, **puis** Terminer ; échec → Terminer non envoyé, grille de nouveau modifiable | validé 04/12 |
| 13 | Dernier recruteur | Dernier recruteur **choisi dans une demande d'entretien complémentaire**, enregistré sur la fiche de l'entreprise (`companies.last_recruiter_id`) ; inchangé par une autre modification ou par la désactivation d'une demande | validé 04/12 |
| 14 | Routeur | `BrowserRouter` remplacé par un **routeur de données** (`createBrowserRouter` + `RouterProvider`, une route « tout chemin » qui affiche `AppRoutes` inchangé) pour permettre `useBlocker` ; `beforeunload` conservé pour la fermeture et le rechargement | validé 04/12 |

## 2. Backend

### 2.1 Données

- `evaluations` : `id`, `passage_id` (**unique**, RG-EVA-01, clé restrictive), `outcome` (`retenu`, `a_l_etude`, `non_retenu`, nullable), `level_technical`, `level_communication`, `level_motivation`, `level_fit` (1 à 4, nullable), `comment` (texte ≤ 2 000, nullable), `followup_requested` (booléen, faux), `recruiter_id` (nullable, `company_recruiters`, restrictive), `updated_by`, horodatages.
- `evaluation_opportunities` (`evaluation_id`, `opportunity_type_id`) et `evaluation_tags` (`evaluation_id`, `tag_id` → `evaluation_tags_ref`) : clés primaires composées, clés restrictives vers les référentiels.
- `evaluation_saves` (table technique, décision 10) : `id`, `passage_id` (clé restrictive), `user_id` (clé restrictive), `save_id` (UUID), `payload_hash` (SHA-256 du contenu **canonique** : rubriques triées, ensembles triés, valeurs normalisées), `created_at` ; unicité `(user_id, save_id)` ; écrite dans la même transaction que la sauvegarde acceptée, qu'elle change quelque chose **ou non** ; jamais écrite pour une requête refusée. Jamais exposée.
- `companies.last_recruiter_id` (nullable, `company_recruiters`, `nullOnDelete`) : décision 13.
- Clés étrangères : `evaluations.passage_id`, `updated_by`, pivots → référentiels, `recruiter_id` : restrictives ; pivots → `evaluations` : en cascade (une évaluation n'est jamais supprimée par l'application). Retour arrière des migrations : `companies.last_recruiter_id` d'abord, puis tables filles, puis `evaluations`.
- L'évaluation est créée à la **première** sauvegarde ; une évaluation vide reste acceptée (ENT-05).

### 2.2 Service `EvaluationService::save(User $actor, int $passageId, string $saveId, array $changes)`

`$changes` ne contient que les rubriques envoyées : `outcome`, `level_*`, `comment`, `opportunity_ids`, `strength_ids`, `improvement_ids` (ensembles complets **par rubrique** : changer les points forts ne touche pas aux points à améliorer), `followup_requested`, `recruiter_id`.

**Ordre des verrous** (prolonge T-30) : `events` (partagé) → `passages` (exclusif) → `evaluation_saves` (lecture verrouillante) → `evaluations` (exclusif, créée sous le verrou du passage **après** l'étape 2) → `opportunity_types` puis `evaluation_tags_ref` **nouvellement ajoutées, par identifiant croissant** (partagé) → `company_recruiters` choisi (partagé) → `companies` (exclusif, seulement si `last_recruiter_id` change).

1. **Périmètre** (404 identique) : passage de l'entreprise du compte, dans l'événement courant.
2. **Renvoi** (avant toute création) : `(user_id, save_id)` déjà présent → si même `passage_id` **et** même `payload_hash` : état actuel rendu (200, `replayed: true`), aucune écriture, aucun journal ; sinon 422 `save_id_conflict` (« Cette sauvegarde ne correspond pas à ce passage : rechargez l'écran »), rien d'écrit.
3. **Fermeture** (409) : passage annulé → `passage_cancelled` ; passage « Évalué » → `evaluation_locked` ; heure prise **après le dernier verrou susceptible d'attendre** (référentiels, recruteur **et ligne `companies`** compris), jour J sinon `passage_closed`. Recalculée après une reprise d'interblocage. Les valeurs (type, état actif, entreprise du recruteur, préférence de l'entreprise) sont lues sur les lignes **effectivement verrouillées**.
4. **Effets automatiques avant validation** : suite effective (envoyée, sinon actuelle) autre que Retenu / À l'étude → opportunités vidées ; `followup_requested` effectif faux → recruteur effacé. Ces effets ne sont jamais des erreurs.
5. **Validation (422 par rubrique, champ `errors` nommé)** : suite parmi 3 valeurs ou `null` ; niveaux 1 à 4 ou `null` ; commentaire ≤ 2 000 ; identifiants existants **du bon type** ; **ajout** d'une valeur désactivée refusé (valeur déjà choisie conservée, contrôlé **après** le verrou de la ligne) ; opportunités **explicitement envoyées non vides** avec une suite effective incompatible → 422 ; recruteur inexistant ou d'une autre entreprise → 422 identique ; `recruiter_id` **non nul** avec `followup_requested` effectif faux → 422 (`recruiter_id: null` est un effacement, toujours accepté). Une 422 annule toute la requête (rien d'écrit) : l'écran ne renvoie ensuite que les rubriques valides.
6. **Application** : valeurs, ensembles, `updated_by` (seulement si quelque chose change) ; `companies.last_recruiter_id` seulement si la requête **choisit** un recruteur (champ `recruiter_id` envoyé, non nul, demande active) et qu'il diffère de la préférence relue sous verrou — jamais pour une autre rubrique, une reprise ou une désactivation ; ligne `evaluation_saves`.
7. **Journal** : `evaluation.updated` (catégorie Passages), sujet = passage ; avant / après capturés sous verrou, en libellés lisibles ; ensembles comparés **triés** (un ordre différent n'est pas un changement) ; rien si aucun changement. Aucune donnée d'évaluation dans les journaux techniques ni dans les messages d'erreur.
8. Reprise des interblocages (3 essais) puis 409 `event_busy` ; violation d'unicité (évaluation ou `save_id` concurrents) → transaction annulée, puis nouvelle transaction (le renvoi est alors reconnu à l'étape 2).

Réponse : évaluation projetée, `saved_at`, `replayed`.

### 2.3 Recruteurs

`RecruiterService::create(User $actor, array $data)` — mêmes contrôles que l'évaluation (constat 4) : rôle entreprise + `evaluations.update` ; entreprise **déduite du compte** (toute entreprise envoyée est ignorée) ; événement courant (sinon 404), entreprise inscrite (sinon 404) ; verrous `events` (partagé) → `event_companies` de l'entreprise (exclusif, sérialise les ajouts d'une même entreprise) ; heure prise après les verrous, jour J sinon 409 `passage_closed`.

- Champs : nom ≤ 150, e-mail valide, téléphone ≤ 30, fonction ≤ 150 facultative ; e-mail comparé **sans espaces ni majuscules**.
- Doublon dans l'entreprise (lecture sous le verrou) → 422 `recruiter_exists` avec l'identifiant du contact existant : l'écran le sélectionne. Même e-mail dans deux entreprises : permis. Aucune migration d'unicité (doublons éventuels déjà en base laissés tels quels).
- Journal `company.recruiter_added` (catégorie Entreprises). Aucune modification ni suppression.

### 2.4 Référentiels et `TagUsage` (constat 6)

- `EvaluationTagUsage` remplace `NoTagUsage` : étiquette « utilisée » si une ligne `evaluation_tags` la référence (passages annulés compris).
- **Ordre des verrous unifié** : toute opération qui verrouille plusieurs lignes d'un référentiel le fait **par identifiant croissant**. `ReferentialService::reorder` verrouille désormais les lignes du groupe triées par `id` (l'ordre d'affichage est appliqué ensuite en mémoire) et reçoit 3 essais en cas d'interblocage, comme les autres services.
- Commentaire du contrat `TagUsage` mis à jour : l'association prend un verrou **partagé** sur l'étiquette (compatible avec le verrou exclusif du changement de type, qui attend).

### 2.5 Routes (rôle **entreprise** ; `evaluations.update` pour écrire, `passages.create` pour lire comme T-30)

| Route | Rôle |
|---|---|
| `PATCH /me/passages/{id}/evaluation` `{save_id, …rubriques}` | sauvegarde partielle |
| `GET /me/evaluation-options` | opportunités et étiquettes **actives** (ordre CME), recruteurs de l'entreprise, `last_recruiter_id` ; 404 sans événement courant ni participation |
| `POST /me/recruiters` | ajout d'un recruteur → 201 + recruteur |

`GET /me/passages/{id}` (T-30) ajoute `evaluation` (ou `null`), en liste blanche : valeurs, éléments choisis **avec libellé et état actif**, recruteur (nom, fonction, e-mail, téléphone : ses propres recruteurs, RG-EVA-15). Jamais lue par une route apprenant (RG-EVA-04).

## 3. Frontend

### 3.1 Grille (`EvaluationGrid`)

Remplace la zone « Grille d'évaluation : disponible prochainement ». Ordinateur : CV à gauche, grille à droite ; mobile : rubriques empilées.

1. Suite : 3 cartes radio (titre + aide), retrait par nouvel appui.
2. Opportunités : pastilles, visibles si Retenu / À l'étude ; masquées immédiatement sinon.
3. Quatre critères : 4 boutons (libellé court sur mobile, complet sur ordinateur) ; niveau choisi rappelé en toutes lettres, sinon « Non renseigné ».
4. Points forts (vert) / à améliorer (orange) ; valeur désactivée déjà choisie affichée « (désactivée) ».
5. Commentaire : compteur sur 2 000.
6. Entretien complémentaire : interrupteur ; recruteurs (dernier choisi présélectionné à l'activation) ; « Recruteur non précisé » ; « Ajouter un recruteur » (formulaire court, erreurs sous les champs ; doublon → contact existant sélectionné).

**Accessibilité** : chaque rubrique est un groupe nommé ; suites et niveaux sont des boutons à état `aria-pressed` (permet le retrait par nouvel appui, annoncé « Non renseigné ») ; pastilles `aria-pressed` ; interrupteur `role="switch"` ; parcours au clavier complet. Tout se fait sans clavier sauf le commentaire et l'ajout d'un recruteur (ENT-05).

### 3.2 Sauvegarde (`useEvaluationAutosave`)

- **File** : changements en attente par rubrique (un nouveau changement d'une rubrique **en attente** remplace sa valeur). La requête **en vol** a un contenu et un `save_id` figés : elle n'est jamais fusionnée avec de nouveaux changements, qui attendent la requête suivante.
- **Nouvelle tentative** (réseau, 5xx, `event_busy`) : même `save_id`, même contenu ; attentes 1, 2, 4, 8 puis 10 s ; « Non sauvegardé, nouvelle tentative… ».
- **Réponse** : l'état du serveur remplace seulement les rubriques **non modifiées localement** depuis l'envoi (une saisie plus récente n'est jamais écrasée) ; `replayed` traité de la même façon.
- **422** (décision 11) : message sous la rubrique concernée, options et passage relus ; la rubrique refusée reprend la valeur du serveur si elle n'a pas été modifiée depuis ; les **autres rubriques de la requête refusée** sont remises en file (sauf si une saisie plus récente les a remplacées), avec les rubriques déjà en attente, dans une nouvelle requête au **nouvel** identifiant ; la grille reste modifiable. 422 `save_id_conflict` : passage relu, file recréée à partir des valeurs locales.
- **Fermeture** (404, 409 `passage_closed` / `passage_cancelled` / `evaluation_locked`) : file arrêtée, message, passage relu, grille en lecture.
- Indicateur : « Modifications sauvegardées » · « Sauvegarde… » · « Non sauvegardé, nouvelle tentative… ».

### 3.3 Terminer et départ (décision 12)

- **Finalisation** : clic sur Terminer → le délai du commentaire est annulé et sa valeur placée dans la file ; la grille est **figée** (aucun nouveau choix) ; l'écran attend que la file soit vide **et** chaque sauvegarde confirmée ; puis envoie Terminer. Échec ou issue incertaine → Terminer non envoyé, message, grille de nouveau modifiable. Terminer par une autre session (409 `evaluation_locked` ou passage relu « Évalué ») : message, aucun choix annoncé comme sauvegardé s'il ne l'est pas.
- **Départ avec changements non confirmés** : `useBlocker` (décision 14) pour le bouton Apprenants, les liens du menu, les appels `navigate` et le retour du navigateur → boîte de confirmation (« Des choix ne sont pas encore sauvegardés. Quitter quand même ? » : Rester / Quitter) ; `beforeunload` pour la fermeture et le rechargement de l'onglet. Le blocage est levé pendant le départ automatique après un Terminer réussi. Refuser le départ garde l'adresse et les saisies ; si la file se vide pendant la confirmation, le départ se fait sans perte.

### 3.4 Passage « Évalué »

Résumé en lecture (suite, opportunités, niveaux en toutes lettres, étiquettes, commentaire, entretien complémentaire) ; « Modifier l'évaluation » arrive avec T-32.

### 3.5 Routeur (décision 14)

- `App.tsx` : `createBrowserRouter([{ path: '*', element: <AppRoutes /> }])` + `RouterProvider` ; `AppRoutes`, routes, gardes et pages **inchangés** (routes descendantes sous la route « tout chemin »).
- Tests : les fichiers existants gardent `MemoryRouter` (aucune page qu'ils rendent n'utilise `useBlocker`) ; les tests de l'écran d'entretien utilisent `createMemoryRouter` avec la même route. Contrôle : suite frontend complète, chargement direct et rechargement des routes authentifiées.

## 4. Tests

**Backend** (`tests/Feature/Evaluations/`) :
- chaque rubrique, partielle, évaluation vide ; création à la première sauvegarde ; une par passage ; ensembles par rubrique (points forts seuls ne touchent pas les points à améliorer) ; deux sauvegardes sur des rubriques différentes : aucune perte ;
- **renvoi** : même `save_id` après une sauvegarde d'une autre session → rien de rejoué, état actuel rendu, un seul journal ; renvoi d'une sauvegarde sans changement ; même `save_id` pour deux comptes : indépendants ; même `save_id` sur un **autre passage** (successif et simultané) ou avec un **autre contenu** → 422 `save_id_conflict`, aucune évaluation créée, aucun marqueur ni journal ; même contenu dans un ordre différent → reconnu comme renvoi ;
- effets automatiques (suite retirée ou Non retenu avec rubriques omises, interrupteur coupé) ; 422 ciblées (opportunités explicites incompatibles, mauvais type, ajout d'une valeur désactivée, réintroduction d'une valeur désactivée retirée, recruteur étranger) sans rien écrire ;
- droits : 404 identiques, autres rôles 403, permission retirée, lecture après le jour J ; fermeture : annulé, Évalué, hors jour J, minuit ;
- journal : libellés, effacements automatiques, ordre des ensembles sans fausse modification, rien sur renvoi ou refus ;
- `recruiter_id: null` avec l'interrupteur coupé accepté ; `last_recruiter_id` inchangé par une autre rubrique, une reprise, une désactivation ; deux passages choisissant simultanément des recruteurs différents ;
- recruteurs : ajout (validation, e-mail normalisé et longueur compatible avec la colonne, doublon avec identifiant existant, même e-mail dans deux entreprises, hors jour J, non inscrite, sans courant, entreprise injectée ignorée, autres rôles) ; `last_recruiter_id` (choix, autre modification, désactivation de la demande) ; options ;
- `TagUsage` réel ; libellés fixes concordants ;
- concurrence (groupe « lent », deux connexions) : deux premières sauvegardes → une évaluation ; même `save_id` simultané ; sauvegarde contre annulation et contre Terminer (deux ordres) ; association contre changement de type, désactivation et réordonnancement (deux ordres) ; deux ajouts du même recruteur ; minuit après l'attente d'un verrou de référentiel **et** de la ligne `companies` ; choix d'un recruteur contre renommage de l'entreprise (T-11) ; ajout d'un recruteur contre mise à jour de la préférence (reprise complète, aucun journal partiel).

**Frontend** : rubriques (choix, retrait, opportunités masquées, niveau en toutes lettres, valeur désactivée, accessibilité) ; file (une requête à la fois, contenu figé en vol, fusion des seuls changements en attente, même `save_id` en nouvelle tentative, réponse qui n'écrase pas une saisie plus récente) ; 422 ciblée ; fermetures ; finalisation (commentaire puis Terminer dans la seconde, choix pendant la finalisation, échec de sauvegarde) ; départ (bouton, menu, retour navigateur : Rester puis Quitter ; adresse et saisies gardées ; aucun blocage après Terminer réussi) ; requête refusée en 422 à plusieurs rubriques (rubriques valides renvoyées) ; routeur de données (chargement direct, rechargement) ; recruteurs (présélection, ajout, doublon) ; passage Évalué en lecture ; mobile.

Recette : données **fictives** (page avec réponses simulées, comme T-30), 375 px et ordinateur. Aucune écriture dans la base locale réelle.

## 5. Risques et hypothèses

- Rubrique 6 : RG-EVA-11 à 15 viennent de la présentation V2 (décision du 16/11), pas du CDC.
- Volume du journal : une ligne par sauvegarde qui change quelque chose ; le commentaire est regroupé par la pause de frappe.
- `evaluation_saves` grossit d'une ligne par sauvegarde (quelques milliers le jour J) : acceptable.
- Le suivi CME (RG-SUI) n'est pas créé ici : T-44 lira les demandes enregistrées par T-31.
- Modification hors tâche : ordre de verrouillage de `ReferentialService::reorder` (T-02).

## 6. Ordre

1. Backend : migrations, modèles, `EvaluationService`, `RecruiterService`, `TagUsage`, ordre de `reorder`, routes, projection, journal, tests.
2. Aperçu visuel de la grille (validation), puis frontend : API, file de sauvegarde, grille, rubrique 6, finalisation, protection de départ, lecture « Évalué », tests.
3. Contrôles, recette, PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
