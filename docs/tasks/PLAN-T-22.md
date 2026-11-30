# Plan – T-22 (JD-24) : import du CV depuis la plateforme CME

Branche : `feature/T-22-import-cv` (base `develop`, `9991ca6`).

**Version 1.2** (27/11/2026) : corrections de la contre-revue Codex (`docs/reviews/REVIEW-PLAN-T-22-contre-revue.md`, « Plan à revoir » : N1 réservation du paquet, N2 résultats sans adoption, N3 interrupteur dans les tâches) ; développement autorisé par le responsable technique (27/11), la revue du code vérifiera ces corrections.

Version 1.1 : corrections de la revue Codex (`docs/reviews/REVIEW-PLAN-T-22.md`, « Plan à revoir » : reprise, réconciliation des réponses, CV validés, HTTPS, bornes du zip, 404 de lot) et décisions 11 à 14 du responsable technique (27/11). **Aucun code n'est écrit.**

Version 1.0 : plan initial.

## Références

1. CDC V2 : CV-02 ; 7.1 (à la demande, le dernier ajout remplace) ; 7.3 ; 7.4 ; 7.5 (HTTPS, secrets hors code) ; 7.6 ; 11.6 ; O4 (CV validés uniquement).
2. Contrat : `docs/reference/API-CV-PLATEFORME-CME.md` (PC-26).
3. Plans T-20 v1.3 (contrat `CvService` hors transaction, verrous compte → fiche → CV, préparation protégée) et T-21 v1.2 (version renouvelée au remplacement).
4. Maquette `cme-01-cv-apprenants`.
5. Code : `CvService`, `CvStorage`, `PdfInspector`, `CvAccess`, `CvHistoryEntry`, `CvController`, sélection de T-12 (`ids` / `filters`, `BULK_LIMIT`), file `database-imports` / `imports` (`retry_after` 900 s), `imports:cleanup`, `PrivateTemp`, `src/pages/CvPage.tsx`, `src/cv/*`.

## 1. Décisions

| # | Sujet | Décision | Source |
|---|---|---|---|
| 1 | Groupe | Sélection ou tout le filtre | 27/11 |
| 2 | Import d'un apprenant | Immédiat | 27/11 |
| 3 | Fin d'import de groupe | Bandeau ; notification en T-41 | 27/11 |
| 4 | Apprenant absent | CV actuel conservé, échec avec motif | 27/11 |
| 5 | Identification | CNIE + e-mail | contrat |
| 6 | Paquets | **100** apprenants par appel ; **un paquet par tâche** | 27/11 |
| 7 | Taille d'un import | 2 000 apprenants au plus ; sélection **figée en identifiants** à la création (le filtre « Sans CV » n'est plus réévalué) ; sélection vide refusée | validé (revue) |
| 8 | Un seul import de groupe à la fois | Verrou MySQL nommé `cv-import-create` à la création (même sur table vide) ; l'unitaire et les actions manuelles restent permis (décision 14) | validé (revue) |
| 9 | Apprenants supprimés | Exclus à la création ; revérifiés avant l'appel et sous le verrou du compte avant adoption (échec « Apprenant supprimé ») | validé (revue) |
| 10 | Audit et historique | Audit par CV ajouté ou remplacé + synthèse par import ; détail dans `cv_history` ; « inchangé » garde source, version, auteur et date du CV courant | validé (revue) |
| 11 | **CV validés** | **Interrupteur `CME_CV_IMPORT_ENABLED` désactivé par défaut** : l'import réel est refusé (503 `cme_disabled`, boutons masqués) tant que le responsable de la plateforme n'a pas **confirmé par écrit** que seuls les CV validés sont renvoyés ; le jeton seul ne suffit pas. Activable en local pour les essais du responsable technique | 27/11 (revue, constat 3) |
| 12 | **Arrêt en cours de traitement** | **Pas de reprise** : l'import passe en `echec` avec un **rapport partiel** (résultats acquis + nombre **non traités**) ; on relance un import pour le reste | 27/11 (revue, constat 1) |
| 13 | **Taille des réponses** | Paquets de **100**, réponse limitée à **300 Mo**, écrite sur disque pendant la réception ; au-delà : **chaque apprenant du paquet** en échec « Réponse trop volumineuse », et l'import **continue** avec le paquet suivant | 27/11 (revue, constat 5 ; contre-revue, précision) |
| 14 | **Actions manuelles pendant un groupe** | **Permises** : les verrous de T-20 sérialisent ; la dernière opération validée gagne | 27/11 |
| 15 | `cme_reference` | **Non conservé** (le nom du fichier contient la CNIE) ; colonne laissée vide | revue |

