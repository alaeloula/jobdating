# Plan T-65 (JD-52) : opportunité à choix unique

Version **v1.5** (16/12/2026), après la revue Codex du plan (`docs/reviews/REVIEW-PLAN-T-65.md`, « Plan à revoir » : 3 majeurs, 4 mineurs, 1 suggestion), sa contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-65.md`, « Plan à revoir » ; corrections signalées « contre-revue, constat n ») et sa 2e contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-65-2.md`, « Plan à revoir » : 1 majeur, 1 mineur ; corrections signalées « 2e contre-revue, constat n »). Branche `feature/T-65-opportunite-unique`, base `develop` `3b8b2b2`. Références : `docs/tasks/CURRENT_TASK.md` (11 points validés le 16/12), DECISIONS 16/12 « Opportunité : un seul choix » et sa 3e contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-65-3.md`, « Plan à revoir » : 1 majeur, 1 mineur, 1 suggestion). **Décision du responsable technique (16/12)** : après un refus touchant la suite ou l'opportunité, **règle simple** de relecture du groupe (§ 3.1), au lieu de réconcilier les saisies faites pendant l'attente. Puis 4e contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-65-4.md`, « Plan à revoir » : 2 majeurs, 2 mineurs, 1 suggestion ; corrections signalées « 4e contre-revue, constat n » ; constat 3 reporté en **E-13**). Puis 5e contre-revue (`docs/reviews/CONTRE-REVUE-PLAN-T-65-5.md`, **« Plan validé après corrections mineures »** ; scénario 2 septies ajouté).

