# Tâche courante – T-65 (JD-52) : opportunité à choix unique

Branche : `feature/T-65-opportunite-unique` (base `develop`, `3b8b2b2`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint **S6 – Suivi de la journée et mise en ligne**. **À faire en premier** : change la saisie du jour J (événement du 25/12).

## Références

- DECISIONS **16/12 « Opportunité : un seul choix »** (retour de l'équipe du 16/12) : un seul choix parmi **Stage de pré-embauche**, **Emploi (CDI / CDD)** et **Autre** ; « Autre » affiche un texte **facultatif** (150 caractères au plus), vidé si on change de choix ; **Alternance** et **Freelance / mission** désactivées ; le **type final** du suivi (T-44) n'utilise plus que ces 3 valeurs ; évaluations existantes à plusieurs opportunités : une seule gardée, n'importe laquelle.
- CDC V2 : **ENT-05** rubrique 2 (« Choix multiple, affiché si Retenu ou À l'étude » — **remplacé** par la décision), **RG-EVA-02** (tous les champs facultatifs), **RG-EVA-07** (rubrique masquée et vidée si « Non retenu »), **RG-EVA-08** (référentiel administré, ADM-09), modèle 8.2 (`evaluation_opportunities`), STAT (répartition des opportunités), PC-23 (libellés).
- DECISIONS 16/11 « Référentiels » (aucune valeur supprimée : désactivée ou libellé corrigé) ; 04/12 « Grille d'évaluation : effets automatiques » (opportunités vidées si la suite devient « Non retenu » ou est retirée) ; 15/12 « Suivi des passages (T-44) » (type final).
- Code existant :
  - référentiel `opportunity_types` (`seed_key`, `active`, `position`), `ReferentialsSeeder::OPPORTUNITIES`, écran des référentiels (`frontend/src/referentials`) ;
  - grille : `evaluation_opportunities`, `EvaluationService` (`opportunity_ids`, sauvegarde automatique avec `save_id`), `EvaluationGrid.tsx`, `useEvaluationAutosave.ts`, `evaluationApi.ts` ;
  - lecture : `EvaluationResource`, « Mes passages » de l'entreprise (`CompanyPassageList`, `MyPassageRowResource`), fiche du suivi (T-44) ;
  - statistiques (`StatsService`, filtre « opportunité », graphiques) et exports (`StatsExport`, `CompanyPassagesExport`, `FollowUpExport`) ;
  - suivi T-44 : `FollowUpStatusService` (type final parmi les opportunités actives).

## Points à trancher (proposés le 16/12) — **validés le 16/12**, tels que proposés

1. **Stockage** : remplacer la table `evaluation_opportunities` par deux colonnes de `evaluations` — `opportunity_type_id` (facultatif) et `opportunity_other` (texte, 150 caractères, rempli seulement avec « Autre ») — avec reprise des données existantes, puis suppression de la table ? (Alternative : garder la table avec une contrainte « une seule ligne par évaluation » ; plus de code à garder, moins clair.)
2. **Reconnaître « Autre »** : par sa clé fixe `opportunity.autre` (le libellé reste modifiable à l'écran des référentiels) ?
3. **Référentiel des opportunités** : il reste administrable (libellé, ordre, désactivation, **ajout**) comme aujourd'hui ? Une valeur ajoutée par l'administrateur s'affiche comme une option de plus, sans texte libre. Ou bien on **verrouille** la liste aux 3 valeurs (plus d'ajout) ?
4. **Désactivation d'Alternance et de Freelance** : par une **migration de données** (et le seeder ne les recrée plus actives), pour qu'elle s'applique aussi à la future base de production ? Elles restent lisibles sur les anciennes évaluations (décision du 16/11).
5. **Écran de la grille** : la rubrique devient des **boutons radio** (un seul choix, avec possibilité de **désélectionner** puisque le champ est facultatif) ; « Autre » choisi → champ texte avec compteur « n / 150 », enregistré par la sauvegarde automatique (pas d'enregistrement à chaque frappe : même rythme que le commentaire de la grille) ?
6. **Effets automatiques** : la suite devient « Non retenu » ou est retirée → l'opportunité **et** le texte « Autre » sont vidés (RG-EVA-07, décision du 04/12) ; une opportunité autre qu'« Autre » → texte vidé ?
7. **Type final du suivi (T-44)** : les mêmes 3 valeurs, **sans** texte libre pour « Autre » (les commentaires de l'équipe CME servent à préciser) ? Un type final déjà enregistré sur une valeur désactivée reste affiché (décision 5 de T-44).
8. **Lecture** : l'opportunité s'affiche « Autre : *texte* » (ou « Autre » si vide) dans « Mes passages » de l'entreprise, la fiche du suivi, et les exports (une seule colonne « Opportunité »). Jamais visible par l'apprenant (inchangé).
9. **Statistiques** : la répartition des opportunités compte désormais **une** opportunité par évaluation ; « Autre » est une catégorie, sans le détail des textes ; le filtre « opportunité » devient un filtre sur cette valeur unique (choix multiple de valeurs conservé dans le filtre) ?
10. **Reprise des données existantes** : une évaluation à plusieurs opportunités garde **la première dans l'ordre du référentiel** (règle simple et reproductible) ; la reprise est journalisée dans le résumé de la migration, pas dans le journal d'audit ?
11. **Hors périmètre** : la saisie ne change pas pour les autres rubriques ; aucun changement pour l'apprenant ; aucune nouvelle permission.

Précision de la validation du 16/12 : point 3 — le référentiel des opportunités **reste administrable** (libellé, ordre, désactivation, ajout).
