# Plan T-30 (JD-27) — Démarrer et terminer un entretien

Version 1.3 — 03/12/2026. Branche `feature/T-30-entretien` (base `develop`, `d48dff7`).

Références : `docs/tasks/CURRENT_TASK.md` ; CDC ENT-03, **ENT-04**, **RG-PAS-01 à 12**, RG-STAT-04, modèle `passages` ; DECISIONS du 23/11 et du 30/11 ; maquettes entreprise-03, 04, 05, ordi-03 ; contrat `EventUsage` (T-14).

**Changements depuis la v1.0** (revue Codex `docs/reviews/REVIEW-PLAN-T-30.md`, « Plan à revoir ») : décisions 1 à 7 confirmées par le responsable technique ; nouvelles décisions 8 à 10 ; constat 1 → §2.2 (ordre des verrous, lecture verrouillante) ; constat 2 → décision 9, §2.3 ; constat 3 → décision 8, §2.2, §3 ; constat 4 → décision 10, §2.4 ; constat 5 → §3.2 à §3.4.

**Changements depuis la v1.1** (contre-revue `docs/reviews/CONTRE-REVUE-PLAN-T-30.md`, validés le 03/12) : constat 1 → table technique `passage_attempts` (§2.1, §2.2 étapes 5 à 7) ; constat 2 → contrôle du jour J après les verrous (§2.2) ; constat 3 → entreprise non inscrite en 404 (§2.2, §2.4) et enchaînements d'erreur de l'écran (§3.4) ; précisions : passage annulé sans numéro ni bandeau (§3.2), champs API `passages` / `date_locked` / `can_remove` documentés comme comptes de protection (§2.3).

