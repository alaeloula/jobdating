# Plan T-24 (JD-26) — Fiche apprenant côté entreprise

Version 1.1 — 30/11/2026. Branche `feature/T-24-fiche-apprenant-entreprise` (base `develop`, `0f0295c`).

Références : `docs/tasks/CURRENT_TASK.md` (points tranchés le 30/11), CDC ENT-03 (RG-CV-01 à 04), RG-ENT-01, PC-15, CV-03, UX-09 ; DECISIONS du 23/11 et du **30/11** (liste, fiche et CV ouverts après le jour J tant que l'événement reste courant ; compétences visibles par l'entreprise) ; plans T-21 v1.2 (lien signé, `CvAccess`, journal, `CvViewer`) et T-23 v1.1 (liste, périmètre) ; maquettes `entreprise-03-fiche-apprenant`, `entreprise-ordi-02-apprenants-fiche`.

Historique : v1.0 → revue Codex `docs/reviews/REVIEW-PLAN-T-24.md` (« Plan à revoir » : 1 majeur, 3 mineurs) ; v1.1 : décisions 5 et 6 confirmées ; constat 1 (couches modales, § 3.3), 2 (état de la liste, § 3.4), 3 (identité de la visionneuse, § 3.5), 4 (ressources distinctes, § 2.4) et compléments de validation (§ 4) intégrés.

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Après le jour J | Fiche et CV ouverts **comme la liste** tant que l'événement reste courant (DECISIONS du 30/11, écart RG-ENT-01) | 30/11 |
| 2 | Présentation | Ordinateur (≥ 768 px) : **fenêtre modale** par-dessus la liste, au lieu du panneau de la maquette `entreprise-ordi-02` (écart de maquette). Mobile : **page** `/entreprise/apprenants/:id` avec retour (maquette `entreprise-03`) | 30/11 |
| 3 | « Démarrer l'entretien » | Visible, **désactivé**, mention « Disponible avec la saisie des entretiens » (T-30) | 30/11 |
| 4 | Compétences | **Affichées** (actives seulement) — DECISIONS du 30/11, écart PC-15 / ENT-03 | 30/11 |
| 5 | Apprenant inexistant ou hors périmètre | **Même 404 générique** (`not_found`), pour la fiche et le lien ; contrôle du périmètre **avant** `no_cv` ; 401 (session) et 403 (rôle, permission) inchangés | 30/11 |
| 6 | Entreprise dans le journal | La ligne `cv.viewed` / `cv.downloaded` d'une entreprise porte aussi `entreprise_id` et le **nom de l'entreprise** (instantané), dans la **même** ligne ; aucune ligne à l'émission du lien | 30/11 |

## 2. Backend

### 2.1 Périmètre commun

Nouveau service `CompanyLearnerScope` (extrait de `CompanyLearnerDirectory` de T-23) :
- `context(User)` → `null` si l'entreprise ne participe pas à l'événement courant (ou s'il n'y en a pas), sinon entreprise, événement et emplacement ; une entreprise **sans fiche** reste refusée par 403 (comportement T-23 conservé) ;
- `includes(User, Learner)` → vrai seulement si `context` existe **et** l'apprenant est inscrit à cet événement, non retiré, compte actif et non supprimé (`Learner::participatingIn`). Booléen d'autorisation, sans exception.
Utilisé par la liste (aucun changement de comportement : mêmes tests T-23), la fiche et `CvAccess`.

### 2.2 `CvAccess`

