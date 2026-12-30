# Plan T-49 (JD-51) — Corriger les erreurs connues avant le JobDating

Version 1.1 du 29/12/2026 (parties 4 et 5 précisées pendant le code). Fiche `CURRENT_TASK.md` validée le 29/12. Aucune migration, aucune dépendance, aucun droit ni aucune route nouveaux.

Règle commune : le défaut est d'abord reproduit par un test (ou dans Chromium pour l'affichage), puis corrigé.

## 1. E-30 — Heure du Maroc

- Un seul module, `frontend/src/lib/moroccoTime.ts`, fournit tous les formats de date et d'heure. Il remplace les formats répétés dans 11 fichiers.
- Date affichée à partir du **20/09/2026 à 01:00 UTC** : calcul en UTC+0, sans la liste des fuseaux du navigateur. Avant : calcul du navigateur, inchangé.
- **Écart avec la fiche** : elle prévoyait un décalage envoyé par le serveur. Une date fixe dans l'écran suffit et évite de changer les réponses de l'API. Si le Maroc change encore d'heure, une mise à jour de l'application est nécessaire dans les deux cas.
- Un test compare ce module à la liste des fuseaux de Node pour les 12 mois à venir : il échoue si le Maroc change d'heure et que Node le sait.
- Un test interdit d'écrire `Africa/Casablanca` ailleurs dans `frontend/src`.

## 2. E-31 — Arrêt pendant le démarrage

- Cause : le premier processus du conteneur ignore le signal d'arrêt tant qu'il n'a pas de réponse prévue. `init: true` ajoute un petit processus qui le transmet ; `scheduler` l'utilise déjà.
- `docker-compose.prod.yml` : `init: true` pour `php`, `worker-default` et `worker-imports`. Le point d'entrée ne change pas.
- Essai du 29/12 avec l'image de recette et un démarrage simulé : 15,7 s (arrêt forcé au délai de 15 s) sans, 0,6 s avec.
- À vérifier : un worker qui traite une tâche la finit avant l'arrêt ; `php-fpm` s'arrête proprement (SIGQUIT).

## 3. E-01 et E-03 — Session et liens

- **E-01** : test avec une réponse `/me` retardée pendant un changement de compte. Depuis T-62, elle est rejetée ; il faut vérifier que l'écran ne passe pas à « Le serveur ne répond pas ». Si c'est le cas, `fetchMe` garde l'identité déjà installée au lieu de signaler une erreur.
- **E-03** : `useLinkToken` traite chaque nouveau jeton de l'adresse : il annule la vérification précédente, repart de « Vérification du lien… », puis retire le jeton de l'adresse. Le mot de passe déjà tapé et l'ancien message sont effacés. Même comportement pour l'activation et la réinitialisation.

## 4. E-16 et E-27 — Écran d'évaluation

- **E-16** : la grille retient le dernier recruteur choisi sur cet écran et le propose en premier. Pendant une relecture des choix, aucun autre recruteur n'est présélectionné.
- **E-27** : fenêtre de 500 px de haut ou moins : les deux colonnes ne défilent plus séparément, la page défile et la décision reste fixée en haut. Tablette couchée avec le clavier ouvert : les colonnes ne changent pas (l'écran sauterait à chaque saisie), la décision suit le haut de la partie visible. Fenêtre plus haute sans clavier : rien ne change.
- Contrôle aussi sur la page de correction de l'administrateur (T-43), qui partage la grille.

## 5. E-04 et E-06 — Entreprises et imports

- **E-04**, deux causes trouvées : la grille de la page prend la largeur du tableau, et le titre caché « Actions » sort de la zone qui défile. Largeur mesurée à 375 px : 523 px aujourd'hui, 375 px après correction.
- Choix validé le 29/12 : **cartes** sous 768 px, une par entreprise, avec tous ses boutons visibles ; même chose pour l'onglet « Participantes à l'événement ». L'ordinateur garde le tableau. Sur une seule colonne, le formulaire, la confirmation ou le message qui s'ouvre est amené à l'écran.
- **E-06** : après une erreur, l'historique affiche « Réessayer » et « Précédent », pour les apprenants comme pour les entreprises.

## 6. Documents

`ERREURS_A_CORRIGER.md` : cas corrigés et fermés dans une partie « Terminées » ; 23 cas marqués « laissée le 29/12 » ; colonnes de la ligne E-31 remises en ordre. `PROGRESS.md` à la fin.

## 7. Vérifications

- Tests d'écran, lint, types et build ; tests de connexion et de mots de passe côté serveur.
- Défauts volontaires sur chaque correction.
- Navigateur à 375, 820 et 1 280 px, plus 1 280 × 382 px, avec données fictives.
- Revue Codex, corrections, suite complète, E2E avec accord, puis PR.

## 8. Risques

- **E-27** touche l'écran le plus utilisé le jour J : les contrôles au clavier de T-67 sont refaits à toutes les tailles.
- **E-31** change l'arrêt de tous les conteneurs PHP : essai avec l'image réelle avant la recette.