## 2. Backend

### 2.1 Configuration et client HTTP (revue, constats 4 et 6)

- `config/services.php` : `cme_cv.enabled` (`CME_CV_IMPORT_ENABLED`, défaut `false`), `cme_cv.url` (`CME_CV_API_URL`, défaut l'adresse HTTPS du contrat), `cme_cv.token` (`CME_CV_API_TOKEN`), `cme_cv.timeout` (30 s), `cme_cv.max_bytes` (300 Mo). `.env.example` : noms **sans valeur**. URL refusée si elle n'est pas en `https://`.
- Interface `CmeCvClient`, implémentation `HttpCmeCvClient` :
  - **redirections désactivées** (`allow_redirects: false`) ; toute réponse 3xx = indisponible ; vérification TLS conservée ;
  - réponse **écrite dans un fichier privé** au nom aléatoire (`PrivateTemp`) **pendant la réception**, interrompue au-delà de la limite (6 Mo pour un apprenant, 300 Mo pour un lot), même sans `Content-Length` ;
  - `fetchOne` : 200 → PDF ; **404 → absent** ; `fetchMany` : 200 → zip ; **404 → tous les couples envoyés absents**, sans nouvel essai ;
  - **un** nouvel essai après 2 s seulement sur réseau, délai dépassé, 429, 502, 503, 504 ; 401 / 403 → `CmeUnavailable('acces_refuse')`, sans nouvel essai ; autres codes → `CmeUnavailable('indisponible')` ;
  - **confidentialité** : les exceptions du client sont **créées par JobDating** avec un code interne (`non_configuree`, `desactivee`, `acces_refuse`, `indisponible`, `reponse_invalide`, `trop_volumineuse`) ; jamais d'exception externe chaînée, jamais le corps d'erreur, les en-têtes, les options HTTP, le nom de fichier partenaire, la CNIE, l'e-mail ou le jeton dans un message, un journal, `failed_jobs`, l'audit ou une réponse.
  - Tests : `Http::preventStrayRequests()` ; redirection réellement exercée par un transport simulé ; corps d'erreur externe contenant des sentinelles fictives (jeton, CNIE) jamais retrouvées.

### 2.2 Lecture et réconciliation du zip (revue, constats 2 et 5)

- `CmeZipReader` (`ZipArchive` sur le fichier reçu) : `manifest.json` lu **d'abord** (≤ 1 Mo, JSON, types vérifiés : `included` et `missing` listes d'objets `{cnie, email[, file]}` de chaînes) ; au plus 101 entrées ; entrées **chiffrées refusées** ; noms d'entrée **uniques** ; nom de fichier : pas de `/`, `\`, `..` ni caractère de contrôle (**rejeté**, jamais « corrigé ») ; taille non compressée annoncée ≤ 5 Mo **et** octets réellement lus bornés à 5 Mo ; total non compressé ≤ 300 Mo ; PDF lus **un par un** (jamais tous en mémoire).
- **Réconciliation** avec les couples envoyés (normalisation unique : CNIE par `Cnie::normalize`, e-mail en minuscules sans espaces) : chaque couple de la réponse doit avoir été envoyé ; un couple a au plus un résultat ; `included` et `missing` disjoints ; une référence `file` n'appartient qu'à un couple et désigne une entrée existante. **Toute ambiguïté → tout le paquet en échec « Réponse incohérente de la plateforme CME »**, avant la moindre adoption. Couple envoyé mais absent des deux listes → échec « Réponse incomplète ». L'identité n'est **jamais** déduite du nom du PDF.
- Fichier temporaire et dossier supprimés dans un `finally`, sur tous les chemins (y compris le nouvel essai HTTP).

