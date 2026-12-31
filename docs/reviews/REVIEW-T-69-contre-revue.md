# Contre-revue 1 du code T-69 — conventions, une case à cocher

**Date** 30 décembre 2026 · **Branche** `feature/T-69-conventions-case` · **Base `develop` et HEAD** `84fed9d`

**Tâche** JD-56 · **Événement** janvier 2027. Revue du diff de travail et des nouveaux fichiers T-69. [Revue initiale](REVIEW-T-69-conventions-case.md) · [Corrections annoncées](../PROGRESS.md) · [Fiche de tâche](../tasks/CURRENT_TASK.md)

## Vérification des constats

| Constat de la revue | Statut | Preuve |
| --- | --- | --- |
| 1. Un ancien clic peut recocher après un aller-retour sur la page | **Corrigé** | Dans Chromium, un ou deux clics en attente restent visibles au retour. Après 305 secondes hors page, la liste repart bien d’un chargement, puis les cases en attente gardent leur état. Un nouveau clic sur la case en attente ne produit aucun POST supplémentaire. Les tests retrouvent aussi un refus arrivé hors page. Après déconnexion puis connexion d’un autre compte, le banc ne retrouve aucun choix ni refus de l’ancien et aucun de ses clics en file ne part. Après un `401`, un seul POST sur les deux clics atteint l’API. |
| 3. La liste peut masquer une convention après signature et retrait simultanés | **Corrigé** | Le test MySQL signe et retire une entreprise entre les deux lectures sur une autre connexion. La première réponse conserve l’entreprise participante et la suivante montre sa convention après retrait. Retirer la transaction fait échouer l’assertion sur la première réponse. Les lectures sont simples et les écritures simultanées du test se terminent. Les quatre autres tests de concurrence passent. |
| 4. Une écriture confirmée peut rester affichée comme non enregistrée | **Corrigé en partie** | Une nouvelle lecture réussie du même événement retire l’incertitude ou l’ancien avertissement. Une mise à jour locale du cache et une lecture d’un autre événement laissent le message en place. Un `404` suivi d’une convention recochée donne la bonne annonce. En revanche, une première lecture ancienne ou une lecture mise en pause peut encore donner « Non enregistré » alors que la convention existe. Après un `204`, la case recochée garde aussi une annonce contradictoire. Voir les constats 1 et 3. |
| 5. Le refus disparaît quand le dernier événement est supprimé | **Corrigé en partie** | Hors événement ou lorsqu’une recherche masque la ligne, Chromium montre un seul message avec le nom de l’entreprise. « Fermer » rend le focus au titre si la ligne manque, et à la case si elle est éditable. En lecture seule, le focus retombe sur le document. Avec un autre événement affiché, il peut aller à la case de cet autre événement. Voir le constat 5. |
| 6. Une confirmation masquée bloque l’actualisation | **Corrigé en partie** | La recherche ferme la confirmation et le test de minuterie vérifie la reprise. Une réponse qui rend l’événement non modifiable masque la confirmation et permet la lecture suivante. Si cette lecture rend l’événement à nouveau modifiable, l’ancienne confirmation réapparaît et suspend de nouveau l’actualisation. Voir le constat 4. |
| 7. Le total diffère des cases pendant l’enregistrement | **Corrigé** | Le test montre le total dès la coche et son retour après un refus. Sur une entreprise retirée, Chromium passe de « 1 signée sur 2 entreprises » à « 0 signée sur 2 entreprises » pendant la suppression, avec la case décochée, puis à « 0 signée sur 1 entreprise » après disparition de la ligne. |

## Nouveaux constats

### 1. Majeure — La vérification d’une réponse perdue peut utiliser une liste antérieure à l’écriture

**Confirmé dans Chromium avec une API fictive. Rare, fausse l’état affiché d’une convention enregistrée, à corriger.** Cocher A et retenir le POST. Quitter « Conventions » plus de cinq minutes pour laisser expirer la liste en cache. Revenir et retenir le premier GET, qui a lu A encore vide. Le serveur enregistre ensuite A et la réponse du POST se perd. La demande de vérification réutilise ce GET en cours. Quand il répond, l’écran affiche A décochée et « Non enregistré », alors que le banc contient la convention. Le banc ne compte que deux GET au total, celui d’origine et celui du retour.

**Second scénario confirmé.** Pendant un POST dont la réponse se perd après enregistrement, couper la connexion. La lecture demandée reste en pause et aucun GET supplémentaire ne part. Le cache a encore un statut de succès. L’écran utilise son ancienne liste pour afficher « Non enregistré ». Au retour du réseau, le GET retrouve la convention et le message disparaît.

**Correction minimale.** Après une réponse incertaine, obtenir une lecture lancée après cette réponse et attendre son résultat effectif. Annuler explicitement la lecture antérieure, y compris quand le cache est vide. Si la lecture est en pause ou qu’aucun résultat récent n’est disponible, garder « Enregistrement non confirmé ». Tester les deux ordres de réponses et compter les GET. `frontend/src/agreements/useTicks.ts:65–71,114–127` · `frontend/src/agreements/api.ts:43–45`

### 2. Mineure — Un refus de relecture en arrière-plan quitte une autre page autorisée

**Confirmé dans Chromium avec une API fictive. Rare, interrompt un parcours encore autorisé, à corriger.** Cocher A puis ouvrir « Entreprises » pendant que la réponse est retenue. Simuler le retrait de la seule permission de gérer les conventions. Rendre le `201` du POST déjà accepté et un `403` à la lecture lancée hors page. L’utilisateur quitte « Entreprises » pour `/pilotage`, malgré l’accès toujours ouvert à « Entreprises ». C’est le refus du GET de « Conventions » qui déclenche la redirection globale.

