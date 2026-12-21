# Plan T-32 (JD-29) — Compléter, modifier, annuler un passage

Version 1.2 — 04/12/2026 (revue Codex : `docs/reviews/REVIEW-PLAN-T-32.md`, 3 mineurs corrigés ; contre-revue : `docs/reviews/CONTRE-REVUE-PLAN-T-32.md`, 1 mineur corrigé ; décisions 6 à 8 validées). Branche `feature/T-32-modifier` (base `develop`, `31c7a5c`).

Références : `docs/tasks/CURRENT_TASK.md` (points 1 à 5 validés le 04/12) ; CDC **ENT-06** (RG-EVA-05, 06, 09, 10), RG-PAS-07, RG-PAS-10, RG-PAS-12, PC-06, **PC-41** ; maquette `entreprise-06-modifier-evaluation` ; DECISIONS du 03/12 (T-30) et du 04/12 (T-31) ; plans T-30 v1.3 et T-31 v1.2 (verrous, sauvegarde, réconciliation, finalisation, confirmation de départ).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Sauvegarde en mode « Modifier » | **Sauvegarde automatique** comme T-31 (maquette 06, PC-42) ; bouton **« Enregistrer les modifications »** = finalisation (toutes les sauvegardes confirmées, puis retour à la liste avec un message). Écart signalé : ENT-06 dit « Enregistrer les modifications valide » ; la maquette dit « Chaque choix est sauvegardé automatiquement » | validé 04/12 |
| 2 | Écran | Même adresse `/entreprise/entretien/:id` ; passage « Évalué » → mode **« Modifier l'évaluation »** (titre, bandeau de la maquette 06, « Enregistrer les modifications » à la place de « Terminer ») ; passage « À évaluer » → mode « Entretien en cours » inchangé (c'est l'écran de « Compléter ») | validé 04/12 |
| 3 | Points d'entrée | Fiche apprenant, encadré « Déjà rencontré » : **« Compléter »** (dernier passage « À évaluer », remplace « Reprendre ») ou **« Modifier l'évaluation »** (dernier passage « Évalué »). « Mes passages » : T-33 | validé 04/12 |
| 4 | Serveur | Sauvegarde de l'évaluation **autorisée sur un passage « Évalué »**, le jour J (fin du refus `evaluation_locked`) ; statut, heures, apprenant, entreprise et événement inchangés (RG-EVA-09) ; mêmes contrôles que T-31 | validé 04/12 |
| 5 | Annuler | Inchangé (T-30, deux états, jour J) ; visible aussi en mode « Modifier » | validé 04/12 |
| 6 | Après le jour J | Mode lecture : titre « Évaluation », grille en lecture, message explicite « Les modifications ne sont plus possibles après le jour de l'événement » (critère d'ENT-06) ; boutons de la fiche : « Voir le passage » (« À évaluer ») / « Voir l'évaluation » (« Évalué ») | validé 04/12 |
| 7 | Deux sessions | Une session en mode « Entretien en cours » dont le passage est terminé ailleurs continue de sauvegarder (le passage est « Évalué », la sauvegarde reste permise) ; son « Terminer » est sans effet côté serveur (T-30) et ramène à la liste avec le message habituel ; si une relecture montre « Évalué », l'écran passe normalement en mode « Modifier » (le hook n'est pas réinitialisé) | validé 04/12 |
| 8 | « Enregistrer » sans rien en attente | Retour direct à la liste avec le message, **si rien n'est en attente et qu'aucun refus non corrigé ne reste affiché** : chaque choix a déjà été confirmé par le serveur. Pas de relecture supplémentaire ; le clic n'est pas présenté comme une nouvelle validation serveur et n'autorise aucune écriture | validé 04/12 |

## 2. Backend

- `EvaluationService::saveLocked` : suppression du refus `evaluation_locked` ; passage annulé → toujours 409 `passage_cancelled` ; jour J toujours contrôlé après le dernier verrou. Aucun autre changement (ordre des verrous, identifiant de sauvegarde, effets automatiques, journal `evaluation.updated` avec anciennes / nouvelles valeurs, RG-EVA-06).
- Statut et `ended_at` jamais touchés par une sauvegarde (déjà le cas) : test explicite.
- Commentaire de `PassageRuleException` / `CLOSED_MESSAGES` : `evaluation_locked` retiré (plus émis).
- Aucune migration, aucune route nouvelle.

Tests (`tests/Feature/Evaluations/`) :