Ligne `Role::Entreprise => $scope->includes($viewer, $learner)` (règle unique, relue à l'émission du lien **et** au service du fichier). Les autres rôles sont inchangés ; les vérifications existantes (compte supprimé ou désactivé, permission `cv.view`) s'appliquent avant.

### 2.3 Routes (groupe `auth:sanctum` + `session.valid`, `role:entreprise`, `learners.view`)

- `GET /me/event-learners/{id}` → fiche ; inexistant ou hors périmètre → 404 `not_found` (décision 5).
- `POST /me/event-learners/{id}/cv/link` (`cv.view`, `no.store`) → périmètre d'abord (404 générique), puis `no_cv` si l'apprenant **en périmètre** n'a pas de CV, puis `linkFor` de T-21 (lien relatif signé 15 min, lié au compte et à la version). Aucune ligne de journal à l'émission.
- Le fichier reste servi par `GET /cv-files/{cv}` (T-21), qui relit `CvAccess` ; ordre T-21 inchangé (signature, expiration, compte, version, droits, lecture, journal, envoi ; une panne du journal empêche l'envoi).
- Les routes du personnel (`/learners/{id}`, `/learners/{id}/cv/link`) restent fermées à l'entreprise.

### 2.4 Réponses (revue, constat 4)

- **Liste** : `CompanyLearnerResource` de T-23 **inchangée** (mêmes clés, même test du nombre de requêtes).
- **Fiche** : nouvelle `CompanyLearnerSheetResource`, qui **compose** les champs de la liste (sauf `has_cv`) et ajoute `competences` (`[{id, label}]`, actives seulement, tri par libellé puis identifiant) et `cv` (`{version, added_at, source}` ou `null`). Relations chargées en une fois (`user`, `campus`, `promotion`, `schoolClass.filiere`, `competences` actives, `cv`). Jamais CNIE, téléphone, statut, chemin, empreinte, historique, auteur du CV ni évaluation.

### 2.5 Journal (RG-CV-02, décision 6)

Dans `CvConsultationController::file`, pour un lecteur entreprise : `new` complété par `entreprise_id` et `entreprise` (nom), déduits du compte lecteur côté serveur. Une ligne par service réussi (aperçu `cv.viewed`, téléchargement `cv.downloaded`), aucune sur échec. Personnel inchangé.

## 3. Frontend

### 3.1 API

`src/companies/learnersApi.ts` : `useEventLearner(id)` (fiche). `CvOwner` étendu avec une valeur **primitive** `` `event:${id}` `` (constat 3) → `requestCvLink` appelle `/me/event-learners/{id}/cv/link`.

### 3.2 Contenu commun `CompanyLearnerSheet`

Initiales, prénom nom, filière · campus, e-mail, « Classe : … », « Promotion : … », compétences (pastilles ; rien si aucune), carte « CV » (« Ajouté le … », source ; `CvViewer` : aperçu, plein écran, téléchargement ; « CV non disponible » sinon), bouton « Démarrer l'entretien » `disabled` avec sa mention.

### 3.3 Fenêtre modale et plein écran du CV (revue, constat 1)

Petite **pile de couches modales** partagée (`src/lib/modalLayers.ts`, sans dépendance) : chaque couche (fenêtre de fiche, plein écran de `CvViewer`) s'y inscrit à l'ouverture et s'en retire à la fermeture ou au démontage.
- Seule la **couche du dessus** traite Échap et retient le focus (Tab / Maj+Tab) ; la fenêtre de fiche suspend sa fermeture et son piège de focus pendant le plein écran.
- `CvViewer` (T-21) est adapté pour consulter la pile avant de traiter Échap (comportement inchangé quand il est seul).
- `inert` : la fenêtre rend inerte le reste de la page à son ouverture ; le plein écran rend inerte tout le reste, fenêtre comprise (mécanisme T-21), puis restaure exactement ce qu'il a modifié.
- Retour du focus : fermeture du plein écran → bouton « Plein écran » de la visionneuse, dans la fenêtre ; fermeture de la fenêtre → bouton de la ligne d'origine dans la liste.
- Démontage pendant le plein écran (session expirée, navigation) : retrait des deux couches, `inert` restauré, aucun écouteur restant.

### 3.4 Liste cliquable et retour sur mobile (revue, constat 2)

- Chaque ligne devient un **bouton** « Voir la fiche de Prénom Nom » (clavier).
- L'état de la liste (recherche, filtres, page) est porté par les **paramètres d'URL** de `/entreprise/apprenants` (`?search=…&filiere_id=…&page=…`) : il survit à l'aller-retour vers la page de fiche, au rechargement et au bouton retour du navigateur. Le retour en page 1 de T-23 au changement d'événement est conservé.
- Ordinateur : ouverture de la fenêtre (aucune navigation). Mobile : navigation vers `/entreprise/apprenants/:id` en transmettant la recherche courante ; bouton « Retour » → la liste avec ces paramètres ; arrivée directe sans historique → retour vers `/entreprise/apprenants`.
- Largeur choisie **au clic** (`matchMedia`) : une seule présentation montée à la fois ; un redimensionnement pendant l'ouverture ne monte pas la seconde.

### 3.5 Identité de la visionneuse (revue, constat 3)

`owner` primitif (`event:${id}`) et `key` de montage `${id}:${cv.version}` : une relecture de la fiche sans changement de version ne relance aucun chargement ; un changement d'apprenant ou de version démonte l'ancienne visionneuse (abandon des téléchargements tardifs, contrat T-21). `onOutdated` (`no_cv`, `cv_outdated`) → relecture de la fiche et de la liste, puis nouvelle visionneuse ou « CV non disponible ». Un 404 de périmètre n'est jamais renouvelé en boucle.

### 3.6 États

Chargement ; erreur + Réessayer ; **404** → « Cet apprenant n'est plus disponible. » (fiche fermée sur ordinateur, message sur mobile) et **relecture de la liste**, qui fera apparaître l'état « non participante » le cas échéant (aucun appel supplémentaire) ; une ancienne fiche en cache n'est jamais présentée comme disponible après un 404 ; 401 → fin de session (mécanisme existant), couches nettoyées ; CV inaccessible ou lien expiré → comportement T-21.

## 4. Tests

**Backend** (`tests/Feature/Companies/CompanyLearnerSheetTest.php`, compléments de `CvConsultationTest`) :
- fiche : droits des 5 rôles et invité ; entreprise sans fiche → 403 ; inexistant **et** hors périmètre → même 404 (non participante, aucun courant, non inscrit, retiré, désactivé, supprimé, autre événement) ; avant / jour J / terminé mais courant → 200 ; compétences actives seulement, ordre stable ; clés exactes ; sentinelles CNIE, téléphone, chemin, empreinte absentes ;
- liste T-23 : clés et nombre de requêtes inchangés ;
- lien : en périmètre → lien relatif signé ; en périmètre sans CV → `no_cv` ; hors périmètre **avec ou sans CV** → même 404 ; aucune ligne de journal ; l'entreprise refusée sur `/learners/{id}/cv/link` ;
- fichier : aperçu et téléchargement → une ligne chacun avec utilisateur, entreprise (id, nom), apprenant, version, date ; après émission du lien : apprenant désactivé, supprimé ou retiré, entreprise retirée, autre événement courant, permission `cv.view` retirée, compte entreprise désactivé, session expirée → refus, **aucune ligne** ; lien d'un autre compte → 403 ; version remplacée → `cv_outdated` ; fichier illisible → 503 sans ligne ; panne du journal → pas d'envoi ; personnel inchangé.

**Frontend** (`src/companies/sheet.test.tsx`), avec le **vrai `CvViewer`** (octets et pdf.js simulés) :
- ouverture au clavier depuis la liste ; fenêtre sur ordinateur : Fermer, Échap, focus rendu au bouton de la ligne ;
- **plein écran depuis la fenêtre** : premier Échap → ferme seulement le plein écran (focus sur « Plein écran »), second Échap → ferme la fenêtre ; Tab / Maj+Tab restent dans la couche du dessus ; démontage pendant le plein écran → `inert` restauré ;
- mobile : recherche + filtres + page 2 → fiche → Retour → mêmes valeurs et mêmes résultats ; arrivée directe → retour vers la liste ;
- contenu (compétences, classe, promotion, e-mail) ; « Démarrer l'entretien » désactivé ; CV absent ;
- relecture de la fiche sans changement de version → aucun nouveau chargement du PDF ; version remplacée pendant l'ouverture → visionneuse remontée ;
- 404 (y compris pendant une relecture avec ancienne donnée en cache) → message et liste relue ; 401 → couches nettoyées ; erreur + Réessayer ; aucune donnée interdite affichée ;
- non-régression des tests de `CvViewer` existants (personnel, « Mon CV »).

Recette navigateur : fenêtre sur ordinateur, plein écran depuis la fenêtre (Échap, Tab), page à 375 px, retour avec filtres, téléchargement.

## 5. Risques et hypothèses

- Décisions 1 et 4 : écarts enregistrés dans DECISIONS (30/11). Décision 2 : écart de maquette.
- La pile de couches modifie légèrement `CvViewer`, partagé avec le personnel et « Mon CV » : non-régression par les tests existants.
- L'état de liste dans l'URL change la page T-23 : tests T-23 adaptés, comportement identique.
- Charge : une fiche = requêtes constantes ; consultation du CV comme T-21 ; mesure en T-51.

## 6. Ordre

1. Backend : `CompanyLearnerScope`, `CvAccess`, routes, ressource de fiche, journal, tests.
2. Frontend : pile de couches et adaptation de `CvViewer`, état de liste dans l'URL, fiche, fenêtre, page mobile, tests.
3. Contrôles (suite rapide, puis complète seule), recette navigateur, PROGRESS, prompt de revue Codex.
