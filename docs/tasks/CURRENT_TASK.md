# Tâche courante – T-32 (JD-29) : compléter, modifier, annuler un passage

Branche : `feature/T-32-modifier` (base `develop`, `31c7a5c`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint S4 « Rencontre et évaluation ».

## Références

- CDC V2 : **ENT-06** (compléter, modifier, annuler ; RG-EVA-05, 06, 09, 10 ; critères d'acceptation), RG-PAS-07, RG-PAS-10, RG-PAS-12, PC-06, **PC-41**.
- Maquette : `entreprise-06-modifier-evaluation` (« Modifier l'évaluation » : bandeau « Passage du HH:MM · évalué », grille pré-remplie, « Chaque choix est sauvegardé automatiquement »).
- DECISIONS : 03/12 (T-30 : jour J, passages annulés), 04/12 (T-31 : grille, recruteurs, écran d'entretien).
- Code : écran `/entreprise/entretien/:id` et grille (T-31 : passage « Évalué » affiché en lecture ; refus serveur `evaluation_locked`) ; fiche apprenant (T-30 : encadré « Déjà rencontré à HH:MM », bouton « Reprendre ») ; `EvaluationService` ; `PassageService::cancel` (annulation déjà possible sur « À évaluer » et « Évalué », le jour J).

## Ce que dit la référence

- **Compléter** (passage « À évaluer ») : rouvre **le même passage**, avec les valeurs déjà saisies ; « Terminer l'entretien » le passe à « Évalué ».
- **Modifier l'évaluation** (passage « Évalué ») : écran « Modifier l'évaluation », pré-rempli ; seules les rubriques de l'évaluation changent (ni apprenant, ni heure, ni statut) ; chaque modification est journalisée.
- **Annuler** : depuis le détail du passage, après confirmation, le jour J.
- **Après le jour J** : l'entreprise consulte seulement ; modification refusée avec un message explicite. L'administrateur (ADM-10) relève de T-43.
- « Compléter » et « Modifier » ne créent jamais de passage (RG-EVA-10).

## Points à trancher (proposés le 04/12)

1. **Contradiction CDC / maquette** : ENT-06 dit « Enregistrer les modifications valide », la maquette 06 dit « Chaque choix est sauvegardé automatiquement ». Proposition : **sauvegarde automatique** comme T-31 (même grille, PC-42), plus un bouton **« Enregistrer les modifications »** qui sert de finalisation (attend que tout soit sauvegardé, puis revient à la liste avec un message). Le statut reste « Évalué », l'heure de fin ne change pas.
2. **Écran** : même adresse `/entreprise/entretien/:id`, en mode « Modifier l'évaluation » pour un passage « Évalué » (titre, bandeau de la maquette 06, bouton « Enregistrer les modifications » à la place de « Terminer ») ; mode « Entretien en cours » inchangé pour « À évaluer ».
3. **Points d'entrée dans T-32** : la fiche apprenant (encadré « Déjà rencontré ») propose **« Compléter »** pour un passage « À évaluer » (remplace « Reprendre ») et **« Modifier l'évaluation »** pour un passage « Évalué ». « Mes passages » (avec « Compléter » / « Modifier » par ligne) reste dans T-33.
4. **Serveur** : la sauvegarde de l'évaluation est autorisée sur un passage « Évalué » le jour J (fin du refus `evaluation_locked`) ; mêmes contrôles qu'en T-31 (périmètre, jour J après les verrous, identifiant de sauvegarde, journal).
5. **Annuler** : inchangé (déjà présent sur les deux états depuis T-30), visible aussi en mode « Modifier ».

## Hors périmètre

- « Mes passages », tableau de bord (T-33) ; saisie ou modification par l'administrateur après le jour J (T-43) ; suivi CME (T-44).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