### 2.3 Service

- `CvService::storeCv(Learner, string $pdf, User $actor, string $source, ?Closure $withinTransaction)` : partie commune de `upload` (T-20) et `import` (T-22) ; `$withinTransaction` est appelée **dans** la transaction d'adoption, après les verrous (sert à l'enregistrement du résultat d'import, § 2.5).
- `CvService::import(Learner, string $pdf, User $actor, ?CvImportContext)` : contrôle du PDF (≤ 5 Mo, type réel, `PdfInspector`) ; invalide → échec « Fichier reçu invalide » ; historique `importe` / `inchange` (métadonnées du CV courant **conservées**) / `echec` + motif. Hors transaction, un apprenant à la fois (contrat T-20). Aucun verrou tenu pendant les appels HTTP.

### 2.4 Import d'un apprenant (immédiat)

`POST /learners/{id}/cv/import` (rôles administrateur | CME + `cv.upload` ; supprimé : 404 CME, 409 administrateur) : interrupteur → 503 `cme_disabled` ; `fetchOne` puis `import` → 200 `{status: created|replaced|unchanged|missing|invalid, data}` ; indisponible ou non configurée → 503 `cme_unavailable` « Plateforme CME indisponible, réessayez plus tard », aucun historique.

### 2.5 Import d'un groupe (arrière-plan, sans reprise)

- Tables :
  - `cv_imports` : `id`, `request_key` (UUID unique, idempotence de la création), `user_id`, `user_name`, `status` (`en_attente`, `en_cours`, `termine`, `echec`), `error`, `learner_ids` (JSON, identifiants seulement), `total`, `batch` (numéro du paquet en cours), `progress_at`, `created_at`, `started_at`, `finished_at` ;
  - `cv_import_results` : `cv_import_id`, `learner_id`, `outcome` (`importe`, `inchange`, `echec`), `reason`, `created_at` ; **unique (`cv_import_id`, `learner_id`)** ; compteurs **calculés** depuis cette table (reconstructibles) ;
  - `cv_history.cv_import_id` (nullable).
