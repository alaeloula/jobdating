# Tâche courante – T-31 (JD-28) : grille d'évaluation avec sauvegarde automatique

Branche : `feature/T-31-evaluation` (base `develop`, `ba6f769`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint S4 « Rencontre et évaluation ».

## Références

- CDC V2 : **ENT-05** (grille, RG-EVA-01 à 04, 07, 08), RG-EVA-05, 06, 09, 10 (ENT-06), **RG-PAS-11** et ENT-04 « perte de connexion », PC-23, PC-40, PC-42, modèle `evaluations` et `evaluation_tags` (8.2).
- Présentation V2, évolution 1 : rubrique 6 « Entretien complémentaire », **RG-EVA-11 à 15**, RG-SUI-01 (le suivi lui-même relève de T-44, JD-50).
- DECISIONS : 16/11 (rubrique 6 conservée telle que dans la V2 ; suivi des passages CME), 03/12 (T-30 : jour J, passages annulés).
- Maquettes : `entreprise-05-entretien-en-cours`, `entreprise-ordi-03-entretien`, V2 figures 1 et 2 (rubrique 6, ajout d'un recruteur).
- Code : écran `/entreprise/entretien/:id` (T-30, zone « Grille d'évaluation : disponible prochainement »), `PassageService` (verrous, jour J), référentiels `opportunity_types` et `evaluation_tags_ref` (T-02), contrat `TagUsage` (à remplacer par T-31, protocole de verrou), modèle `CompanyRecruiter` et table `company_recruiters` (T-11).

## Grille (ENT-05 + V2)

1. Suite envisagée : Retenu · À l'étude · Non retenu (choix unique, valeurs fixes).
2. Opportunité envisagée : choix multiple (référentiel), affichée si Retenu ou À l'étude ; masquée **et vidée** si Non retenu (RG-EVA-07).
3. Quatre critères à 4 niveaux décrits (fixes) : compétences techniques, communication, motivation, adéquation ; niveau rappelé en toutes lettres.
4. Points forts / à améliorer : étiquettes (référentiel), choix multiple.
5. Commentaire : 2 000 caractères maximum.
6. Entretien complémentaire : interrupteur indépendant de la suite ; recruteur de l'entreprise (dernier utilisé proposé), ajout d'un recruteur (nom, e-mail, téléphone obligatoires ; fonction facultative) ou « Recruteur non précisé ».

Tous les champs sont facultatifs ; chaque choix est enregistré sur le serveur (« Non sauvegardé, nouvelle tentative… » en cas d'échec).

## État (04/12)

Code terminé ; plan `docs/tasks/PLAN-T-31.md` v1.2 ; revue, contre-revue et six vérifications Codex, dernière « À fusionner » ; DECISIONS du 04/12 (trois lignes). Commit et PR vers `develop`.

## Points tranchés (validés le 04/12)

1. **Périmètre** : grille complète (rubriques 1 à 6) sur l'écran d'entretien d'un passage « À évaluer », le jour J. Pour un passage « Évalué » : évaluation affichée **en lecture** ; « Modifier l'évaluation » et « Compléter » depuis « Mes passages » restent pour T-32 / T-33. Le **suivi** CME créé par une demande d'entretien complémentaire (RG-SUI) reste pour T-44 : T-31 enregistre seulement la demande et le recruteur.
2. **Sauvegarde** : une écriture par choix (champ modifié seulement), envoyées **une par une dans l'ordre** ; commentaire envoyé après une courte pause de frappe (≈ 1 s) et en quittant le champ ; nouvelle tentative automatique en cas d'échec. Deux recruteurs sur le même passage : la dernière valeur reçue pour un champ l'emporte.
3. **Journal** (RG-EVA-06) : une ligne par sauvegarde réelle, avec les champs changés (ancienne et nouvelle valeur) ; aucune ligne pour une sauvegarde sans changement.
4. **Choix toujours modifiables pendant l'entretien** (précision du 04/12) : aucun choix n'est verrouillé après une sélection ; le recruteur change d'avis librement (autre suite, autre niveau, étiquette retirée ou ajoutée, commentaire modifié, demande d'entretien complémentaire désactivée), et chaque changement est sauvegardé. Un choix unique (suite, niveau) peut aussi être **retiré** en appuyant de nouveau dessus (retour à « Non renseigné »). Cas distinct : une étiquette ou une opportunité **désactivée par l'équipe CME dans « Référentiels »** n'est plus proposée ; si elle avait déjà été choisie pour ce passage, elle reste affichée et peut être retirée.
5. **Recruteurs** : dans T-31, l'entreprise peut **ajouter** un recruteur depuis la grille ; ni modification ni suppression (à décider plus tard). « Dernier recruteur utilisé » = celui de la dernière demande d'entretien complémentaire de l'entreprise.
6. **Écriture fermée** après le jour J et sur un passage annulé (comme T-30) ; lecture de l'évaluation par son entreprise tant que l'événement reste courant.

## Hors périmètre

- Modifier l'évaluation d'un passage « Évalué », Compléter (T-32) ; « Mes passages » et tableau de bord (T-33) ; suivi CME et statut de suivi (T-44) ; saisie par l'administrateur (T-43) ; statistiques (T-5x).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
