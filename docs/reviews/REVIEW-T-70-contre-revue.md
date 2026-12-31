# Contre-revue n° 1 de T-70 — conventions, filtre Signées / Non signées

**Date** 31 décembre 2026 · **Branche** `feature/T-70-filtre-conventions` · **Base `develop` et HEAD** `d76498f`

**Tâche** JD-57 · **Événement** janvier 2027. Revue du diff de travail et des corrections. [Première revue](REVIEW-T-70-filtre-conventions.md) · [Corrections annoncées](../PROGRESS.md) · [Fiche de tâche](../tasks/CURRENT_TASK.md)

## État des constats de la première revue

| Constat | État | Vérification |
| --- | --- | --- |
| 1. Une entreprise signée ailleurs reste dans « Non signées » | **Corrigé en partie** | Si la lecture qui suit un refus trouve encore la case vide, une signature distante ultérieure retire la ligne. Après une coche locale réussie, la ligne sort aussi lorsque le premier écran a relu la case décochée avant la recoche distante. Deux cas restent reproductibles sans cette lecture intermédiaire. Voir le constat ci-dessous. |
| 2. Contraste du compteur actif | **Corrigé** | Le rapport mesuré dans Chromium passe de 4,39:1 à **4,88:1**, au-dessus du seuil de 4,5:1, à 320, 375, 820 et 1 280 px. E-46 concerne les autres écrans. |
| 3. Une ligne gardée revient avec l’ancien événement | **Corrigé** | Dans Chromium, A → B → A garde le filtre actif et efface l’exception de la ligne. Acme, toujours signée sur A, reste hors de « Non signées » au retour. |
| 4. Perte de focus après un refus et un changement de filtre | **Consigné dans E-45** | Après une coche en attente, passer à « Signées », puis utiliser Tab pour atteindre la case de l’entreprise. Le `409` retire la ligne et laisse le focus sur `body`. L’alerte reste visible une fois au-dessus de la liste et les compteurs reviennent aux valeurs relues. La description d’E-45 correspond au scénario. |

## Constat restant

### 1. Majeure — Une signature distante peut encore conserver une ligne dans « Non signées »

**Confirmé dans deux sessions Chromium avec une API fictive. Rare, avec un impact sur la liste de travail, à corriger.** Deux scénarios reproduisent l’écart.

1. La CME signe Acme dans « Non signées ». Sa convention n° 91 est enregistrée et la ligne reste comme prévu. Avant la prochaine relecture de la CME, la Direction décoche Acme et la recoche. La CME voit la convention n° 92, attribuée à la Direction, mais la ligne reste dans « Non signées ». Le filtre annonce une entreprise non signée alors qu’il affiche deux lignes, dont Acme cochée. Un nouveau clic sur le filtre retire Acme.
2. La CME coche Acme et son POST reçoit `409`. La Direction a signé avant la lecture de vérification de la CME. Cette lecture voit directement la convention de la Direction. L’écran confirme que la case est enregistrée, comme prévu par la réconciliation de T-69, et garde Acme dans « Non signées » malgré le refus du POST local. Si la vérification relit d’abord une case vide, le filtre retire correctement la ligne à l’actualisation suivante.

**Correction minimale.** Pour une coche confirmée, associer la ligne gardée à l’identifiant de la convention et lever l’exception dès qu’une relecture montre un autre identifiant. Pour un refus explicite, transmettre l’issue au filtre même si la vérification trouve déjà l’état voulu. Garder la réconciliation de T-69 et la possibilité de confirmer une réponse de transport perdue. Couvrir le remplacement entre deux lectures et le `409` suivi d’une première lecture déjà signée. La case et les compteurs reflètent l’état du serveur dans les deux scénarios. [Garde de la ligne](../../frontend/src/agreements/AgreementList.tsx#L34) · [Réconciliation des refus](../../frontend/src/agreements/useTicks.ts#L134) · [Test actuel avec une lecture intermédiaire](../../frontend/src/agreements/agreements.test.tsx#L1065)

## Effets de bord et tests

- Dans « Signées », une décoche locale réussie laisse la ligne à sa place. Quand une autre session la recoche, puis la décoche, avec une lecture après chaque opération, elle sort au bon moment. En cas de refus du DELETE local, une décoche distante ultérieure retire aussi la ligne et efface le message.
- Pour un POST et un DELETE dont la réponse est perdue, l’alerte reste unique après deux relectures sans confirmation. Une confirmation tardive la retire et garde la ligne à sa place. Cliquer sur « Fermer » rend le focus à la case, efface l’alerte et lève l’exception. Si l’opération est appliquée après ce clic, la ligne suit le filtre à la prochaine lecture.
- Deux coches successives restent en place pendant les deux envois et après la relecture. Le second POST attend le premier. Les compteurs restent cohérents et le navigateur ne signale aucune erreur de rendu dans cette sonde. Une entreprise retirée figure dans « Signées » avant la décoche, reste visible pendant l’envoi et quitte la liste après un DELETE réussi. Recliquer sur le filtre actif ferme la confirmation et l’actualisation reprend.
- **Sensibilité.** Sur dix variantes dans une copie temporaire, sept font échouer au moins un des 16 tests T-70. Elles retirent le nettoyage des lignes gardées, la prise en compte de l’état coché ou de l’incertitude, la distinction entre refus et réponse perdue, le nettoyage au changement d’événement, la fermeture de la confirmation au clic sur le même filtre ou le libellé de recherche dans « Non signées ». Les 16 tests passent avec l’ancien contraste, avec une ligne gardée indéfiniment après une décoche ou avec l’exception conservée après fermeture manuelle d’une alerte incertaine. Les sondes Chromium couvrent ces trois comportements sur le code courant.

## Contrôles lancés

| Contrôle | Résultat |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx --no-install tsc -b` | Réussi, code 0. |
| `npx --no-install vitest run --maxWorkers=2` | **798 tests réussis dans 36 fichiers**, en 116,94 s. |
| `npm run build` | Réussi. Vite signale un fichier JavaScript minifié de 1 081,43 kB. |
| `git diff develop --check` | Réussi. |
| Chromium | Build courant, deux sessions et API fictive interceptée localement. Vérifications au clavier et dans le DOM. |

Suite backend, E2E et charge hors périmètre. Aucun essai avec un lecteur d’écran ni sur un serveur.

## Verdict

**À reprendre.** Une entreprise signée par une autre session peut rester dans « Non signées » lorsque la relecture voit directement la nouvelle convention. Le filtre reste alors en décalage avec son compteur, malgré l’actualisation de la case.