**Correction minimale.** Traiter le `403` de la relecture hors écran dans le contexte de « Conventions ». Préserver la redirection pour un refus du parcours actif et la gestion globale de l’expiration de session. Tester une réponse tardive quand la page courante appartient à un autre périmètre. `frontend/src/agreements/useTicks.ts:65–71,144–149` · `frontend/src/agreements/api.ts:43–45` · `frontend/src/lib/api.ts:194–201` · `frontend/src/auth/guards.tsx:27–50`

### 3. Mineure — Une suppression réussie annonce « décochée » après une nouvelle coche

**Confirmé dans Chromium avec une API fictive. Rare, effet sur l’annonce seule, à consigner.** Le serveur supprime l’identifiant 11 et rend `204`. Une autre personne recoche l’entreprise avant le GET final, qui renvoie l’identifiant 21 et son auteur. L’écran est coché, tandis que la région `status` garde « Convention de Acme Fictive décochée ». Avec un `404` sur l’identifiant 11, le même scénario annonce correctement « recochée par Direction Fictive ». Une seule suppression est envoyée et elle vise toujours l’identifiant 11.

**Correction minimale.** Réconcilier aussi l’annonce d’une suppression réussie avec la lecture de fin de file. Si la liste reste inconnue, confirmer la suppression de la convention désignée sans annoncer l’état final de la case. Tester `204` suivi d’une convention d’identifiant différent. `frontend/src/agreements/useTicks.ts:74–94,102–123,144–149` · `frontend/src/agreements/AgreementList.tsx:30–32`

### 4. Mineure — Une ancienne confirmation revient quand l’événement redevient modifiable

**Confirmé dans Chromium avec horloge simulée. Rare, effet d’interface, à consigner.** Retenir une lecture automatique, ouvrir une confirmation de suppression, puis rendre l’événement en lecture seule. La confirmation disparaît. La lecture automatique suivante rend le même événement à nouveau modifiable. L’ancien dialogue revient sans nouveau clic. Après une minute supplémentaire, le compteur du banc reste à trois GET. Aucune suppression n’est envoyée.

**Correction minimale.** Abandonner la confirmation dès que son événement ou sa convention change, ou dès que l’événement devient non modifiable. Tester le retour en mode modifiable et vérifier que l’actualisation continue. `frontend/src/agreements/AgreementList.tsx:13–18,61–72` · `frontend/src/agreements/AgreementRow.tsx:73–77`

### 5. Mineure — « Fermer » peut perdre le focus ou l’envoyer à une case d’un autre événement

**Confirmé au clavier dans Chromium. Rare, effet d’interface, à consigner.** Après un refus, afficher le même événement en lecture seule et fermer le message. La case trouvée est désactivée et le focus retombe sur `body`. Si le refus concerne l’événement précédent et que la même entreprise participe au nouveau, le focus se place sur la case du nouvel événement. Le scénario témoin rend correctement le focus au titre lorsqu’aucun événement n’est affiché. Le rapprochement actuel utilise seulement l’identifiant de l’entreprise.

**Correction minimale.** Rendre le focus à la case seulement si elle appartient à l’événement du message et peut recevoir le focus. Utiliser le titre dans les autres cas. `frontend/src/agreements/FailureMessage.tsx:14–20` · `frontend/src/agreements/focus.ts:1–6`

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. `npx vitest run --maxWorkers=2` donne **770 tests réussis dans 36 fichiers, en 123,66 s**. Vite signale un fichier JavaScript minifié de 1 079,32 kB.
- **Laravel.** `docker compose run --rm -T php php artisan test tests/Feature/Agreements` sur une copie isolée et MySQL 8.0 `jobdating_test`. **20 tests réussis, 140 assertions, 155,02 s**. Pint `--test` conforme sur les **6 fichiers PHP** modifiés. PHPStan sur `app/` avec la configuration du dépôt, **zéro erreur**.
- **Sensibilité.** Dix variantes frontend temporaires déclenchent chacune l’échec attendu. Elles rétablissent la file par page, suppriment la relecture hors page ou l’isolation de session, retirent les contrôles sur les résultats incertains, le cache manuel ou l’événement, masquent le refus sans événement, conservent la confirmation pendant la recherche ou en lecture seule, ou recalculent le total sur le seul état enregistré. Côté Laravel, retirer la transaction fait échouer le test de lecture cohérente sur l’entreprise manquante, **1 échec, 2 assertions, 41,96 s**. Ces variantes ont tourné dans des copies temporaires.
- **Chromium.** Build courant et API fictive interceptés. Aller-retour et expiration du cache à 305 secondes, déconnexion et changement de compte, coupure réseau, réponses retardées et événements successifs, à 375 et 1 280 px. Le clavier a été vérifié à 375 px et les annonces ont été contrôlées dans le DOM. L’usage d’un lecteur d’écran reste à vérifier.
- **Diff.** `git diff develop --check` réussi avec avertissements de conversion de fins de ligne. Suite Laravel complète, E2E et charge hors périmètre.

## Verdict

**À reprendre.** Une lecture trop ancienne ou mise en pause peut encore présenter une convention enregistrée comme absente. La vérification d’une écriture incertaine doit s’appuyer sur une lecture réellement exécutée après celle-ci.