- `POST /cv-imports/count` et `POST /cv-imports` (rôles administrateur | CME + `cv.upload`) : `{ids}` **ou** `{filters}` (règles de T-12, supprimés exclus), `request_key` ; interrupteur → 503 ; vide → 422 ; > 2 000 → 422. Sous le verrou nommé `cv-import-create`, dans cet ordre (contre-revue, précision) : (1) `request_key` déjà connue → **même auteur et même empreinte de la demande** (`ids` ou `filters` normalisés) : 200 avec l'import existant, sélection **non recalculée** ; autre auteur ou autre demande → 422 ; (2) un import `en_attente`/`en_cours` → 409 ; (3) création, 201 → tâche `ProcessCvImportBatch(import, batch: 0)`.
- Colonnes de **réservation** (contre-revue, N1) : `batch_state` (`disponible` | `reserve`) et `reservation` (UUID) sur `cv_imports` ; `request_hash` (empreinte de la demande).
- `ProcessCvImportBatch` (`tries = 1`, `timeout = 300` s, inférieur au `retry_after` de 900 s) :
  0. **interrupteur** relu (contre-revue, N3) : désactivé → import en `echec` « Import désactivé », restants non traités ; tout appel réel passe aussi par le contrôle commun du client (aucun envoi si désactivé) ; une réponse déjà reçue avant la désactivation est traitée normalement. Après une modification de `.env`, la configuration du worker n'est relue qu'à son redémarrage (`php artisan config:clear` puis `php artisan queue:restart`) : documenté ;
  1. **réservation exclusive** (contre-revue, N1) : `UPDATE cv_imports SET status = 'en_cours', batch_state = 'reserve', reservation = :uuid, progress_at = now() WHERE id = ? AND batch = ? AND batch_state = 'disponible' AND status IN ('en_attente','en_cours')` ; 0 ligne → la tâche s'arrête sans rien faire (message doublé, ancien message, import terminé) ; un second message du même paquet ne peut donc jamais réussir cette étape ;
  2. **auteur** relu : supprimé, désactivé ou sans `cv.upload` → import en `echec` (« Auteur sans droits ») ;
  3. 100 apprenants à partir de `batch × 100` ; supprimés → résultat `echec` ; appel `fetchMany` ; réconciliation (§ 2.2) ;
  4. pour chaque apprenant, **toutes les issues** (importé, inchangé, échec) passent par la même garde (contre-revue, N2) : verrou de la ligne `cv_imports` puis contrôle `status = en_cours`, `batch` et `reservation` égaux à ceux de la tâche, puis insertion du résultat unique, de l'historique et de `progress_at`, **dans une seule transaction** :
     - importé / inchangé : la garde est appelée **dans** la transaction d'adoption de `CvService`, après les verrous compte → fiche → CV, et **avant** la sortie « inchangé » (qui n'écrit plus seule) ; garde refusée → adoption annulée ;
     - échec (absent, invalide, incohérent, trop volumineux, supprimé) : courte transaction avec la garde seule, **sans** les verrous du CV ;
  5. **avancement** sous la même garde : dernier paquet → `termine` (transition conditionnelle : seulement depuis `en_cours` avec cette réservation, une seule fin possible) + audit de synthèse ; sinon `batch + 1`, `batch_state = 'disponible'`, `progress_at` **ensemble**, **puis** tâche suivante mise en file ; un arrêt entre les deux est rattrapé par le nettoyage (pas de reprise) ;
  6. plateforme indisponible, accès refusé ou désactivé → import en `echec` avec le motif (fin conditionnelle) ; les CV déjà importés restent ; les non traités sont **comptés comme tels**, pas en échec individuel. Réponse trop volumineuse : décision 13.
