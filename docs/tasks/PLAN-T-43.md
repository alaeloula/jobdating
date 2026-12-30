# Plan T-43 (JD-35) — Régularisation d'un passage par l'administrateur

Version 1.0 du 28/12/2026. Fiche `CURRENT_TASK.md` validée le 28/12 ; décision ajoutée à `DECISIONS.md`. Aucune dépendance ni aucun droit nouveau.

## 1. Données

Migration sur `passages`, sans changer le sens des lignes existantes :

- `start_time_known` (vrai par défaut) : faux si l'administrateur ne connaît pas l'heure. `started_at` reste obligatoire et vaut alors minuit, heure du Maroc, le jour de l'événement : le passage est classé en premier dans la journée.
- `created_by_admin` et `cancelled_by_admin` (faux par défaut).
- `admin_updated_at` (vide par défaut) : dernière évaluation, fin ou changement d'apprenant par l'administrateur.

Mention calculée à un seul endroit : « Créé par l'administration » si `created_by_admin`, sinon « Modifié par l'administration » si `admin_updated_at` est rempli.

## 2. Serveur

1. **`PassageCorrectionService`** (nouveau) : créer, terminer, changer l'apprenant, annuler. Même ordre de verrous que T-30 : événement (partagé) → inscription de l'entreprise (exclusif, à la création) → tentative → passage (exclusif). L'événement vient du passage, jamais de l'événement courant.
2. **Contrôles, après les verrous** : événement non archivé ; jour J atteint (heure du Maroc) ; entreprise et apprenant inscrits et non retirés ; heure saisie le jour de l'événement et pas dans le futur ; passage non annulé.
3. **Rencontre déjà enregistrée** : refus 409 avec le nombre de passages ; l'écran demande confirmation et renvoie ce nombre. S'il a changé entre-temps, la question est posée de nouveau. Même règle au changement d'apprenant.
4. **Double envoi** : `attempt_id` comme pour l'entreprise. Même identifiant avec un autre contenu : refus.
5. **`EvaluationService`** : les règles de la grille sont extraites dans une partie commune. L'entreprise garde son contrôle du jour J ; l'administrateur a le sien. Le recruteur choisi par l'administrateur ne devient pas le choix habituel de l'entreprise.
6. **Changer l'apprenant** : l'écran envoie l'apprenant affiché ; s'il a changé entre-temps, refus 409. L'évaluation, le suivi et les commentaires restent liés au passage.
7. **Écran de l'entreprise ouvert pendant ce changement** : ses sauvegardes, « Terminer » et « Annuler » envoient l'apprenant affiché ; s'il est différent, refus 409 « L'administration a corrigé l'apprenant de ce passage » et rechargement. Une page ouverte avant la mise à jour n'envoie pas ce champ : refus seulement si l'apprenant a été changé. La reprise d'un démarrage ne rend jamais le passage d'un autre apprenant.
8. **Audit** : nouvelles actions « Passage créé par l'administration » et « Apprenant du passage changé » ; terminer, annuler et évaluer gardent les actions existantes, avec l'administrateur comme auteur.

## 3. Routes (`/api/v1`)

Rôle administrateur **et** permission indiquée ; tout autre rôle : 403.

| Route | Permission |
|---|---|
| `GET /passage-corrections/options` (événements ouverts, puis entreprises et apprenants inscrits) | `passages.create` |
| `POST /passage-corrections` | `passages.create` |
| `GET /passage-corrections/{id}` (passage, évaluation, choix de la grille, recruteurs de l'entreprise) | `evaluations.update` |
| `PATCH /passage-corrections/{id}/evaluation`, `POST …/{id}/finish` | `evaluations.update` |
| `PATCH /passage-corrections/{id}/learner` | `passages.change_learner` |
| `POST /passage-corrections/{id}/cancel` | `passages.cancel` |

Réponses existantes : `start_time_known` ajouté partout où `started_at` est rendu ; la mention est ajoutée au suivi et aux réponses de l'entreprise, jamais à celles de l'apprenant.

## 4. Écrans

- **Suivi des passages** : « Ajouter un passage » et, dans le détail, « Corriger ». Administrateur seulement.
- **Création** (`/suivi-passages/nouveau`) : événement, entreprise, apprenant avec recherche, heure ou « Je ne connais pas l'heure ». Ensuite, ouverture de la page de correction.
- **Correction** (`/suivi-passages/:id/corriger`) : grille de l'entreprise réutilisée, sauvegarde automatique, « Changer l'apprenant », « Marquer comme évalué », « Annuler le passage » dans le menu « … ». Pas de CV ni d'ajout de recruteur sur cette page.
- **Entreprise** : mention dans « Mes passages » et dans le détail.
- **« Heure non renseignée »** : une seule fonction d'affichage pour l'entreprise, l'apprenant, le suivi et les statistiques. Exports : la date, suivie de « heure non renseignée », sans nouvelle colonne.
- États prévus : chargement, réseau coupé (saisie gardée), session expirée, événement archivé ou passage annulé entre-temps, aucun inscrit, passage introuvable.

## 5. Tests

- **Serveur** : les cinq rôles sur chaque route ; veille, jour J et lendemain ; événement archivé ou passé ; non-inscrit ou retiré ; heure future ou d'un autre jour ; heure inconnue dans chaque réponse et chaque export ; doublon confirmé ou non ; double envoi ; changement d'apprenant pendant une sauvegarde, un démarrage repris ou une fin par l'entreprise ; statistiques, alertes et « Mes passages » avant et après ; audit ; panne au milieu d'une action.
- **Écran** : boutons selon le rôle, création, confirmations, erreurs, mention, heure inconnue.
- **Existant** : tous les tests de l'évaluation par l'entreprise restent verts sans modification de leurs attentes.
- **Défauts volontaires** sur les droits, le jour J, le doublon et le changement d'apprenant ; navigateur à 375, 820 et 1 280 px, données fictives.

## 6. Ordre

1. Migration et heure inconnue. 2. Création et annulation. 3. Règles communes de la grille et évaluation. 4. Changement d'apprenant et protection de l'entreprise. 5. Écrans. 6. Défauts volontaires et navigateur. 7. Revue Codex, corrections, suite complète, E2E.

## 7. Risques

- **Extraction des règles de la grille** : c'est le code le plus sensible de l'entreprise. Elle est faite seule, avec ses tests existants verts, avant d'ajouter l'administrateur.
- **Deux auteurs en même temps le jour J** : comme entre deux téléphones de la même entreprise, la dernière valeur enregistrée dans une rubrique est gardée ; le journal montre les deux.
- **Migration sur le serveur** : ajout de colonnes seulement ; la recette sera mise à jour avec `deploy.sh`, après sauvegarde.
