# Tâche courante – T-67 (JD-54) : écran d'évaluation allégé

Branche : `feature/T-67-evaluation` (base `develop`, `96544d4`). Issue Jira : JD-54.

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer) ; développement à finir vers le 31/12.

**État : fiche validée le 22/12.** Aperçu des écrans validé le 22/12.

## Références

- DECISIONS du 21/12 (« Écran d'évaluation allégé ») et maquette `docs/maquettes/T-67-evaluation.png`.
- CDC **ENT-04, ENT-05, ENT-06** : grille, tous les champs facultatifs. **RG-EVA-03** (retenu, intéressant), **RG-EVA-07** (opportunité masquée et vidée), **RG-STAT-06**.
- **PC-23** : libellés validés, remplacés sur deux points par la décision du 21/12.

## Déjà décidé (21/12)

- Visibles : décision, opportunité (au clic sur « Adéquat » ou « À l'étude », comme aujourd'hui), commentaire, « Je souhaite revoir cet apprenant ».
- Repliés dans « Plus de détails », facultatif : appréciation (rubrique 3), points forts et points à améliorer (rubrique 4).
- « Retenu » devient « Adéquat » et « Non retenu » devient « Non adéquat » **partout**.
- « Annuler ce passage » passe dans le menu « … », toujours avec confirmation.

## Demandé le 22/12 (retour sur la fiche)

- **La décision reste toujours visible** quand l'entreprise fait défiler l'évaluation.
- **Recruteur : toutes les informations sont facultatives** (nom, fonction, e-mail, téléphone). Remplace la décision du 04/12 et RG-EVA-15 (nom, e-mail et téléphone obligatoires).

**Écart avec la maquette** : elle cite « Opportunité » dans « Plus de détails ». La réponse de l'utilisateur l'emporte : l'opportunité reste en dehors.

## Points tranchés (validés le 22/12)

1. **Libellés des chiffres.** La décision ne donne que les deux mots de base. Proposition :

   | Aujourd'hui | Proposé |
   |---|---|
   | Retenus / Apprenants retenus | Adéquats / Apprenants adéquats |
   | Retenus au moins une fois | Adéquats au moins une fois |
   | Retenu par (entreprises) / retenu par 3 | Adéquat pour (entreprises) / adéquat pour 3 |
   | Passages retenus | Passages adéquats |

2. **Deux mots proches.** La rubrique 3 contient déjà le critère « **Adéquation au poste** » (Faible, Partielle, Bonne, Excellente). Une entreprise peut choisir « Non adéquat » et « Adéquation : Bonne ». Proposition : garder ce critère tel quel (libellé du CDC) ; il est replié, donc loin de la décision.
3. **Valeurs enregistrées inchangées.** La base, l'API et les adresses gardent `retenu`, `non_retenu` et `retenus` : les évaluations et les liens existants restent valables. Seuls les textes changent.
4. **En-têtes des exports.** Les colonnes changent de nom (« Adéquat (passages) »…). Un fichier exporté avant garde les anciens noms.
5. **Détails déjà remplis.** À la réouverture, le bloc reste replié et indique ce qu'il contient (« 3 renseignés »). Replier n'efface rien.
6. **Erreur dans un détail replié.** Si le serveur refuse un choix de ce bloc, il s'ouvre tout seul pour montrer le message.
7. **Titres.** « 1. Suite envisagée » devient « Décision », sans numéros de rubriques, comme sur la maquette. Les phrases d'aide sous les trois choix disparaissent de l'écran et restent lues par les lecteurs d'écran.
8. **Raccourcis de rubriques** (pastilles au-dessus de la grille) : retirés, l'écran étant assez court.
9. **Menu « … »** : présent pendant l'entretien et pendant une modification le jour J, avec la seule action « Annuler ce passage ».
10. **Décision fixe.** Ordinateur : les trois choix restent en haut de la colonne d'évaluation. Téléphone : une seule ligne de trois boutons, sous les onglets « CV / Évaluation », pour laisser de la place à la saisie. L'opportunité défile avec le reste.
11. **Recruteur : au moins une information.** Aucun champ n'est obligatoire, mais un recruteur entièrement vide n'est pas créé : « Recruteur non précisé » existe déjà pour ce cas.
12. **Recruteur sans nom.** Les écrans affichent à la place son e-mail, sinon son téléphone, sinon sa fonction.
13. **Doublons.** Même e-mail : le recruteur existant est choisi, comme aujourd'hui. Sans e-mail : seulement si les quatre informations sont identiques (double clic).
14. **Recruteur injoignable.** S'il n'a ni e-mail ni téléphone, le suivi de la CME affiche aussi le contact de l'entreprise.

## Texte ajouté à DECISIONS (22/12)

> 22/12/2026 | **Recruteur : informations facultatives, et décision toujours visible (T-67).** Dans « Je souhaite revoir cet apprenant », le nom, la fonction, l'e-mail et le téléphone du recruteur sont tous facultatifs ; il en faut au moins un pour ajouter un recruteur. Sans nom, l'e-mail, le téléphone ou la fonction est affiché. Sans e-mail ni téléphone, le suivi affiche aussi le contact de l'entreprise. La décision (Adéquat, À l'étude, Non adéquat) reste visible pendant le défilement. | Remplace la décision du 04/12 sur les champs obligatoires et RG-EVA-15 | Demande de l'utilisateur du 22/12/2026