Réponses du responsable technique aux questions de la revue (16/12) :
- **Grille restée ouverte pendant la mise à jour** : elle reste affichée ; son prochain envoi à l'ancien format est refusé avec « La page n'est plus à jour : rechargez-la. », sans rien enregistrer de ce lot (§ 2.5). La mise à jour n'a **jamais lieu un jour d'événement** : une page ouverte avant ne peut donc plus rien écrire (§ 2.1, procédure).
- **Export du suivi (T-44)** : **oui**, une colonne « Opportunité » (choix de l'entreprise le jour J), distincte de « Type final » (§ 2.6).
- **Valeur ajoutée ou réactivée dans le référentiel** : **oui**, elle est aussi proposée comme type final ; « trois » est le nombre de valeurs actives au départ (§ 1.7).

## 1. Décisions (validées le 16/12)

1. **Stockage** : deux colonnes sur `evaluations` — `opportunity_type_id` (facultatif, clé étrangère `restrictOnDelete`) et `opportunity_other` (texte, 150 caractères au plus, `NULL` sauf avec « Autre »). La table `evaluation_opportunities` est reprise puis supprimée (§ 2.1).
2. **« Autre »** est reconnu par sa clé fixe `opportunity.autre` (`seed_key`), jamais par son libellé.
3. **Référentiel** : reste administrable (libellé, ordre, désactivation, ajout). Une valeur ajoutée est une option de plus, sans texte libre.
4. **Alternance et Freelance** désactivées par une **migration de données** (clés `opportunity.alternance`, `opportunity.freelance`) ; le seeder les crée inactives sur une base neuve et ne réactive jamais une valeur existante.
5. **Grille** : boutons radio, désélection possible (champ facultatif) ; « Autre » → champ texte « n / 150 », enregistré par la sauvegarde automatique au même rythme que le commentaire.
6. **Effets automatiques** : suite « Non retenu » ou retirée → opportunité et texte vidés ; opportunité autre qu'« Autre » ou retirée → texte vidé.
7. **Type final du suivi** (T-44) : les valeurs **actives** du référentiel — trois au départ, plus toute valeur ajoutée ou réactivée ensuite —, sans texte libre ; un type final enregistré sur une valeur désactivée reste affiché et sélectionné (décision 5 de T-44, inchangée).
8. **Lecture** : « Autre : *texte* » (ou « Autre » si vide) dans « Mes passages » de l'entreprise, la fiche du suivi et les exports. Jamais pour l'apprenant.
9. **Statistiques** : une opportunité par évaluation ; « Autre » est une catégorie, sans le détail des textes. Deux lectures, **inchangées** (contre-revue, constat 5) :
   - **catalogue du filtre** « Opportunité » : **toutes** les valeurs du référentiel, désactivées comprises (Alternance et Freelance restent filtrables pour retrouver d'anciens passages), choix multiple ;
   - **séries** de la répartition : les valeurs actives, plus les valeurs inactives présentes dans les résultats.
10. **Reprise** : une évaluation à plusieurs opportunités garde la première dans l'ordre du référentiel (`position`, puis `id`) ; aucune ligne d'audit ; un **résumé** (nombre d'évaluations reprises, dont à plusieurs opportunités) est écrit dans la sortie de la migration et dans le journal technique.
11. **Hors périmètre** : autres rubriques, espace apprenant, permissions.

## 2. Backend

### 2.1 Données (migration `2026_12_16_100000_single_opportunity_on_evaluations`) — revue, constat 3

MySQL valide implicitement chaque changement de structure : la migration ne peut pas être une seule transaction. Elle est donc **relançable** : chaque étape vérifie l'état avant d'agir.

1. Ajouter `evaluations.opportunity_type_id` (nullable) et `opportunity_other` (`varchar(150)`, nullable) **si absentes**.
1 bis. **Index et clé étrangère** de `opportunity_type_id` créés **chacun dans une étape séparée**, **si absents** d'après `information_schema` (un arrêt entre la colonne et la clé est rattrapé à la relance ; contre-revue, constat 3).
2. **Si la table `evaluation_opportunities` existe** : recopier, pour **chaque** évaluation, l'opportunité de plus petite `(position, id)` dans la colonne — **toutes les valeurs sont recalculées**, pas seulement les colonnes `NULL` (2e contre-revue, constat 2) : une relance corrige d'elle-même un écart laissé par un arrêt. C'est sûr, car l'application reste en maintenance tant que la migration n'a pas réussi (aucune écriture nouvelle à préserver).
3. **Contrôle avant suppression** (contre-revue, constat 3) :
   - **schéma** : les deux colonnes, l'index et la clé étrangère existent (`information_schema`) ;
   - **données** : pour toute évaluation qui a au moins une ligne dans l'ancienne table, la colonne vaut **exactement** l'opportunité de plus petite `(position, id)` — ni une autre de ses opportunités, ni `NULL` ;
   - sinon, exception : la table n'est **pas** supprimée ; le message donne le **nombre** d'évaluations en écart et leurs **identifiants** (aucun nom) ; la relance reprend aux étapes 1 bis et 2, qui recalculent tout. Si l'écart persiste après relance : restauration de la sauvegarde (procédure, étape 3), toujours en maintenance.
4. Écrire le résumé (décision 10), puis supprimer `evaluation_opportunities`.
5. Désactiver les lignes `opportunity.alternance` et `opportunity.freelance` si elles existent.
6. `down()` : recrée la table et y recopie la colonne, puis supprime les deux colonnes. **Pertes assumées et documentées** : une seule opportunité par évaluation (les autres ont été supprimées à l'étape 4), les textes « Autre » perdus, la désactivation non annulée.

**Procédure de bascule** (à reporter dans PROGRESS et dans le guide de mise en ligne de T-01), dans cet ordre :
1. **jamais un jour d'événement** : à la date de l'événement courant, l'entreprise peut écrire (`PassageService::isOpen`) ; en dehors, le serveur refuse toute écriture d'entreprise. Une page ouverte avant la bascule — y compris un renvoi d'un lot déjà enregistré dont la réponse s'est perdue — ne peut donc plus rien modifier (contre-revue, constat 2). **Exception à éviter** : ne pas avancer la date d'un événement au jour même (démonstration) pendant qu'une page ouverte avant la bascule existe encore ;
2. maintenance (`php artisan down`) : plus aucune écriture ; attendre la fin des requêtes en cours ;
3. **sauvegarde restaurable** de la base ;
4. migration, puis contrôle du résumé ;
5. `php artisan up`.
Aujourd'hui, aucune production n'existe : seules les bases locales et de recette sont concernées.

**Seeder** (revue, constat 7) : Alternance et Freelance créées avec `active = false` sur une base neuve ; le journal de création enregistre l'**état réel** (`active` vrai ou faux), et non plus toujours `true`. Une valeur homonyme saisie à la main avant le premier seeder (sans clé) reçoit la clé sans changement d'état, comme aujourd'hui : cas d'une base non initialisée par le seeder, **non pris en charge** (documenté).

### 2.2 Modèle et règles

- `Evaluation` : relation `opportunity()` (`belongsTo`), suppression de `opportunities()` ; `OPPORTUNITY_OTHER_MAX = 150` ; `opportunityLabel()` → « Autre : texte », « Autre » ou le libellé (`null` sans opportunité).
- `OpportunityType::OTHER_KEY = 'opportunity.autre'` et `isOther()`.

### 2.3 Écriture (`EvaluationService`, `MyEvaluationController`) — revue, constat 5

- Champs de la sauvegarde : `opportunity_id` (entier ou `null`) et `opportunity_other` (texte ou `null`). Validation de forme : `nullable|integer`, `nullable|string|max:150`. Texte nettoyé (espaces de début et de fin ; vide → `null`).
- **Champ omis** et **champ envoyé à `null`** sont distingués (`array_key_exists`), comme pour les autres rubriques.
- Ordre sur l'état fusionné :
  1. suite hors « Retenu / À l'étude » → `opportunity_id = null` (422 si une opportunité est **envoyée** dans ce même lot, comme aujourd'hui) ;
  2. opportunité finale différente d'« Autre » ou absente → si un texte **non vide** a été **envoyé** dans ce lot : **422** `opportunity_other` (« Le texte ne s'applique qu'à l'opportunité « Autre ». ») ; sinon (texte omis) `opportunity_other = null` automatiquement ;
  3. opportunité **nouvellement choisie** : ligne relue sous `sharedLock`, active exigée (sinon 422 « Une opportunité choisie n'est plus proposée : actualisez la liste. ») ; une valeur déjà enregistrée et désactivée depuis reste valable tant qu'on ne la change pas.
- Tout refus 422 est levé **avant** l'application : ni évaluation modifiée, ni marqueur `save_id`, ni audit (règle actuelle).
- `state()` : `opportunity_id`, `opportunity_other` ; l'empreinte du `save_id` porte sur la charge **normalisée** (texte nettoyé ; champ omis distinct de `null`).
- Journal (`EvaluationLabels`) : `opportunity_id` → libellé ; `opportunity_other` → texte.

### 2.4 Lecture

- `EvaluationResource` : nouveaux champs `opportunity` (`{id, label, active, is_other}` ou `null`) et `opportunity_other`.
- Options de la grille (`MyEvaluationController`) : chaque opportunité porte `is_other`.
- `opportunityLabel()` utilisé par `MyPassageRowResource`, `CompanyPassageList`, `CompanyPassagesExport`, `StatsService` (détail des passages), `StatsExport` et la fiche du suivi (`FollowUpService::detail`).
- Les `with('evaluation.opportunities')` deviennent `with('evaluation.opportunity')`.

### 2.5 Bascule d'une page déjà ouverte — revue, constat 2

- **Lecture compatible** : `EvaluationResource` garde **en plus** l'ancien champ `opportunities` (`[{id, label, active}]`, 0 ou 1 élément) ; une grille déjà chargée continue de s'afficher. Ce champ de compatibilité est retiré par **T-49** (avant la recette), noté dans `ERREURS_A_CORRIGER.md`.
- **« Mes passages »** (contre-revue, constat 4) : `opportunities` de `MyPassageRowResource` (`["Autre : texte"]`, 0 ou 1 élément) est le **contrat définitif** de la liste, utilisé par l'écran livré par T-65 ; **T-49 ne le retire pas**.
- **Écriture refusée à l'ancien format** : une sauvegarde qui contient la clé `opportunity_ids` reçoit **422** avant toute lecture du registre ou écriture, avec le code `client_outdated` et l'erreur `opportunity_ids` : « La page n'est plus à jour : rechargez-la. » — distinct de `save_id_conflict`. Un renvoi d'une ancienne sauvegarde (réponse perdue) reçoit la même réponse.
- Conséquence pour l'ancienne page : elle affiche le message sur la rubrique et renvoie ses autres rubriques sans `opportunity_ids` (comportement actuel du 422). La bascule n'ayant jamais lieu un jour d'événement (§ 2.1), ces renvois sont **refusés par la règle du jour J** : rien n'est écrit (4e contre-revue, constat 5).
- **Renvoi d'un lot déjà enregistré avant la bascule** (réponse perdue) : couvert par la procédure (jamais un jour d'événement, § 2.1) ; pas de reconnaissance de l'ancienne empreinte.
- Tests : ancien lot mixte (commentaire + `opportunity_ids`) → 422 `client_outdated`, rien écrit ; lecture des anciens champs ; renvoi d'un ancien `save_id` → 422 `client_outdated`, rien écrit ; puis, hors du jour J, le lot partiel que l'ancienne page renvoie (commentaire seul, nouvel identifiant) → refusé par la règle du jour J, rien écrit.

### 2.6 Statistiques, exports et suivi — revue, constat 6

- Statistiques : filtre `whereIn('e.opportunity_type_id', ids)` ; répartition `GROUP BY e.opportunity_type_id` ; la somme vaut le nombre de passages avec opportunité (commentaire de `StatsService` mis à jour).
- **Export du suivi** (`FollowUpExport`, CSV et onglet « Suivi » du XLSX) : nouvelle colonne **« Opportunité »** (choix de l'entreprise, `opportunityLabel()`), placée avant « Type final », lue dans le même chemin groupé que la liste (`FollowUpService::rows()`, jointure sur `e.opportunity_type_id`).
- Suivi : `FollowUpStatusService` et options inchangés dans leur logique (types actifs, plus le type déjà enregistré).

### 2.7 Tests

- **Migration** (base de test, données fictives) : reprise avec égalité de `position` (départage par `id`) ; un cas où l'ordre par `position` contredit l'ordre des `id` ; évaluation sans opportunité ; table supprimée ; Alternance et Freelance désactivées, autres valeurs intactes ; **relance** après un arrêt simulé (colonnes déjà présentes, table encore là) ; **arrêt après la colonne et avant la clé étrangère** → la relance crée la clé avant toute suppression ; relance qui **recalcule** une colonne mal classée ou restée `NULL` (écart posé avant la relance) et réussit ; **contrôle seul** (écart injecté **après** la recopie, contre-revue 3, suggestion) qui bloque la suppression sur une valeur mal classée ou un `NULL` inattendu, avec nombre et identifiants ; une évaluation **sans** ligne dans l'ancienne table garde `NULL` ; cycle `up` → `down` → `up` avec champs remplis (pertes documentées vérifiées).
- **Écriture** : choix unique ; « Autre » avec et sans texte ; texte nettoyé, 150 / 151 caractères ; texte non vide envoyé avec une autre opportunité, avec `null`, ou avec une suite incompatible → 422 sans écriture, sans marqueur, sans audit ; texte omis et opportunité changée → texte vidé ; suite « Non retenu » ou retirée → les deux vidés ; opportunité désactivée : refusée si nouvelle, gardée si déjà enregistrée ; renvoi du même `save_id` (même charge normalisée, avec et sans texte) ; journal ; ancien format (§ 2.5).
- **Lecture** : ressource (nouveaux et anciens champs), options (`is_other`), « Mes passages », exports (« Autre : texte » en CSV et XLSX, y compris la nouvelle colonne du suivi), fiche du suivi.
- **Statistiques** : référence de calcul (`StatsReference`) adaptée ; **deux textes « Autre » différents** → une seule catégorie ; filtre et export donnent les mêmes passages ; catalogue du filtre avec une valeur **inactive sans passage** (toujours proposée) et séries sans elle ; aucune réponse de l'espace apprenant ne contient l'opportunité ni le texte.
- **Suivi** : options du type final = valeurs actives (3 au départ ; une valeur ajoutée apparaît) + type déjà enregistré désactivé.
- **Référentiels** : seeder sur base neuve (Alternance et Freelance inactives, journal fidèle) et sur base existante (aucune réactivation).

## 3. Frontend

### 3.1 Sauvegarde automatique (`useEvaluationAutosave.ts`) — revue, constats 1 et 4

- **Groupe** : `['outcome', 'opportunity_id', 'opportunity_other']` remplace `['outcome', 'opportunity_ids']`. Il est traité **comme un tout** à la réception d'une réponse réussie (règle actuelle).
- **Texte « Autre »** : une minuterie de frappe, **la même mécanique que le commentaire**, généralisée à une minuterie par champ texte (`comment`, `opportunity_other`) :
  - chaque frappe incrémente la version du texte ;
  - l'instantané de relecture marque `-1` le texte dont la minuterie tourne ;
  - `busy` est vrai tant qu'une minuterie de texte tourne ;
  - `flush()` vide **toutes** les minuteries de texte avant d'attendre la file ;
  - au démontage, les minuteries sont effacées (comportement actuel ; la page bloque la sortie tant que `busy`, voir ci-dessous).
- **Effacement par un choix** (suite incompatible, opportunité ≠ « Autre » ou retirée) :
  - version du texte **incrémentée même si le texte paraît déjà vide** (même règle que pour les opportunités et le recruteur aujourd'hui) ;
  - minuterie du texte **annulée** ;
  - **`opportunity_other: null` est toujours inscrit dans la file**, qu'un texte y soit ou non (contre-revue, constat 1) : un texte déjà **enregistré** est ainsi effacé même si l'utilisateur revient à « Autre » avant l'envoi suivant (les deux choix fusionnent, l'effacement reste) ;
  - cet effacement reste dans la file jusqu'à une **nouvelle frappe** du texte, qui le remplace ;
  - le contenu d'un lot **déjà parti** n'est jamais modifié : sa réponse ne rétablit pas le texte, puisque sa version a changé.
- **Refus 422 dont une erreur porte sur un champ du groupe — règle simple** (décision du 16/12, 3e contre-revue, constats 1 et 2). Elle ne se déclenche que si la réponse 422 désigne `outcome`, `opportunity_id` ou `opportunity_other` (4e contre-revue, constat 1) ; un refus qui ne désigne qu'une rubrique hors groupe (une étiquette, par exemple) garde le traitement actuel : les champs valides du lot, **groupe compris**, sont renvoyés ensemble, sauf saisie plus récente ; `save_id_conflict` garde son traitement propre (tout le lot repart sous un nouvel identifiant). Si la règle simple se déclenche :
  1. les champs du groupe **ne partent plus** : ceux du lot refusé ne sont pas remis en file, ceux déjà en file en sont **retirés**, la minuterie du texte est **annulée** ; les rubriques hors groupe du lot suivent la règle actuelle (renvoyées, sauf saisie plus récente) ;
  2. le groupe passe en **resynchronisation** : ses champs sont désactivés à l'écran, aucun nouveau choix ni frappe n'y est possible ; **dès ce moment**, l'écran affiche : « Les modifications de la suite, de l'opportunité et de son texte n'ont pas été enregistrées. » (4e contre-revue, constat 2) ;
  3. une **relecture** du détail est lancée (mécanisme actuel `onRejected`) ; à sa réponse, les trois champs prennent **l'état enregistré relu**, quelles que soient leurs versions locales (qui sont incrémentées pour qu'aucune réponse plus ancienne ne les remplace ensuite) ;
  4. le groupe redevient modifiable et le message devient : « Les valeurs enregistrées de la suite et de l'opportunité ont été rétablies : vérifiez-les. » ;
  5. si la relecture échoue, le groupe reste désactivé ; le message de l'étape 2 **reste affiché**, à côté de « Réessayer » (relecture) ;
  6. **finalisation** (4e contre-revue, constat 4) : la resynchronisation fait partie du critère de `flush()` (pas seulement du drapeau d'affichage `busy`) ; « Terminer » et « Enregistrer les modifications » attendent sa fin et sont **réveillés** à son issue : relecture réussie → la finalisation échoue comme pour un refus (l'utilisateur vérifie, puis recommence) ; relecture en échec → la finalisation échoue, rien n'est envoyé ni annoncé. Un refus reçu pendant une finalisation l'interrompt toujours (règle actuelle).
  - **Perte acceptée** : les changements faits dans ces trois champs entre l'envoi refusé et le refus sont abandonnés ; la perte est **toujours annoncée** par le message. Cas rare (opportunité désactivée ou modification concurrente pendant l'attente).
- **Scénarios testés** (en inspectant les PATCH envoyés et l'état final) :
  1. sauvegarde en vol ; « Autre » + texte en file ; « Emploi » ; retour à « Autre » avant l'envoi suivant → l'ancien texte ne repart pas ;
  1 bis. texte « Autre » **déjà enregistré** ; sauvegarde indépendante en vol ; « Emploi » puis retour à « Autre » avant l'envoi suivant → le PATCH contient `opportunity_other: null` et le texte est effacé côté serveur ;
  1 ter. même cas, mais une sauvegarde **du texte** est déjà en vol → sa réponse ne rétablit pas le texte ; l'effacement part ensuite ;
  2. lot « Autre » + texte refusé (valeur devenue inactive) → aucun PATCH du groupe avant la relecture ; le groupe affiche l'état relu et le message ;
  2 bis. même refus reçu pendant une frappe du texte (minuterie en cours), puis après la fin de cette frappe (texte en file) → aucun PATCH du texte ; texte remplacé par l'état relu ;
  2 ter. même refus reçu après un changement de suite compatible ou un nouveau choix (« À l'étude », « Autre », texte) → ces changements sont abandonnés, l'état relu et le message s'affichent ; la suite n'est **pas** envoyée seule ;
  2 quater. relecture **retenue** : le message d'abandon est visible **avant** sa réponse ; puis relecture en échec → message toujours visible, groupe désactivé, « Réessayer » ; une rubrique hors groupe modifiée pendant ce temps est enregistrée normalement ;
  2 quinquies. lot mixte « Stage » + étiquette devenue inactive, refus qui ne désigne que `strength_ids` → « Stage » est renvoyé (règle actuelle), aucun message d'abandon ; variante où l'étiquette **et** l'opportunité sont refusées → règle simple ;
  2 septies. lot « Stage » + étiquette devenue inactive ; pendant l'envoi, la suite passe à « Non retenu » ; refus qui ne désigne que `strength_ids` → le renvoi garde « Non retenu », **n'inclut ni l'ancien « Stage » ni un texte non vide** (un effacement automatique compte comme une saisie plus récente : la valeur locale effacée part, ou la rubrique n'est pas renvoyée) ; la suite relue est « Non retenu » (5e contre-revue, constat 1) ;
  2 sexies. « Terminer » puis « Enregistrer les modifications », chacun cliqué **avant** le 422, puis **après** le 422 pendant la relecture : aucune requête de fin ni navigation pendant l'attente ni après un échec ; « Réessayer » accessible ; après relecture réussie, la finalisation est à refaire et aboutit ;
  3. réponse tardive d'une sauvegarde ou d'une relecture pendant une nouvelle frappe du texte → la frappe gagne ;
  4. frappe du texte puis « Terminer » ou « Enregistrer les modifications » tout de suite, avec le commentaire aussi en attente → les deux PATCH sont confirmés **avant** la transition.

### 3.2 Écran

- `evaluationApi.ts` : `opportunity_id`, `opportunity_other` ; options avec `is_other` ; `SetField` sans `opportunity_ids`.
- `EvaluationGrid.tsx` : rubrique en **boutons radio** (`role="radiogroup"`, désélection — détail fixé par l'aperçu), champ « Précisez (facultatif) » avec compteur « n / 150 » sous « Autre » ; rubrique « faite » si une opportunité est choisie ; valeur désactivée déjà enregistrée affichée avec « (désactivée) ».
- `CompanyInterviewPage.tsx` : `busy` inclut le texte en attente (avertissement de sortie conservé) ; « Terminer » et « Enregistrer les modifications » passent par `flush()`, qui envoie aussi le texte « Autre ».
- Lecture : `CompanyPassagesPage` et `myPassagesApi.ts` (liste `opportunities` à 0 ou 1 élément, forme inchangée), fiche du suivi (`FollowUpsPage`, ligne « Opportunité »), statistiques (`StatsPage`, `StatsCharts`, `statsApi.ts`).
- Aperçu visuel (`show_widget`) de la rubrique avant de coder l'écran.
- Tests : grille (choix unique, désélection, « Autre » et texte, vidage, délai, version protégée, scénarios 1 à 4 ci-dessus), « Mes passages », fiche du suivi, statistiques.
- **E2E** (`parcours-entreprise.spec.ts`) — revue, constat 8 : un passage fictif « Autre » avec un texte, « Terminer » **avant** la fin du délai de frappe ; contrôle de la valeur relue (« Autre : texte » dans « Mes passages ») et de la cellule de l'export CSV (en-tête « Opportunités » conservé, voir § 4) ; bouton radio « Stage de pré-embauche » pour l'autre passage.

## 4. Risques et hypothèses

- **Sauvegarde automatique** : partie la plus sensible (T-31 a demandé plusieurs contre-revues). Le plan généralise les mécanismes existants (minuterie, versions, groupes) ; après un refus du groupe, la **règle simple** (relecture, message) remplace toute réconciliation des saisies faites pendant l'attente.
- **Bascule** : couverte par la lecture compatible, le refus explicite de l'ancien format (§ 2.5) et la procédure (jamais un jour d'événement, § 2.1) ; le champ de compatibilité de la grille est retiré par T-49, celui de « Mes passages » est définitif.
- **Migration** : relançable (colonnes, index et clé étrangère vérifiés séparément), contrôlée avant suppression (schéma et valeur exacte), appliquée en maintenance après sauvegarde ; `down()` avec pertes documentées.
- **Données locales** : 1 évaluation à 2 opportunités dans la base `jobdating` (aucun nom lu) ; elle en garde une. L'utilisateur remplacera ces données.
- **Export « Mes passages »** : l'en-tête « Opportunités » est **conservé** (pas de rupture pour ceux qui ouvrent déjà le fichier) ; la cellule contient au plus une valeur.
- Aucune dépendance ajoutée.

## 5. Ordre

1. Migration, modèle, seeder et leurs tests.
2. Écriture (dont l'ancien format) et lecture de l'évaluation ; tests.
3. Statistiques, exports (dont la colonne du suivi), suivi ; tests.
4. Aperçu de la rubrique, puis sauvegarde automatique et écran ; tests.
5. Mutations, recette fictive, PROGRESS, revue Codex du code.
