# Tâche courante – T-30 (JD-27) : démarrer et terminer un entretien

Branche : `feature/T-30-entretien` (base `develop`, `d48dff7`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint S4 « Rencontre et évaluation ».

## Références

- CDC V2 : **ENT-04** (scénario, alternatifs, annulation, exceptions), **RG-PAS-01 à 12**, ENT-03 (scénario « déjà évalué », RG-ENT-06), RG-STAT-04, modèle `passages` (8.2, 8.4), PC-03, PC-06, PC-07, PC-42.
- DECISIONS : 23/11 (événement courant seulement pour l'entreprise), 30/11 (liste et fiche ouvertes après le jour J tant que l'événement est courant).
- Maquettes : `entreprise-03-fiche-apprenant`, `entreprise-04-fiche-deja-rencontre`, `entreprise-05-entretien-en-cours`, `entreprise-ordi-03-entretien`.
- Code : contrat `App\Contracts\EventUsage` (point d'extension et protocole de verrous de T-14, à remplacer par T-30), `CompanyLearnerScope`, fiche T-24 (`InterviewAction` désactivé), liste T-23 (« Rencontré » annoncé pour T-30).

## État (03/12)

Code terminé, revue et contre-revue Codex « À fusionner » ; plan `docs/tasks/PLAN-T-30.md` v1.3 ; DECISIONS du 03/12 (trois lignes). Commit et PR vers `develop`.

## Périmètre (confirmé le 03/12)

- **Démarrer l'entretien** depuis la fiche : crée le passage « À évaluer » (heure de début, auteur), puis ouvre l'écran « Entretien en cours ».
- **Écran « Entretien en cours »** (maquettes 05 et ordi-03) : apprenant, bandeau « Passage enregistré à HH:MM », **Terminer l'entretien** (statut « Évalué », heure de fin), **Annuler ce passage** (confirmation, annulation logique). La grille d'évaluation (ENT-05) arrive dans cet écran avec **T-31**.
- **« Rencontré × n »** dans la liste et la fiche ; encadré « Déjà rencontré à HH:MM » et **« Nouvel entretien »** avec confirmation (RG-ENT-06).
- Comptage réel des passages (`EventUsage`) pour les règles des événements et des participants.
- Journal d'audit.

## Hors périmètre

- Grille d'évaluation et sauvegarde automatique (T-31) ; « Compléter », « Modifier » (T-32) ; tableau de bord et « Mes passages » (T-33) ; passage créé par l'administrateur (T-43, ADM-10) ; suivi CME (T-44).

## Points confirmés le 03/12 (après la revue Codex du plan)

1. Périmètre ci-dessus (démarrer, terminer, annuler depuis l'écran, « Rencontré × n »).
2. Démarrage, fin et annulation **le jour J seulement** (heure du Maroc) ; lecture possible après.
3. Double soumission : **identifiant de tentative** réutilisé en cas de nouvel essai ; **10 secondes** en filet, sauf pour un « Nouvel entretien » confirmé.
4. Apprenant déjà rencontré : heure du dernier passage, « Reprendre » et « Nouvel entretien » avec confirmation ; le détail de l'évaluation viendra avec T-31 / T-32.
5. Passages annulés : ignorés par les statistiques et « Rencontré × n », mais comptés pour les règles des événements (suppression, date, retraits) afin de garder l'historique.
6. Droits par route : voir la matrice du plan (`docs/tasks/PLAN-T-30.md`, v1.1, §2.4).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