## Périmètre

- **Écran d'entretien** : `CompanyInterviewPage.tsx`, `EvaluationGrid.tsx`, `evaluationApi.ts`. L'enregistrement automatique (`useEvaluationAutosave.ts`) n'est pas modifié.
- **Libellés côté écrans** : « Mes passages », suivi des passages, statistiques (tableaux, graphiques, filtres, vue d'ensemble).
- **Libellés côté serveur** : `Evaluation.php`, message de `EvaluationService.php`, `StatsFilters.php`, `StatsExport.php`.
- **Recruteur** : migration (nom, e-mail et téléphone peuvent être vides), `RecruiterService`, contrôle de saisie, formulaire ; affichage dans la grille, le suivi et son export, la fiche entreprise (CME et Direction).
- **Tests** : textes attendus mis à jour, nouveaux tests du bloc replié et du menu ; parcours E2E de l'entreprise.

## Critères d'acceptation

- Un entretien se termine sans ouvrir « Plus de détails ».
- L'opportunité apparaît sur « Adéquat » et « À l'étude », et disparaît (vidée) sur « Non adéquat ».
- Un choix fait dans « Plus de détails » est enregistré, puis conservé après repli, rechargement et réouverture.
- Un refus du serveur sur un choix replié est visible sans action de l'utilisateur.
- « Annuler ce passage » demande toujours une confirmation. Le menu s'utilise au clavier (ouverture, Échap, retour du focus).
- « Retenu » et « Non retenu » n'apparaissent plus dans aucun écran, message ou export.
- Les chiffres des statistiques et des exports sont identiques avant et après.
- Les trois choix restent visibles et cliquables pendant tout le défilement, à 375, 820 et 1 280 px, sans cacher le champ en cours de saisie.
- Un recruteur s'ajoute avec une seule information, quelle qu'elle soit ; un recruteur vide est refusé par le serveur.
- Aucun écran ni export n'affiche un recruteur sans texte. Les recruteurs déjà enregistrés ne changent pas.
- L'apprenant ne voit toujours aucune évaluation.
- Écrans vérifiés à 375, 820 et 1 280 px, avec données fictives.

## Hors périmètre

Modifier le CDC ; modifier ou supprimer un recruteur ; ajouter ou supprimer une rubrique ; changer les listes d'opportunités ou d'étiquettes ; changer les calculs ; les règles du jour J ; les défauts E-13 à E-16 et E-23.