- `imports:cleanup` : import `en_attente` ou `en_cours` dont `progress_at` (ou `created_at`) a plus de **15 minutes** → `echec` « Import interrompu » (transition conditionnelle, verrou de la ligne `cv_imports` seul, jamais de verrou de compte, fiche ou CV ensuite) ; une tâche encore active qui tente ensuite d'écrire est refusée par la garde du point 4. Le bandeau peut donc rester « en cours » jusqu'à environ 15 minutes plus la période du planificateur : ce n'est ni une reprise ni une détection immédiate.
- Fichiers temporaires créés et supprimés **dans la tâche** qui les utilise (jamais conservés entre deux paquets) ; jamais de corps HTTP entier en mémoire ni d'extraction complète du zip.
- `GET /cv-imports/latest` et `GET /cv-imports/{id}` (mêmes rôles et permission ; **consultables même interrupteur coupé**, aucun appel externe) : état, `enabled`, compteurs (importés, inchangés, échecs, **non traités**), échecs **paginés** de façon stable (nom de l'apprenant, motif) ; jamais CNIE, e-mail ni jeton. Les imports et leurs résultats sont conservés comme l'historique des CV (donnée métier).

## 3. Frontend (`CvPage`, panneau CV de `LearnersPage`)

- Interrupteur désactivé (`enabled: false`) → boutons d'import masqués et mention « Import depuis la plateforme CME non activé ».
- Cases à cocher et barre de sélection : « Importer depuis la plateforme CME (n sélectionnés) » et « Importer tout le filtre (N) » ; **comptage serveur** (`/cv-imports/count`) dans la confirmation ; `request_key` créée à l'ouverture de la confirmation et réutilisée si la réponse se perd ; 422 sans perdre la sélection ; 409 « Un import est déjà en cours » ; sélection vidée au changement de filtre ou de page.
- « Importer (CME) » par ligne et dans le panneau : même verrou par apprenant que « Téléverser » / « Retirer » ; messages par résultat ; 503 (indisponible, désactivé).
- **Bandeau « Dernier import »** : interrogation toutes les 3 s tant que l'import est `en_attente` ou `en_cours` (progression) ; réponses tardives ou d'un import précédent ignorées ; états finaux `termine` **et** `echec` (« Import interrompu : X importés, Y non traités ») ; liste et compteur « Sans CV » relus à chaque état final. Rapport : échecs paginés (nom, motif).

## 4. Tests

**Backend** (`tests/Feature/Cv/CvImportTest.php`, `Http::preventStrayRequests()`, PDF et zip **fictifs**) :
- droits (5 rôles, sans session) sur les routes ; interrupteur désactivé → 503 sur les routes de **lancement** (unitaire, comptage, création), rapports toujours lisibles avec `enabled: false` ; import créé interrupteur actif puis tâche exécutée interrupteur coupé → aucun appel, import en échec, compteurs cohérents ;
- **réservation** : deux messages du même paquet (le second pendant l'attente de l'API) → une seule réservation, un seul appel, aucun avancement par le second ; ancien message après passage au paquet suivant ; fin conditionnelle (nettoyage et tâche ne finalisent pas deux fois) ;
- **écritures tardives** : nettoyage avant une issue absente, invalide ou inchangée → aucun résultat, historique ni compteur modifié ;
- `request_key` : même clé et même demande → 200 (même avec un import actif) ; même clé, autre demande ou autre auteur → 422 ;
- un apprenant : ajouté, remplacé (version, source), identique (métadonnées conservées), 404 → absent, PDF invalide, 401 / 500 / délai → 503 sans historique, jeton absent, **redirection 307 vers http refusée**, corps envoyé et en-tête vérifiés, sentinelles jamais retrouvées ;
- groupe : 250 → paquets 100 / 100 / 50 ; dernier paquet d'**une** personne ; **404 de lot → tous absents** ; `missing`, absent des deux listes, fichier trop gros, nom avec `/`, `\` ou `..`, entrée chiffrée, noms dupliqués, manifeste absent ou invalide, **couple non demandé, doublon après normalisation, `included`/`missing` contradictoires, fichier partagé** (paquet entier en échec, aucune adoption) ; réponse > 300 Mo (simulée par la limite) ;
- **sans reprise** : message doublé (aucun double résultat ni double historique), arrêt après adoption (résultat présent, import interrompu au nettoyage, rapport partiel juste), arrêt avant la tâche suivante (nettoyage), nettoyage pendant un traitement actif (adoption suivante refusée) ; auteur désactivé entre deux paquets ; apprenant supprimé avant l'appel et avant l'adoption ;
- création : verrou à deux connexions (deux créations simultanées sur table vide → une seule), `request_key` rejouée, vide, > 2 000 ;
- téléversement manuel pendant un groupe (dernier validé gagne) ; remplacement d'un CV téléversé par un CV importé.

**Frontend** (`src/cv/import.test.tsx`) : import d'un apprenant (chaque résultat), double clic, sélection puis filtre (comptage serveur, confirmation), 201 puis réponse perdue (même `request_key`), 409, 422 sans perte de sélection, 503 et désactivé, bandeau en attente → en cours → terminé **ou interrompu**, réponse tardive d'un import précédent, rapport, relecture de la liste.

## 5. Risques et points ouverts

- **Confirmation écrite « CV validés uniquement »** attendue du responsable de la plateforme (décision 11).
- Limites d'appels non documentées : 429 traité comme indisponibilité passagère.
- Données envoyées au service externe : CNIE et e-mail, requis par le contrat ; rien d'autre.
- Essais manuels en local (interrupteur activé par le responsable technique, vraie API, vrais CV) : restent dans la base et le dossier locaux.

## 6. Découpage

1. Client HTTP (redirections, réception bornée, erreurs), lecteur et réconciliation du zip, `storeCv` / `import`, import d'un apprenant, interrupteur, tests.
2. `cv_imports`, `cv_import_results`, tâche par paquet (prise en charge, contexte d'adoption), création verrouillée, nettoyage, rapport, tests (dont deux connexions).
3. Frontend, tests.
4. Contrôles complets (suite backend **seule**), PROGRESS ; essai manuel avec la vraie API par le responsable technique.