- sauvegarde sur « Évalué » le jour J : 200, statut, `started_at` et `ended_at` inchangés, aucun nouveau passage, journal avec anciennes / nouvelles valeurs ; renvoi du même identifiant et sauvegarde sans changement → aucune ligne de journal supplémentaire ; champs hors évaluation ignorés ;
- sur « Évalué » après le jour J → 409 `passage_closed`, rien écrit ; annulé → 409 `passage_cancelled` ;
- test T-31 « fermetures » adapté (« Évalué » n'est plus refusé) ;
- concurrence (groupe « lent ») :
  - sauvegarde et Terminer **dans les deux ordres** → les deux réussissent, statut « Évalué », heure de fin inchangée, valeur sauvegardée conservée ;
  - annulation d'abord, puis sauvegarde → 409 `passage_cancelled`, aucune écriture d'évaluation (test T-31 existant) ;
  - **sauvegarde d'abord**, puis annulation (passage « Évalué ») → les deux réussissent ; le passage est annulé, l'évaluation et le journal sont conservés, le passage n'est plus compté parmi les rencontres.

## 3. Frontend

### 3.1 Écran (`CompanyInterviewPage`)

- `editable` = `can_write` et statut « À évaluer » **ou « Évalué »**.
- Mode selon le statut :

| Statut | Jour J | Titre | Bandeau | Bouton principal |
|---|---|---|---|---|
| À évaluer | oui | Entretien en cours | « Enregistré à HH:MM · … » (T-31) | Terminer l'entretien |
| Évalué | oui | **Modifier l'évaluation** | **« Passage du HH:MM · évalué. Vous modifiez l'évaluation de ce passage. L'apprenant, l'heure et la session ne changent pas. Chaque modification est tracée. »** | **Enregistrer les modifications** |
| À évaluer / Évalué | non | Évaluation | « Les modifications ne sont plus possibles après le jour de l'événement. » | — (lecture) |
| Annulé | — | Passage annulé | T-30 | — |

- « Enregistrer les modifications » : même finalisation que Terminer (commentaire envoyé tout de suite, grille figée, attente de toutes les confirmations) **sans** appel `finish`. Trois issues :
  - **succès** (tout confirmé, **aucun refus non corrigé**, y compris un refus reçu avant le clic ou lors d'un essai précédent) : caches du passage, de la liste et de la fiche mis à jour, confirmation de départ contournée, retour à la liste avec « Évaluation de Prénom Nom enregistrée. » ; si rien n'était en attente, retour direct (décision 8) ;
  - **erreur réparable** (réseau, 5xx, 422 sur une rubrique) : rien n'est annoncé, message, grille de nouveau modifiable ; une valeur refusée n'est jamais présentée comme enregistrée ; on peut corriger puis cliquer de nouveau ; un nouveau clic sans correction laisse l'erreur affichée, sans retour ni message de succès ;
  - **fermeture définitive** (409 `passage_closed` ou `passage_cancelled`, 404) : grille et bouton restent bloqués, aucune écriture relancée ; la raison métier reste affichée même si la relecture qui suit échoue (l'avertissement de relecture s'ajoute, il ne remplace pas la raison).
- Confirmation de départ, réconciliation, couples parent / dépendance, recruteurs : réutilisés sans changement.
- Message « Si vous quittez l'écran sans terminer… » remplacé en mode « Modifier » par « Chaque choix est sauvegardé automatiquement. ».

### 3.2 Fiche apprenant (`InterviewAction`)

| Dernier passage | Jour J | Hors jour J (`can_start` faux) |
|---|---|---|
| À évaluer | **Compléter** (remplace « Reprendre ») | **Voir le passage** |
| Évalué | **Modifier l'évaluation** | **Voir l'évaluation** |

Ces boutons ouvrent le passage existant ; aucun démarrage (POST) n'est envoyé.
- « Nouvel entretien » inchangé.

### 3.3 Tests

`evaluation.test.tsx` et `interview.test.tsx` : mode « Modifier » (titre, bandeau, valeurs pré-remplies, sauvegarde, « Enregistrer les modifications » → retour et message, échec de sauvegarde → pas de retour, confirmation de départ) ; issues de « Enregistrer les modifications » : PATCH 409 puis GET 503 (pas de retour, grille bloquée, raison conservée), PATCH 422 puis GET 503 puis correction et nouvel essai réussi (le choix refusé n'est pas annoncé comme enregistré), incident réseau puis reprise, rien en attente → retour direct ; refus reçu avant le clic puis clic sans correction → pas de retour, erreur conservée ; refus pendant un premier essai puis second clic sans correction → idem ; correction confirmée → retour ; sauvegarde lente en vol au clic → aucune navigation avant la confirmation ; fermeture pour `passage_closed`, `passage_cancelled` et 404 ; raison de fermeture conservée aussi pour « Terminer » ; réouverture après succès → nouvelles valeurs affichées ; lecture après le jour J (message explicite, aucune écriture) ; fiche : les 4 cas du tableau § 3.2, sans POST de démarrage ; test T-31 « passage Évalué en lecture » adapté ; une session « Entretien en cours » dont le passage devient « Évalué » ailleurs : sauvegarde acceptée, Terminer ramène à la liste.

Recette : données fictives injectées (comme T-30 / T-31), 375 px et ordinateur.

## 4. Risques et hypothèses

- Écart CDC / maquette (décision 1) : à inscrire dans `DECISIONS.md` avec le code.
- Le journal reste une ligne par sauvegarde qui change quelque chose : la « trace » de la maquette correspond au journal d'audit existant (RG-EVA-06).
- Après le jour J, la modification par l'administrateur (ADM-10) relève de T-43.

## 5. Ordre

1. Backend : suppression du refus, tests (dont concurrence).
2. Aperçu visuel du mode « Modifier » (validation), puis frontend : modes de l'écran, bouton « Enregistrer les modifications », fiche, tests.
3. Contrôles (suite rapide, puis complète seule), recette, PROGRESS, DECISIONS (texte montré avant), prompt de revue Codex.
