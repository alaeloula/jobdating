# Plan T-61 (JD-41) — Exports CSV et Excel, journal des exports

Version 1.4 — 08/12/2026 (revue Codex : `docs/reviews/REVIEW-PLAN-T-61.md`, « Plan à revoir » : 2 majeurs, 2 mineurs, 1 suggestion ; contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-61.md`, « Plan à revoir » : 3 majeurs, 3 mineurs ; 2e contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-61-2.md`, « Plan à revoir » : 1 majeur, 3 mineurs ; 3e contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-61-3.md`, « Plan validé après corrections mineures » : 1 mineur ; tous traités avec l'accord du 08/12). Branche `feature/T-61-export` (base `develop`, `774cb82`).

Références : `docs/tasks/CURRENT_TASK.md` (points 1 à 8 validés le 08/12) ; CDC **5.7** (STAT-05, RG-EXP-01 à 06), **5.8**, **ENT-09**, **TRA-02**, **11.5** (comparaison écran / export ; recette Excel et LibreOffice), EXI-DATA-02 ; ARCHITECTURE 7.2 ; DECISIONS 16/11 (export du journal d'audit), 07/12 (T-33, T-34), 07/12 et 08/12 (T-60, décisions 11 et 14) ; plan T-60 v1.5.

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Modèle Excel (PC-43) | **Forme** du classeur de la CME vue sur la capture du 07/12 (jamais ouvert, aucune donnée reprise) pour la vue croisée : un onglet par campus, « Nom et prénom », « Entretiens » (nombre de passages), une colonne par entreprise avec « Done ». Vaut validation de PC-43 | validé 08/12 |
| 2 | Excel des statistiques | Un fichier, **exactement les filtres de l'écran** (une CME filtrée sur son campus obtient son seul campus). Onglets : « Filtres appliqués », « Indicateurs », « Par entreprise » (avec Total), « Par apprenant » (toute la sélection, raccourci compris), « Détail » (une ligne par passage), puis la vue croisée (un onglet par campus présent). Aucun compte CME limité à un campus (08/12) | validé 08/12 |
| 3 | CSV des statistiques | Un fichier par vue : « Détail des passages », « Par entreprise », « Par apprenant » ; séparateur `;`, UTF-8 avec BOM | validé 08/12 |
| 4 | Boutons | « Statistiques » : **Exporter** (Excel complet ; CSV de l'onglet affiché — Vue globale → Détail des passages). « Mes passages » (entreprise) : **Exporter** (CSV ou Excel, filtres et vue actifs). « Journal d'audit » (administrateur) : **Exporter** (filtres actifs) | validé 08/12 |
| 5 | Journal des exports (TRA-02) | Table `export_logs` ; consultation dans un onglet **« Exports »** de la page « Journal d'audit » (administrateur), filtres auteur / type / dates | validé 08/12 |
| 6 | Neutralisation (RG-EXP-05) | Apostrophe devant tout **texte** commençant par `=`, `+`, `-`, `@`, tabulation ou retour chariot, dans **toutes** les cellules (données, en-têtes dynamiques comme les noms d'entreprises, mentions, filtres, journal d'audit) ; les nombres restent des nombres. Fonction unique, reprise de `PasswordFileExporter::neutralize` (comportement conservé) | validé 08/12 |
| 7 | Limitation | 10 exports par minute et par compte, tous types et formats confondus ; au-delà 429 et message « réessayez dans une minute » | validé 08/12 |
| 8 | Tests | Comparaison écran / fichier pour chaque vue et chaque format sur le jeu de référence de T-60 ; neutralisation ; droits ; journal ; e2e complété par l'export de l'entreprise | validé 08/12 |
| 9 | Mentions du CSV (RG-EXP-02) | Le CSV commence par trois lignes : « Export : … », « Filtres : … », « Généré le JJ/MM/AAAA à HH:MM (heure du Maroc) par … », écrites par le **même encodeur CSV** que le tableau (`;`, guillemets, sauts de ligne gérés), puis une ligne vide, puis l'en-tête | validé 08/12 (revue : favorable) |
| 10 | Téléchargement | Le navigateur lit le fichier par `fetch` (cookies de session, `Accept: application/json` pour recevoir les erreurs en JSON), vérifie le statut **et** que le corps reçu a la taille du fichier préparé, transmise à part dans l'en-tête `X-Export-Size` (le `Content-Length` peut désigner un corps compressé en route : contre-revue, constat 4) ; trois cas distincts (2e contre-revue, constat 4) : **taille vérifiée** → enregistré ; **lecture interrompue** ou taille différente → erreur, rien n'est enregistré ; **taille indisponible** (en-tête absent) → erreur, rien n'est enregistré (en même origine, l'absence est exceptionnelle : on reste strict) ; sinon l'enregistre (nom fourni par le serveur) et libère l'URL temporaire ; toute erreur (403, 422, 429, 500, lecture du corps, fichier incomplet) s'affiche dans la page, filtres conservés ; bouton occupé pendant la préparation | validé 08/12 (revue : favorable sous réserve du constat 1, traité) |
| 11 | Préparation, journal, envoi (revue, constat 1) | **Préparer d'abord, envoyer ensuite** : (1) le fichier est écrit **entièrement** dans un dossier `PrivateTemp` et le writer est fermé avec succès ; (2) la ligne `export_logs` est enregistrée ; (3) seulement alors la réponse commence : en-têtes avec `X-Export-Size` (et `Content-Length`) exacts, contenu lu depuis le fichier temporaire. Le dossier temporaire **survit au retour du contrôleur** : il est alloué explicitement (`PrivateTemp::allocate()` → chemin + `release()`), possédé par la préparation puis **transmis au callback** de la réponse, qui le supprime dans son `finally` après l'envoi ; nettoyage planifié existant en secours après un arrêt brutal (contre-revue, constat 3). Fichier ouvert et taille vérifiée **avant** la validation de la ligne de journal. Un échec en (1) ou (2) donne une **erreur JSON** (aucun octet du fichier envoyé, aucune ligne de journal, dossier supprimé). Une interruption après la validation de la ligne (avant ou pendant l'envoi) laisse la ligne : le journal signifie « **fichier préparé pour téléchargement** », jamais « reçu » ; aucune donnée ne sort sans ligne validée. **Garde d'entrée** (2e contre-revue, constats 1 et 3) : le téléchargement HTTP exige le **niveau transactionnel zéro** — si une transaction est déjà ouverte, refus (erreur JSON) **avant** toute allocation, sans valider ni annuler la transaction de l'appelant ; la ligne de journal est ainsi validée pour de bon avant le premier octet. Les routes d'export refusent **HEAD** (405) avant toute préparation : ni dossier, ni journal | validé 08/12 |
| 12 | `row_count` (revue, question 2) | Nombre de **lignes de données** écrites dans tous les tableaux du fichier, **sans** en-têtes, mentions ni lignes Total ; le journal garde aussi le type et la **vue** exportée, pour que CSV et XLSX restent comparables | validé 08/12 |
| 13 | Instant cohérent (revue, suggestion 5 ; contre-revue, constat 2) | Toutes les lectures d'un même fichier dans **une seule transaction possédée par Laravel**, sur la connexion par défaut : au niveau 0, `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY` (s'applique à la seule transaction suivante), puis `DB::transaction()` ouvre et ferme la transaction ; la première lecture cohérente InnoDB fixe l'instantané. Y sont faites **toutes** les lectures : événement courant (`StatsFilters`), libellés, relations Eloquent, agrégats et morceaux. Transaction fermée **avant** l'insertion du journal. Le **téléchargement** refuse un niveau > 0 (décision 11) ; seule la **préparation** (sans envoi ni journal) peut être appelée sous une transaction externe dans les tests (`RefreshDatabase`), sans commande SQL brute ni validation implicite. **Identité de la connexion** (2e contre-revue, constat 2) : le PDO sur lequel le `SET TRANSACTION` a réussi est retenu, puis comparé au PDO courant au début de la closure, avant la première lecture ; s'il a changé (reconnexion), la tentative est annulée, le dossier libéré, erreur JSON, **sans reprise automatique**. Aucun `START TRANSACTION` SQL brut | validé 08/12 |
| 14 | Noms d'onglets (revue, constat 4) | Nom dérivé d'un libellé (campus) : caractères refusés par Excel `\ / ? * : [ ]` remplacés par `-`, apostrophes retirées en début et en fin, espaces réduits, nom vide → « Campus » ; troncature Unicode à 31 caractères **en réservant la place** d'un suffixe d'unicité (` (2)`, ` (3)`…) ; **validation du nom final** (après normalisation, troncature et suffixe : aucune apostrophe ni espace en extrémité, caractères autorisés, 1 à 31 caractères) et unicité **sans distinction de casse**, onglets fixes compris (contre-revue, constat 5) ; le libellé d'origine reste dans le contenu de l'onglet | validé 08/12 |
| 15 | Mentions partout (revue, constat 3) | Les **trois** exports, dans les **deux** formats, portent les mentions RG-EXP-02 : onglet « Filtres appliqués » en Excel, trois lignes en tête du CSV ; résumé **serveur** des filtres effectifs, vue, auteur, date et heure du Maroc ; pour l'entreprise, l'**événement réellement exporté** (courant) ; pour le journal d'audit, les filtres auteur / catégorie / dates | validé 08/12 |

## 2. Backend

### 2.1 Écriture (`App\Services\Exports`)

- `ExportCell::value(mixed)` : neutralisation (décision 6), dates en heure du Maroc (`JJ/MM/AAAA HH:MM`), `null` → cellule vide, booléens « Oui » / « Non ». `PasswordFileExporter` l'utilise aussi.
- `SheetName::make(string $label, array &$used)` : décision 14.
- `ExportWriter` : interface `sheet(string $name, list<string> $header)`, `row(list<mixed>)`, `mentions(array)`, `dataRows(): int` (décision 12). Deux implémentations OpenSpout : `XlsxExportWriter` (plusieurs onglets, en-têtes en gras) et `CsvExportWriter` (une seule feuille, `;`, BOM, mentions de la décision 9).
- `ExportRunner::download(ExportDefinition, User)` — le **seul** chemin de sortie (décision 11) :
  0. gardes : méthode HEAD → 405 ; niveau transactionnel > 0 → erreur JSON (rien n'est alloué) ;
  1. `PrivateTemp::allocate()` (nouvelle méthode : dossier privé + `release()`, `run()` inchangé) ; transaction de la décision 13 (PDO retenu puis vérifié) ; écriture complète ; `close()` du writer ; fin de la transaction ; fichier rouvert et taille mesurée ;
  2. création **validée** de la ligne `export_logs` (type, vue, format, filtres résumés, `row_count`, auteur, date) dans une **courte transaction d'écriture Laravel en une seule tentative** (`DB::transaction(fn, 1)`), ouverte après la fermeture de la transaction de lecture ; le flux n'est remis qu'après le retour réussi du commit. Si la confirmation du commit est perdue (connexion tombée), le fichier est libéré et **rien n'est envoyé** ; une ligne « fichier préparé » peut alors exister (au plus une : aucune reprise automatique de l'insertion) (3e contre-revue, constat 1) ;
  3. `StreamedResponse` : `Content-Type`, `Content-Disposition: attachment` (`jobdating-<type>-AAAAMMJJ-HHMM.<ext>`), `X-Export-Size` et `Content-Length` exacts, `Cache-Control: no-store` ; le callback reçoit la responsabilité du dossier, envoie le fichier par blocs et appelle `release()` dans son `finally`.
  En cas d'exception en 1 ou 2 : `release()`, aucune ligne de journal, réponse JSON 500 générique ; une erreur pendant l'envoi (3) laisse la ligne et n'ajoute jamais de JSON dans le fichier, erreur consignée dans les logs techniques. Aucun export n'est **conservé** : les fichiers intermédiaires et le fichier préparé vivent seulement dans le dossier temporaire privé (`storage/app/private/tmp`, supprimé aussitôt ; nettoyage planifié existant après 55 minutes en cas d'arrêt brutal).
- Budget : volume attendu de quelques Mo au plus (≈ 400 apprenants, quelques centaines de passages ; journal d'audit d'un an au plus, purgé) ; le fichier est sur **disque temporaire**, jamais entièrement en mémoire ; lectures par morceaux.

### 2.2 Exports

Chaque export fournit ses **mentions** (décision 15) et ses tableaux ; tous les textes passent par `ExportCell`.

- `StatsExport` (administrateur et CME) : **uniquement** des appels à `StatsService` avec le même `StatsFilters` que l'écran (RG-EXP-01) :
  - « Filtres appliqués » : `StatsFilters::summary()` + vue, date, heure et auteur ;
  - « Indicateurs » : `overview()` (compteurs avec leur unité, suites, opportunités, niveaux, points cités, filière, campus, événement, classements) ;
  - « Par entreprise » : `byCompany()` (lignes + Total, Total exclu de `row_count`) ;
  - « Par apprenant » : `byLearner()->all()` (raccourci compris, jamais une seule page) ;
  - « Détail » : **nouvelle** méthode `StatsService::passageRows(StatsFilters)` — même base `passages()` (aucune nouvelle définition des filtres), parcours par morceaux, chargement groupé des évaluations, opportunités et étiquettes : événement, date et heure, entreprise, apprenant, état du compte, filière, campus, classe, statut, suite, opportunités, 4 niveaux, points forts, points à améliorer, commentaire, entretien complémentaire ;
  - vue croisée : `cross()` regroupé par campus (onglet « Croisé – <campus> », décision 14) : « Nom et prénom », « Entretiens », une colonne par entreprise, « Done » si au moins un passage ;
  - CSV : la vue demandée (`passages`, `companies`, `learners`) avec les mêmes colonnes que l'onglet Excel correspondant.
- `CompanyPassagesExport` (entreprise, ENT-09) : `CompanyPassageList::list()` avec les filtres et la vue de « Mes passages » ; mentions avec l'événement courant résolu ; colonnes de l'écran (apprenant, filière, campus, heure, rang, statut, suite, opportunités ; vue par apprenant : nombre de passages, dernier passage) ; rien au-delà de l'écran.
- `AuditLogExport` (administrateur) : requête de `AuditLogController::index` extraite dans `AuditLogQuery` (une seule définition des filtres), parcourue par morceaux sans pagination.

### 2.3 Journal des exports (TRA-02)

Migration `export_logs` : `id`, `user_id` (nullable, `nullOnDelete`), `actor_label`, `type` (`statistiques`, `mes_passages`, `journal_audit`), `view` (nullable), `format` (`xlsx`, `csv`), `filters` (JSON : résumé lisible), `row_count` (décision 12), `created_at` ; index `(created_at)`, `(user_id)`. Modèle `ExportLog`. Écrit selon la décision 11 ; aucune donnée exportée n'y figure (seulement le résumé des filtres). Conservation : 1 an (EXI-DATA-02) : commande `export-logs:purge` planifiée chaque nuit (03:30), sur le modèle de `audit:purge` (03:00) ; test de la limite exacte d'un an.

### 2.4 Routes et droits (revue, constat 2)

Limiteur `exports` (décision 7) sur toutes les routes d'export. Refus (403, 422, 429) : aucun contenu, aucune ligne de journal.

| Export | Barrière | Permissions exigées (toutes) |
|---|---|---|
| `GET /stats/export?format=xlsx` (Excel complet) | rôle `administrateur\|cme` | `exports.create`, `dashboard.global`, `stats.companies`, `stats.learners`, `evaluations.view` |
| `GET /stats/export?format=csv&view=passages` | rôle `administrateur\|cme` | `exports.create`, `dashboard.global`, `stats.learners`, `evaluations.view` (mêmes droits que le volet apprenant qui montre commentaires et niveaux : contre-revue, constat 1) |
| `GET /stats/export?format=csv&view=companies` | rôle `administrateur\|cme` | `exports.create`, `stats.companies` |
| `GET /stats/export?format=csv&view=learners` | rôle `administrateur\|cme` | `exports.create`, `stats.learners` |
| `GET /me/passages/export?format=…` | **mêmes middlewares que `/me/passages`** : rôle `entreprise` **et** `passages.create` | + `exports.create` |
| `GET /audit-logs/export?format=…` | `audit.view` | + `exports.create` |
| `GET /export-logs`, `/export-logs/filters` | `audit.view` | — |

Permissions par vue vérifiées dans le contrôleur (cumul pour l'Excel complet). Validation 422 (format, vue, filtres existants des écrans). Direction : T-62 ; apprenant : jamais.

### 2.5 Tests (`tests/Feature/Exports/`)

- **Écran = fichier** (CDC 11.5) sur `StatsReference`, pour plusieurs jeux de filtres (aucun, deux événements, entreprise X, filière PHP, suite À l'étude, raccourci) : fichier relu (lecteur OpenSpout ; mentions du CSV reconnues avant l'en-tête) et comparé **cellule par cellule** aux réponses JSON `/stats/*` des mêmes filtres — Excel (onglets Indicateurs, Par entreprise, Par apprenant, vue croisée) et CSV (vues `companies`, `learners`) ; « Par apprenant » avec plus de 50 lignes ; vue croisée = `cross()` (campus filtré → un seul onglet).
- **Détail** (pas de route JSON équivalente, revue suggestion 5) : valeurs attendues **écrites à la main** depuis `StatsReference`, **complété dans les tests d'export** (contre-revue, constat 6) par un passage compté de D (compte désactivé, évalué) et un de F (compte supprimé, **sans évaluation**) — passages répétés A–X, passage annulé de F absent (témoin), deux opportunités sur p1, évaluation vide, « À évaluer » avec suite, niveaux partiels — en Excel et en CSV `passages`.
- « Mes passages » : fichier = réponse `/me/passages` (filtres, vue par apprenant), **en Excel et en CSV** ; autre entreprise jamais présente ; mentions avec l'événement courant.
- Journal d'audit : fichier = toutes les lignes filtrées (plus de 50), **en Excel et en CSV**.
- **Mentions** (RG-EXP-02) : présentes sur les **six** combinaisons export × format.
- **Neutralisation** : nom d'apprenant, nom d'entreprise (donc en-tête de la vue croisée), commentaire, libellé de filtre et champ du journal d'audit fictifs commençant par `=`, `+`, `-`, `@`, tabulation, retour chariot ; nombres conservés en nombres ; aucune cellule de formule.
- **Noms d'onglets** : campus fictifs `Rabat / Centre`, `Campus: [A]?`, nom de 40 caractères, nom dont le 31e caractère est une apostrophe, deux noms identiques après normalisation, deux noms ne différant que par la casse, nom égal à un onglet fixe, apostrophe finale.
- **Droits** : 5 rôles × 3 exports ; retrait séparé de `exports.create`, `passages.create` (entreprise), `dashboard.global`, `stats.companies`, `stats.learners` (dont le **CSV Détail**), `evaluations.view` selon le tableau 2.4, dans les deux formats ; entreprise limitée à ses données quels que soient les paramètres (RG-EXP-03) ; 422 ; 429 au 11e export. Aucun contenu ni journal sur refus.
- **Échecs** (revue, constat 1) : exception au 2e morceau de lignes, exception dans `close()` du writer XLSX, exception à l'insertion du journal → réponse JSON d'erreur, **aucun octet du fichier**, aucune ligne « réussie », dossier temporaire supprimé.
- **Envoi différé** (contre-revue, constat 3) : la réponse est **consommée après le retour du contrôleur** ; octets identiques au fichier préparé, `X-Export-Size` exact, dossier disparu après consommation.
- **Durabilité du journal** (2e contre-revue, constat 1) : tests de téléchargement avec **données validées** (`DatabaseMigrations`) ; depuis une **seconde connexion**, la ligne `export_logs` est visible **avant** la consommation du premier octet ; refus du téléchargement sous une transaction externe (rien d'alloué, transaction de l'appelant ni validée ni annulée).
- **Reconnexion** (2e contre-revue, constat 2) : PDO remplacé entre le réglage et le début de la transaction (simulation par `beforeStartingTransaction()`) → erreur, dossier libéré, aucune ligne de journal.
- **Confirmation perdue** (3e contre-revue, constat 1) : insertion réussie puis perte de confirmation simulée → **au plus une** ligne de journal, **aucun envoi**, dossier libéré.
- Ordre des assertions : la visibilité de la ligne depuis la seconde connexion est vérifiée **avant** toute lecture du contenu (`streamedContent()`).
- **HEAD** (2e contre-revue, constat 3) : `HEAD` sur les trois routes d'export → 405, aucun dossier temporaire, aucune ligne de journal.
- **Instant cohérent** (contre-revue, constat 2) : test à part avec `DatabaseMigrations` (données **validées**, sur le modèle de `EvaluationConcurrencyTest`) : entre la lecture des Indicateurs et celle du Détail, une seconde connexion modifie et **valide** la suite d'un passage de B → l'ancienne suite dans les deux onglets du premier fichier, la nouvelle dans l'export suivant ; transaction refermée avant le journal ; sous une transaction externe, aucune validation implicite.
- **Journal** : une ligne par export réussi (type, vue, format, filtres, `row_count` selon la décision 12, auteur) ; `/export-logs` filtré et réservé à l'administrateur ; purge à un an exactement.
- Aucun dossier temporaire restant après succès ou échec ; budget de requêtes borné.

## 3. Frontend

- `src/exports/download.ts` : `downloadExport(url)` selon la décision 10 (statut, taille reçue = `X-Export-Size`, nom tiré de `Content-Disposition`, enregistrement par lien temporaire puis libération, erreurs `ApiError` lisibles, 429 « réessayez dans une minute », 422 affiché).
- « Statistiques » : bouton **« Exporter »** à côté des onglets → menu « Excel complet (.xlsx) » et « CSV de cette vue (.csv) » ; URL construite par les **mêmes fonctions** que les lectures de l'écran (`filterParams`, raccourci, tri), sans page ; état « Préparation… », erreur sous le bouton, filtres jamais modifiés ; option absente si une permission manque.
- « Mes passages » : bouton **« Exporter »** (menu CSV / Excel) avec filtres et vue actifs.
- « Journal d'audit » : bouton **« Exporter »** (filtres actifs) et onglet **« Exports »** (liste du journal des exports, filtres auteur / type / dates, pagination).
- Tests : URL avec tous les filtres, bouton occupé, erreurs 403 / 422 / 429 / 500, corps complet mais compressé en route (accepté), corps tronqué (refusé), `X-Export-Size` absent (refusé, message « taille indisponible »), onglet « Exports » ; 375 px.

## 4. E2E

`frontend/e2e/parcours-entreprise.spec.ts` : depuis « Mes passages », export CSV : téléchargement reçu, nom, mentions et en-tête vérifiés, lignes = passages fictifs affichés (décision T-34). Environnement isolé et données fictives inchangés.

## 5. Risques et hypothèses

- Volume : quelques Mo au plus ; préparation sur disque temporaire puis envoi.
- Recette des fichiers dans **Excel et LibreOffice** (CDC 11.5), avec des fichiers produits à partir de données fictives uniquement ; vérifier aussi que l'onglet « Exports » du journal répond à TRA-01 / TRA-02 (consultation des exports), y compris face au filtre « Imports et exports » du journal d'audit.
- Le journal des exports contient les filtres (identifiants et libellés) mais aucune donnée exportée.
- Hors T-61 : export de la Direction (T-62), export du suivi des passages (T-44).

## 6. Ordre

1. Écriture, neutralisation, noms d'onglets, `ExportRunner`, `passageRows`, export des statistiques, journal, routes, tests (comparaison, échecs, droits).
2. « Mes passages » et journal d'audit (exports), `/export-logs`, purge.
3. Aperçu visuel (bouton Exporter, onglet Exports) avant le frontend, puis frontend et tests.
4. E2E, contrôles (suite rapide, complète seule, `npm run e2e`), recette (données fictives, Excel et LibreOffice), PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