**Changements depuis la v1.2** (vérification `docs/reviews/VERIF-PLAN-T-30.md`, « Plan validé après corrections mineures ») : contrôle temporel final de `start` placé après toutes les lectures verrouillantes (§2.2 étape 6) ; ordre des verrous complété par `passage_attempts` ; violation d'unicité traitée par annulation complète puis relecture ; test d'attente sur un passage en cours d'annulation à minuit (§4).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Périmètre | Démarrer, écran « Entretien en cours », Terminer, Annuler depuis l'écran ; « Rencontré × n » ; comptage `EventUsage`. Grille : T-31 ; Compléter / Modifier : T-32 ; « Mes passages » : T-33 | confirmé 03/12 |
| 2 | Ouverture | Démarrer, terminer et annuler **le jour J seulement** (date de l'événement = `Event::today()`, heure du Maroc), événement **courant** non archivé. Lecture d'un passage autorisé possible après le jour J tant que l'événement est courant (DECISIONS 30/11) | confirmé 03/12 |
| 3 | Double soumission | **10 secondes**, en filet de sécurité : même compte, même apprenant, même événement, passage non annulé démarré il y a moins de 10 s → ce passage est rendu (200). **Ne s'applique pas** à un « Nouvel entretien » confirmé (décision 8) | confirmé 03/12 |
| 4 | Déjà rencontré | Fiche : encadré « Déjà rencontré à HH:MM » (dernier passage non annulé) ; libellé selon l'état (« À évaluer » ou « Évalué », jamais « déjà évalué » pour un passage à évaluer) ; bouton « Reprendre » vers ce passage + « Nouvel entretien » avec la confirmation d'ENT-03. Détail de l'évaluation et « Modifier » : T-31 / T-32 | confirmé 03/12 |
| 5 | Heures | Heures serveur prises **après** l'obtention des verrous ; `started_at` à la création, `ended_at` à « Terminer » ; jamais modifiables par une route (RG-PAS-03) ; « Terminer » une seconde fois : sans effet | confirmé 03/12 |
| 6 | Annulation | Logique (`cancelled_at`, `cancelled_by`, statut `annule`) ; possible sur « À évaluer » et « Évalué » le jour J (RG-PAS-10) ; idempotente ; définitive (Terminer après Annuler : refus, aucune résurrection) | confirmé 03/12 |
| 7 | Écran sans grille | Avant T-31, zone sobre « Grille d'évaluation : disponible prochainement » (aucune annonce de sauvegarde automatique) ; « Terminer » possible (évaluation vide permise, ENT-04) | confirmé 03/12 |
| 8 | Identifiant de tentative | Chaque appui sur « Démarrer » ou sur « Nouvel entretien » confirmé crée un identifiant (`attempt_id`, UUID) ; une nouvelle tentative réseau **renvoie le même identifiant** → le serveur rend le même passage (200), même après 10 s. **Chaque** tentative acceptée est associée durablement au passage qu'elle a reçu (créé ou rendu par le filet des 10 s). Un « Nouvel entretien » confirmé envoie `new_meeting: true` et contourne la règle des 10 s | confirmé 03/12 |
| 9 | Passages annulés et règles T-14 | Pour les règles des événements (date verrouillée, suppression refusée, retrait entreprise / apprenant refusé), **toute ligne de passage compte, même annulée** : l'historique est conservé, aucune suppression en cascade. Statistiques, « Rencontré × n » et « Déjà rencontré » ignorent les annulés | confirmé 03/12 |
| 10 | Droits par route | Matrice §2.4 : rôle entreprise + permission + entreprise du compte + événement courant ; même 404 pour inexistant, étranger ou hors événement courant ; écritures le jour J seulement ; après le jour J, lecture seule | confirmé 03/12 |

Les lignes de DECISIONS.md correspondantes seront proposées (texte montré avant ajout) avec le code.

## 2. Backend

### 2.1 Données

Migration `passages` : `id`, `event_id`, `company_id`, `learner_id` (clés étrangères `restrictOnDelete`, cohérentes avec la décision 9), `started_at`, `ended_at` (nullable), `status` (`a_evaluer`, `evalue`, `annule`), `created_by` (utilisateur, RG-PAS-06), `cancelled_at`, `cancelled_by` (nullable), horodatages. **Aucune unicité métier** sur entreprise / apprenant / événement (RG-PAS-01).

Migration `passage_attempts` (table technique, décision 8) : `id`, `user_id` (auteur de la tentative), `attempt_id` (UUID), `passage_id` (clé étrangère `restrictOnDelete`), `event_id`, `learner_id`, `created_at`.

- Unicité **technique** `(user_id, attempt_id)` : une tentative n'est associée qu'à un passage ; plusieurs tentatives peuvent viser le même passage (A qui l'a créé, B rendue par le filet des 10 s). Elle ne limite jamais le nombre de passages d'un couple.
- `event_id` et `learner_id` servent à refuser un identifiant réutilisé pour un autre apprenant ou un autre événement (422).
- Lignes conservées avec le passage (aucune suppression) ; jamais exposées par l'API.
- Index des passages : `(event_id, company_id, learner_id, started_at)`, `(event_id, learner_id, status)`, `(event_id, status)`.

Modèle `Passage` : constantes de statut, relations, `scopeCounted()` (non annulé), `HasAuditLabel` (« Passage : Entreprise · Apprenant »).

### 2.2 Service `PassageService`

**Ordre unique des verrous** (aucun chemin inverse) : ligne `events` (partagé) → ligne `event_companies` de l'entreprise (`FOR UPDATE`) → lignes `passage_attempts` (`FOR UPDATE`) → lignes `passages` (`FOR UPDATE`). `finish` et `cancel` sautent les deux étapes intermédiaires (événement → passage), ce qui ne crée pas d'ordre inverse. Les mutations T-14 gardent leur verrou exclusif sur `events`. Aucun modèle chargé avant la transaction n'est réutilisé : tout est relu sous verrou.

`start(User $actor, int $learnerId, string $attemptId, bool $newMeeting)` :

Ordre des contrôles (périmètre d'abord) : **404** (hors périmètre) → **409** (règles métier) → traitement.

1. Transaction. Événement courant relu avec `sharedLock()` ; aucun événement courant → 404 ; courant mais archivé → 409 `passage_closed`.
2. Ligne `event_companies` de l'entreprise du compte relue avec `lockForUpdate()` (sérialise les démarrages d'une même entreprise) ; absente (entreprise non inscrite ou retirée) → **404**, comme la fiche apprenant hors périmètre.
3. Apprenant relu : `participatingIn` (inscrit, non retiré, compte actif) ; sinon **404** identique à « inexistant » (comme T-24).
4. **Reprise** : `passage_attempts where user_id, attempt_id` lu en **lecture verrouillante** (`lockForUpdate`, lecture courante et non instantané), puis son passage relu `FOR UPDATE` :
   - autre apprenant ou autre événement → 422 (identifiant réutilisé à tort) ;
   - passage annulé entre-temps → 409 `passage_cancelled` (« Ce passage a été annulé. »), aucune création ;
   - passage non annulé → **issue « rendre ce passage »** (appliquée à l'étape 6).
5. **Filet des 10 s** (si aucune reprise et `newMeeting` faux) : dernier passage non annulé de cette entreprise avec cet apprenant dans l'événement, **lecture verrouillante** ; heure **provisoire** (seulement pour cette recherche) ; `started_at` ≥ provisoire − 10 s → **issue « associer cette tentative à ce passage »**. Sinon **issue « créer »**.
6. **Contrôle temporel final** : heure de référence `$now` prise **ici, après toutes les lectures verrouillantes qui peuvent attendre** (étapes 1 à 5) ; jour J vérifié avec `$now` (date de l'événement = date de `$now` à l'heure du Maroc) ; sinon 409 `passage_closed`, quelle que soit l'issue (même une reprise), sans rien écrire. Puis l'issue est appliquée :
   - rendre : 200, aucune écriture, aucune trace ;
   - associer : ligne `passage_attempts` vers ce passage, 200, aucune trace `passage.*` ;
   - créer : passage (`started_at` = `$now`, statut `a_evaluer`, `created_by`) **et** sa ligne `passage_attempts`, `passage.started`, 201 — tout dans la même transaction.

Après l'étape 6, plus aucun verrou n'est demandé : l'heure enregistrée ne peut pas précéder une attente. `$now` (et l'heure provisoire) sont recalculées à chaque reprise après interblocage.

Deux requêtes simultanées portant la même tentative sont sérialisées par le verrou de l'étape 2 : la seconde la trouve à l'étape 4. L'unicité `(user_id, attempt_id)` reste un garde-fou : en cas de violation, la transaction de l'essai perdant est **entièrement annulée** (aucun passage orphelin), puis une nouvelle transaction relit la tentative (étape 4) ; jamais d'erreur SQL rendue.

`finish(User $actor, int $passageId)` : transaction ; événement courant (partagé) ; passage relu `FOR UPDATE` et contrôlé (entreprise du compte, événement courant ; sinon 404) ; **puis** `$now` et contrôle du jour J (sinon 409 `passage_closed`) ; annulé → 409 `passage_cancelled` ; `evalue` → sans effet (200, aucune trace) ; sinon `evalue` + `ended_at` = `$now` + `passage.finished`.

`cancel(User $actor, int $passageId)` : mêmes verrous, puis `$now` et mêmes contrôles ; déjà annulé → sans effet (200, aucune trace) ; sinon `annule`, `cancelled_at` = `$now`, `cancelled_by`, `passage.cancelled` (statut précédent).

Reprise des interblocages (3 essais) puis 409 `event_busy`, comme les services d'événements ; aucune trace d'audit ni ligne `passage_attempts` après un retour arrière.

### 2.3 Comptage (`EventUsage`)

`PassageEventUsage` remplace `NoEventUsage` (`AppServiceProvider`) et compte **toutes les lignes** de passage de l'événement, annulées comprises (décision 9) ; les quatre méthodes, dont `forCompanies` en une requête groupée. Effets : `EventService::delete` refuse déjà avec `event_has_passages` (message existant) ; date verrouillée ; retraits refusés. Aucune erreur SQL de clé étrangère possible : le refus métier passe avant.

Le comptage d'affichage (« Rencontré × n », `last_meeting`) passe par `Passage::counted()` (non annulés) — deux notions séparées et nommées.

Projections existantes qui appellent `EventUsage` : `EventResource` (`passages`, `date_locked`) et `EventParticipantController` (`passages`, `can_remove`). Ce sont des **comptes historiques de protection** (annulés compris), documentés comme tels dans le code ; aucun écran ne les présente comme un nombre de rencontres, aucune statistique ni export ne les utilise. Tout futur indicateur de rencontre ou statistique utilisera `Passage::counted()`.

### 2.4 Routes et matrice des droits

Toutes : `auth:sanctum`, rôle **entreprise** vérifié en plus de la permission (l'administrateur a ces permissions mais reçoit 403) ; entreprise **dérivée du compte**, jamais lue dans la requête ; champs injectés (`company_id`, `event_id`, `created_by`, heures, statut) ignorés.

| Route | Permission | Périmètre (sinon 404 identique) | Jour |
|---|---|---|---|
| `POST /me/passages` `{learner_id, attempt_id, new_meeting?}` (`attempt_id` UUID requis, `new_meeting` booléen) | `passages.create` | événement courant, entreprise inscrite, apprenant participant | jour J (sinon 409) |
| `GET /me/passages/{id}` | `passages.create` (aucune permission de lecture dédiée n'existe) | passage de l'entreprise du compte, dans l'événement **courant** | toujours (lecture) |
| `POST /me/passages/{id}/finish` | `passages.create` | idem | jour J (sinon 409) |
| `POST /me/passages/{id}/cancel` | `passages.cancel` | idem | jour J (sinon 409) |

- GET d'un passage annulé : **rendu avec le statut `annule`** (pour afficher « Ce passage a été annulé » au lieu d'une erreur) ; aucun champ d'évaluation.
- Projection : `{id, status, started_at, ended_at, number, can_write, learner: {id, first_name, last_name, filiere, campus, email, cv}}` ; `number` = rang parmi les passages non annulés de l'entreprise avec cet apprenant dans l'événement (`null` pour un passage annulé) ; `can_write` = jour J et événement courant. CV : mêmes contrôles et lien que la fiche T-24.
- Liste et fiche (T-23 / T-24), listes blanches : `meetings` (passages non annulés de l'entreprise avec l'apprenant dans l'événement courant, calculé en lot, budget de requêtes constant) ; fiche : `last_meeting` (`{id, started_at, status}` du dernier non annulé, ou `null`) et `can_start`. Jamais les passages d'une autre entreprise.

### 2.5 Journal d'audit

`AuditAction` : `passage.started`, `passage.finished`, `passage.cancelled` ; catégorie **existante** `AuditCategory::Passages` ; `AuditLogger` dans la transaction ; sujet = passage ; valeurs : événement, apprenant, heures, statut (précédent pour l'annulation). Une seule trace par changement réel ; aucune pour un refus, une reprise ou une opération sans effet. Aucune donnée d'évaluation.

## 3. Frontend

### 3.1 Fiche (`InterviewAction`)

- Pas de passage : bouton « Démarrer l'entretien » si `can_start` ; sinon désactivé avec « Disponible le jour des entretiens » ou « Événement terminé ».
- Passage existant (`last_meeting`) : encadré « Déjà rencontré à HH:MM » (maquette 04) avec l'état ; bouton « Reprendre » (ouvre le passage, **aucun POST**) ; « Nouvel entretien » avec la confirmation d'ENT-03 (`new_meeting: true`, nouvel identifiant).
- Démarrage : l'identifiant est créé au clic et gardé pendant toute la tentative ; double clic bloqué ; erreur réseau → message « Le démarrage n'a pas pu être confirmé » + **Réessayer** (même identifiant). Aucun message « enregistré » avant une réponse du serveur.
- Réponse tardive : ignorée si la fiche a changé ou si l'écran a été quitté (pas de navigation surprise).

### 3.2 Écran du passage (`/entreprise/entretien/:id`)

Maquettes 05 et ordi-03 : en-tête (initiales, nom, filière, campus, e-mail), « Passage n° k », bandeau « Passage enregistré à HH:MM » + « Il est déjà compté dans les statistiques, même si l'évaluation reste vide », zone grille (décision 7), note « Si vous quittez l'écran sans terminer, le passage reste « À évaluer » ». Ordinateur : CV à gauche (visionneuse T-24 ; absence ou erreur de CV n'empêche pas l'entretien).

| État | Jour J | Après le jour J |
|---|---|---|
| `a_evaluer` | Terminer, Annuler (confirmation) | lecture seule, « Événement terminé » |
| `evalue` | résumé « Entretien terminé à HH:MM » + Annuler | lecture seule |
| `annule` | « Ce passage a été annulé », aucun bouton, lien retour | idem |

La table prévaut sur le bandeau générique : un passage annulé n'affiche ni « Passage n° k » ni « Il est déjà compté dans les statistiques ».

Le rechargement ou le retour arrière ne fait qu'un GET : jamais de nouveau POST de démarrage. Après Terminer ou Annuler : retour à la liste avec un message.

### 3.3 Retour à la liste et caches

- Retour vers l'adresse de la liste mémorisée par T-24 (recherche, filtres, page, présentation) ; arrivée directe → `/entreprise/apprenants`.
- Après démarrage, Terminer ou Annuler : invalidation de `['event-learners']`, de la fiche de l'apprenant et du passage. Après annulation du dernier passage : `meetings = 0`, `last_meeting = null` ; d'un passage parmi plusieurs : dernier non annulé recalculé par le serveur.

### 3.4 États et erreurs

Chargement ; erreur de lecture + Réessayer (GET seulement). Liste : badge « Rencontré × n » (n ≥ 1) en tableau, cartes et mobile.

**Démarrage** — une tentative = un identifiant + ses paramètres (`learner_id`, `new_meeting`), gardés ensemble jusqu'à une issue définitive :

| Résultat | Écran | Tentative |
|---|---|---|
| 201 / 200 | ouvre le passage ; invalide liste, fiche | terminée |
| réseau, 5xx, 409 `event_busy` | « Le démarrage n'a pas pu être confirmé » + Réessayer | **gardée** : même identifiant, mêmes paramètres ; jamais de nouvel UUID |
| 409 `passage_cancelled` | « Ce passage a été annulé » ; fiche relue (compteurs) | terminée ; aucune recréation automatique, un nouveau passage exige un nouvel appui |
| 404 | « Cet apprenant n'est plus disponible » ; invalide liste et fiche ; retour sûr à la liste | terminée |
| 409 `passage_closed` | « Les entretiens de cet événement sont fermés » ; fiche relue (`can_start`) | terminée ; si une réponse précédente avait été perdue, message neutre (« vérifiez la liste ») et jamais « aucun passage enregistré » |
| 422 | message explicite (« Demande incohérente, rechargez la fiche ») | terminée ; aucune nouvelle tentative silencieuse |

**Terminer / Annuler** — double clic bloqué ; réseau, 5xx ou `event_busy` → relecture du passage puis message selon l'état réel (idempotence) ; 404 → retour à la liste ; 409 `passage_closed` → écran en lecture seule ; 409 `passage_cancelled` sur Terminer → état « Annulé ».

**Réponse tardive** : si l'écran a été quitté, aucune navigation ; mais si la mutation a réussi, les caches sont tout de même invalidés.

## 4. Tests

**Backend** (`tests/Feature/Passages/`) :
- démarrer : 201, statut, heures, auteur, ligne `passage_attempts` ; apprenant non inscrit / retiré / désactivé / d'un autre événement → 404 ; entreprise non inscrite ou retirée, aucun événement courant → 404 ; avant / après le jour J, frontières de minuit (heure figée) → 409 ; `attempt_id` absent ou non UUID, `new_meeting` non booléen → 422 ;
- minuit pendant l'attente : contrôle du jour J fait avec l'heure prise après les verrous (heure figée avant minuit puis avancée après pendant l'attente, ou test de service avec horloge avancée) → 409 `passage_closed`, aucun passage, aucune trace ; idem Terminer / Annuler ; variante : attente sur un **passage** en cours d'annulation, validée après minuit → 409 `passage_closed`, aucun passage, aucune ligne `passage_attempts`, aucune trace ; reprise d'une tentative après minuit → 409 `passage_closed` ;
- droits : administrateur, autres rôles → 403 ; invité 401 ; permission retirée au rôle → 403 ; champs injectés ignorés ;
- tentative : même `attempt_id` après 10 s → même passage, 200, une seule trace ; tentative dont le passage a été annulé → 409 ; identifiant réutilisé pour un autre apprenant → 422 ; même identifiant par deux comptes → indépendants ;
- tentative absorbée (constat 1 de la contre-revue) : A crée P ; B (autre identifiant) reçoit P par le filet ; reprise de B après 10 s → toujours P, un seul passage, une seule trace ; variante P annulé entre-temps → 409, aucune création ; B réutilisé pour un autre apprenant → 422 ; reprise de A toujours → P ;
- filet 10 s : deux tentatives différentes à moins de 10 s → un passage ; `new_meeting: true` → deux passages ; après 10 s → deux passages ; autre compte → indépendant ;
- terminer / annuler : transitions, idempotence sans trace, Terminer après Annuler → 409 sans résurrection, passage étranger / ancien événement courant / sans événement courant → 404 identiques, hors jour J → 409, `passages.cancel` vérifiée séparément ; GET après le jour J → 200 ; GET d'un annulé → statut `annule` ;
- comptage : `forEvent`, `forCompany`, `forLearner`, `forCompanies` (annulés **compris**) ; règles T-14 avec de **vraies lignes** : aucun passage → suppression permise ; passage actif ou seulement annulés → suppression refusée `event_has_passages`, date verrouillée, retraits refusés ; un seul passage annulé → `meetings` 0 dans la liste, mais `date_locked` vrai (`EventResource`) et `can_remove` faux (`EventParticipantController`) ;
- `meetings`, `last_meeting`, `can_start` (annulés exclus ; annulation du dernier ou d'un intermédiaire) ; aucune fuite d'une autre entreprise ; nombre de requêtes constant sur la liste ;
- journal : trois actions, aucune trace sur refus, reprise ou opération sans effet ;
- concurrence (groupe « lent », deux connexions MySQL, attente réellement observée) : B ouvre sa transaction et lit avant le commit de A → un seul passage, une seule trace ; même identifiant envoyé deux fois en même temps → une seule ligne `passage_attempts`, aucune erreur SQL rendue ; course Terminer / Annuler → annulation finale, aucune résurrection ; démarrage contre retrait de l'apprenant / de l'entreprise, changement de date, retrait du statut courant, suppression — dans les deux ordres → résultat cohérent.

**Frontend** : fiche (actif, désactivé, déjà rencontré À évaluer / Évalué, Reprendre sans POST, Nouvel entretien confirmé avec `new_meeting`), démarrage (double clic, erreur réseau puis Réessayer avec le même identifiant **et** les mêmes paramètres, chaque ligne du tableau §3.4 avec vérification des identifiants envoyés et de l'absence de POST automatique, réponse tardive sans navigation mais avec invalidation des caches), écran (trois états, jour J ou non, Terminer, Annuler confirmé, 404, 409, relecture après erreur réseau), retour à la liste avec filtres, rechargement sans création, badge et invalidations.

Recette : compte entreprise de démonstration, événement local du jour (date ajustée **par l'administrateur dans l'écran**, non par le code), 375 px et ordinateur.

## 5. Risques et hypothèses

- Jour J de l'événement courant local : 25/12/2026 ; recette avec date ajustée temporairement, ou tests automatiques à heure figée.
- Plusieurs recruteurs sur un même compte : passages indépendants ; le filet de 10 s ne vise que le même apprenant (« Nouvel entretien » le contourne).
- Aucune permission nouvelle ; aucune dépendance nouvelle (UUID généré par `crypto.randomUUID()` du navigateur).
- Un événement dont tous les passages sont annulés reste non supprimable (décision 9) : l'administrateur peut l'archiver.

## 6. Ordre

1. Backend : migrations (`passages`, `passage_attempts`), modèles, service, comptage, routes, projections liste / fiche, journal, tests.
2. Frontend : API, fiche, écran du passage, badge, tests.
3. Contrôles (suite rapide, puis complète seule), recette, PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
