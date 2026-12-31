# Revue du code T-70 — conventions, filtre Signées / Non signées

**Date** 31 décembre 2026 · **Branche** `feature/T-70-filtre-conventions` · **Base `develop` et HEAD** `d76498f`

**Tâche** JD-57 · **Événement** janvier 2027. Revue du diff de travail. [Fiche de tâche](../tasks/CURRENT_TASK.md) · [Décision du 31 décembre](../DECISIONS.md) · [CDC, UX-09](../reference/CAHIER_DES_CHARGES_V2.md#63-exigences-dergonomie)

## Constats

### 1. Majeure — Après un refus local, une coche faite ailleurs ne retire pas la ligne de « Non signées »

**Confirmé dans deux sessions Chromium avec une API fictive. Touche la fiabilité de la liste de travail, à corriger.** Dans « Non signées », cocher Acme. Le POST reçoit `409` et la relecture trouve la case vide. Le message de refus apparaît sur la ligne. Dans la deuxième session, signer Acme. À l’actualisation automatique de la première session, Acme se coche et le message disparaît. Le bouton indique « Non signées 1 », mais la liste contient encore Acme et Nova. Un nouveau clic sur le filtre retire Acme. Même résultat après une première coche réussie si une autre session décoche, puis recoche Acme, avec une relecture après chaque opération.

**Correction minimale.** Conserver la ligne pendant l'envoi et pour le résultat de l'action locale. Lever cette exception quand une relecture révèle une modification indépendante sur la même entreprise. Tester en particulier le refus local suivi d’une signature par un autre compte. Les cases, les nombres et la progression reflètent déjà l’état relu. [Mise en mémoire et filtre](../../frontend/src/agreements/AgreementList.tsx#L35) · [Test actuel sur deux entreprises distinctes](../../frontend/src/agreements/agreements.test.tsx#L930)

### 2. Mineure — Le compteur du filtre actif manque de contraste

**Confirmé dans Chromium aux quatre largeurs testées. Présent à chaque ouverture de la page, à corriger.** Le chiffre blanc de 12 px s’affiche sur un fond blanc à 20 % au-dessus de l’indigo. Le rapport mesuré est de **4,39:1** pour le chiffre et de **6,46:1** pour le libellé. Le chiffre est sous les **4,5:1** attendus pour du petit texte au niveau AA visé par le CDC.

**Correction minimale.** Assombrir le fond du compteur actif, par exemple en diminuant l’opacité du blanc, puis vérifier le contraste dans le navigateur. [Style du compteur actif](../../frontend/src/agreements/AgreementList.tsx#L90)

### 3. Mineure — Une ligne gardée réapparaît au retour de l’événement précédent

**Confirmé dans Chromium avec une API fictive. Rare, sans impact sur les conventions ni les droits, à consigner.** Dans « Non signées » sur l’événement A, cocher Acme. La ligne reste comme prévu. Basculer sur un événement B où Acme est déjà signée. À la relecture, Acme est bien masquée. Réactiver A et attendre une nouvelle relecture. Acme réapparaît cochée dans « Non signées », car l’exception de A est toujours en mémoire. La bascule de l’événement courant est une action de l’administrateur.

**Correction minimale.** Vider les lignes gardées à chaque changement d’identifiant d’événement. Un test A → B → A complète le test actuel, qui s’arrête à B. [État des lignes gardées](../../frontend/src/agreements/AgreementList.tsx#L22) · [Montage de la liste](../../frontend/src/pages/AgreementsPage.tsx#L79) · [Test de remplacement d’événement](../../frontend/src/agreements/agreements.test.tsx#L1026)

### 4. Mineure — Le refus d’un envoi peut faire perdre le focus après un changement de filtre

**Confirmé au clavier dans Chromium. Rare, effet sur la navigation, à consigner.** Cocher Acme dans « Non signées » et retenir le POST. Passer à « Signées », puis appuyer sur Tab pour atteindre la case Acme affichée pendant l’envoi. Rendre un `409`. La ligne disparaît et l’alerte « Acme Fictive : Non enregistré » reste visible une fois, au-dessus de la liste. Le focus tombe sur `body`. Ce scénario suit un refus de l’envoi local. E-45 concerne une modification faite par quelqu’un d’autre.

**Correction minimale.** Si la ligne retirée contient le focus, le rendre au filtre actif ou à l’alerte correspondante. Laisser l’utilisateur à l’endroit qu’il a choisi s’il a déjà déplacé le focus. [Calcul des lignes et des alertes](../../frontend/src/agreements/AgreementList.tsx#L45) · [Test de refus pendant un changement de filtre](../../frontend/src/agreements/agreements.test.tsx#L961)

## Critères d’acceptation et couverture

- **Nombres et liste.** Les trois nombres et la progression suivent le même état pendant l’envoi, après un résultat et après une relecture. La recherche filtre les lignes et garde les totaux globaux. Les tests couvrent plusieurs coches locales, la confirmation d’une décoche, le retrait d’une entreprise après suppression de sa convention et le retour à « Toutes » à la réouverture. Chromium confirme le comportement des trois filtres lors de coches et décoches distantes sur des lignes sans exception locale. Les constats 1 et 3 décrivent les écarts pour les lignes gardées.
- **Erreurs et confirmation.** Dans Chromium, les trois filtres ont été exercés avec un succès, un `409`, un `404` de POST, un `403`, une réponse perdue, une coupure réseau et un `504` suivi d’un `503` de relecture. Selon le cas, la convention est confirmée, l’alerte d’envoi apparaît une seule fois sur ou au-dessus de la ligne, ou le `403` redirige vers `/pilotage`. « Réessayer » récupère une lecture exploitable. Le `404` d’une suppression déjà faite a été vérifié dans « Toutes » et « Signées ». Un clic sur le filtre courant, une recherche et une relecture déjà partie qui rend l’événement non modifiable ferment la confirmation. La minuterie reprend après la fin de l’interaction.
- **Lecture seule et liste vide.** Chromium affiche le message adapté au filtre et à la recherche, ainsi que l’état « Aucune entreprise participante ». En lecture seule, les cases sont désactivées et le filtre reste utilisable.
- **Clavier et téléphone.** Tab, Espace et Entrée activent les filtres, dont le nom inclut le nombre et dont l’état est exposé via `aria-pressed`. Les boutons mesurent au moins 44 × 44 px et la page ne déborde pas avec 50 entreprises fictives à 320, 375, 820 et 1 280 px. Le contraste du compteur actif et le focus du parcours de refus restent à corriger ou consigner selon les constats 2 et 4. La lecture effective des noms, des états et des annonces avec un lecteur d’écran reste à vérifier. Les annonces ont été contrôlées dans le DOM.
- **T-69.** Après deux envois en file, le premier réussi et le second retenu, le compte suivant ouvre « Toutes » avec les compteurs de ses propres données. Le `403` tardif de l’ancien compte ne produit ni message, ni redirection, ni nouvelle lecture pour le compte suivant. `useTicks.ts`, le serveur et les règles d’accès sont hors du diff. E-42 à E-45 restent les cas acceptés du protocole.

## Contrôles lancés

| Contrôle | Résultat |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx --no-install tsc -b` | Réussi, code 0. |
| `npx --no-install vitest run --maxWorkers=2` | **794 tests réussis dans 36 fichiers**, en 187,31 s. |
| `npm run build` | Réussi. Vite signale un fichier JavaScript minifié de 1 081,24 kB. |
| `git diff develop --check` | Réussi avec des avertissements de conversion LF/CRLF. |
| Chromium | Build courant, API et comptes fictifs, requêtes interceptées localement. |

**Sensibilité des 12 nouveaux tests.** Six variantes sur huit déclenchent au moins un échec dans une copie temporaire. Elles suppriment la garde des lignes, gardent seulement la dernière, conservent la garde au clic sur le filtre actif, ignorent les envois dans les compteurs et le filtre, masquent les alertes hors de la liste ou perdent la distinction entre événements. Les 12 tests passent si la confirmation est conservée au clic sur le filtre déjà sélectionné ou si « parmi les non signées » est retiré du message de recherche. Les deux comportements d’origine ont été vérifiés dans Chromium. Les tests livrés laissent aussi ouverts les scénarios des constats 1, 3 et 4.

Suite backend, E2E et charge hors périmètre. Aucun essai sur un serveur ou sur des données réelles.

## Verdict

**À reprendre.** Après un refus local, une entreprise signée par une autre session peut rester dans « Non signées » alors que la relecture a actualisé sa case et son compteur. Le compteur du filtre actif doit aussi atteindre le contraste prévu par le CDC.
