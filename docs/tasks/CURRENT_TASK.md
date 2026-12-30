# Tâche courante – T-49 (JD-51) : corriger les erreurs connues avant le JobDating

Branche prévue : `fix/T-49-erreurs-connues` (base `develop`, `4295ea8`), à créer après validation. Issue Jira : JD-51.

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer) ; développement à finir vers le 31/12.

**État : tri et fiche validés le 29/12. Plan : `PLAN-T-49.md`, validé le 29/12 avec la version « cartes » de la page « Entreprises ». Code terminé le 29/12, non commité. Revue Codex reçue (6 constats) et corrigée le 29/12, un reste reporté en E-37 ; contre-revue 1 reçue (4 constats) : 1 et 2 corrigés, 3 et 4 reportés en E-38 et E-39. Contre-revue 2, la dernière, reçue le 30/12 (6 constats) : 1, 2, 3 et 5 corrigés, 4 et 6 reportés en E-40 et E-41. Suite backend complète passée le 30/12 (1 190 tests). E2E passé le 30/12. Restent les commits et la PR.**

## Références

- `docs/ERREURS_A_CORRIGER.md`, E-01 à E-36 : description, fréquence et correction prévue de chaque cas.
- CDC 11.8 (recette), EXI-ERG-02 ; fuseau du Maroc : RG-STAT-08.
- Tâches d'origine : T-01 (E-30, E-31), T-05 (E-01, E-03), T-11 (E-04), T-13 (E-06), T-65 (E-16), T-67 (E-27).

## Résultat du tri (29/12)

Tri fait en relisant la liste et le code actuel. Les défauts n'ont pas été reproduits à nouveau.

| Décision | Erreurs |
|---|---|
| **À corriger (7)** | E-03, E-04, E-06, E-16, E-27, E-30, E-31 |
| **À tester, puis corriger si besoin (1)** | E-01 |
| **À fermer sans code (5)** | E-07, E-21, E-24, E-32, E-36 |
| **À laisser (23)** | E-02, E-05, E-08 à E-15, E-17 à E-20, E-22, E-23, E-25, E-26, E-28, E-29, E-33 à E-35 |

## Ce qui sera corrigé

| # | Résultat attendu |
|---|---|
| **E-30** | L'heure du Maroc affichée est juste même si le navigateur n'est pas à jour. |
| **E-31** | Un arrêt demandé pendant le démarrage d'un conteneur PHP est pris en compte tout de suite, au lieu d'attendre jusqu'à 11 minutes. |
| **E-27** | La décision reste visible dans une fenêtre large et très basse, et sur une tablette en paysage avec le clavier ouvert. |
| **E-16** | Un ancien recruteur n'est plus présélectionné pendant que le dernier choix est relu. |
| **E-03** | Un nouveau lien ouvert sur une page d'activation ou de réinitialisation déjà affichée est vérifié. |
| **E-04** | La page « Entreprises » tient dans 375 px : sur téléphone, chaque entreprise est une carte avec tous ses boutons visibles (deux onglets). |
| **E-06** | Historique des imports (apprenants et entreprises) : après une erreur, « Réessayer » et « Précédent » restent disponibles. |
| **E-01** | Une réponse tardive de l'ancien compte n'affiche ni ce compte, ni « Le serveur ne répond pas ». |

## Constat du 29/12 sur E-30

Le serveur (PHP 2026.6) connaît le passage du Maroc à UTC+0 depuis le **20/09/2026**. Node et le Chromium de test de ce PC affichent aussi la bonne heure. Un navigateur dont la liste des fuseaux est plus ancienne afficherait une heure de trop. Le nombre de téléphones concernés est inconnu.

Une date d'avant le 20/09/2026 ne doit pas être décalée : la correction dépend de la date affichée, pas seulement de l'heure actuelle.

## Points à valider

1. **E-30 corrigée dans tous les cas**, même si l'essai des CME le 29/12 ne montre aucun écart : quelques téléphones justes ne prouvent rien pour ceux des entreprises.
2. **E-24 : garder « Retenu » et « Non retenu »** dans les anciennes lignes du journal d'audit. Un journal ne se réécrit pas.
3. **Les 23 cas laissés restent dans la liste**, avec la mention « laissée le 29/12 ». Les cas corrigés ou fermés passent dans une partie « Terminées ».
4. **Retours des CME du 29/12** : triés à part. Un petit défaut peut rejoindre T-49 avec accord ; une nouvelle demande devient un autre ticket.
5. **Une seule PR** pour toute la tâche, avec un commit par sujet.

## Plan

1. **E-30** : décalage du Maroc connu de l'écran depuis le 20/09/2026 ; un seul module de l'écran affiche toutes les heures et remplace les formats répétés dans 11 fichiers.
2. **E-31** : point d'entrée PHP, sans changer l'arrêt normal des tâches en cours.
3. **E-01 et E-03** : session et liens reçus par e-mail.
4. **E-16 et E-27** : écran d'évaluation, partagé avec la correction par l'administrateur (T-43).
5. **E-04 et E-06** : pages « Entreprises » et imports.
6. Pour chaque correction : un test qui échoue avant et passe après, ou un essai dans Chromium pour l'affichage.
7. Vérification au navigateur à 375, 820 et 1 280 px, avec données fictives ; revue Codex ; suite complète et E2E avant la PR.

## Critères d'acceptation

- Avec un fuseau périmé simulé, une heure de janvier 2027 est juste sur les écrans entreprise, apprenant, CME et administrateur ; une heure de juillet 2026 reste inchangée.
- Un conteneur arrêté juste après son démarrage s'arrête en quelques secondes ; un import en cours finit toujours avant l'arrêt.
- À 1 280 × 382 px, les trois choix de la décision restent visibles après un clic dans « Commentaire ».
- Interrupteur du recruteur coupé puis rallumé pendant la relecture : jamais l'ancien recruteur.
- Page « lien invalide » ouverte, puis nouveau lien dans le même onglet : le nouveau lien est vérifié et le jeton disparaît de l'adresse.
- À 375 px, la page « Entreprises » ne défile pas horizontalement, avec ou sans formulaire ouvert.
- Page suivante d'un historique d'import en erreur : le retour et le nouvel essai fonctionnent.
- Ancien champ `opportunities` absent de l'évaluation (ajout validé le 29/12, prévu par le plan T-65) ; « Mes passages » inchangé.
- Aucun changement des droits, des données enregistrées, des statistiques ni des exports.

## Hors périmètre

Les 23 cas laissés ; changement de la page « Entreprises » sur ordinateur ; nouvelle dépendance ; version de recette du 30/12 (déploiement séparé) ; T-68.
