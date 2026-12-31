# Contre-revue 2 du code T-69 — conventions, une case à cocher

**Date** 30 décembre 2026 · **Branche** `feature/T-69-conventions-case` · **Base `develop` et HEAD** `84fed9d`

**Tâche** JD-56 · **Événement** janvier 2027. Revue du diff de travail et des nouveaux fichiers T-69. [Contre-revue 1](REVIEW-T-69-contre-revue.md) · [Corrections annoncées](../PROGRESS.md) · [Fiche de tâche](../tasks/CURRENT_TASK.md)

## Vérification des cinq constats

| Constat de la contre-revue 1 | Statut | Preuve |
| --- | --- | --- |
| 1. Une réponse perdue est jugée sur une liste ancienne | **Corrigé en partie** | Au retour après 305 secondes, avec cache vide, une troisième lecture part après la perte du POST. La réponse ancienne ne remplace plus la nouvelle dans la liste. Un `503` de cette nouvelle lecture affiche une erreur et garde « Enregistrement non confirmé ». L’actualisation suivante retrouve la convention. Hors connexion, la lecture de vérification échoue et le message reste « Enregistrement non confirmé ». « Réessayer » retrouve la convention au retour du réseau. Si la première lecture neuve précède encore la validation de l’écriture côté serveur, le message devient trop tôt « Non enregistré ». Voir le constat 1. |
| 2. Un refus hors écran quitte une autre page autorisée | **Corrigé en partie** | Depuis « Entreprises », un `403` de l’écriture ou de la relecture laisse l’utilisateur sur cette page. Sur « Conventions », le refus courant redirige vers l’accueil et un `401` reçu hors écran ramène à la connexion. Un `403` tardif de la lecture abandonnée redirige encore si « Conventions » est ouverte. Voir le constat 2. |
| 3. Une suppression réussie est annoncée « décochée » après une nouvelle coche | **Corrigé en partie** | Pour une suppression seule suivie d’une lecture réussie, la case recochée est annoncée « recochée par Direction Fictive ». Avec une autre écriture en file ou une relecture finale en échec, l’annonce revient à être inexacte. Voir le constat 3. |
| 4. Une confirmation abandonnée revient quand l’événement redevient modifiable | **Corrigé** | Dans Chromium, une réponse qui rend l’événement non modifiable, remplace la convention ou change l’événement ferme le dialogue. Il ne se rouvre pas. La minuterie relit deux fois la liste ensuite dans chacun des trois cas. Le test livré couvre également le retour en mode modifiable. La fermeture automatique laisse le focus sur le document. Voir le constat 4. |
| 5. « Fermer » perd le focus ou le place sur une autre case | **Corrigé** | « Fermer » focalise la case active du même événement ou le titre si la case est désactivée ou si l’événement diffère. Au clavier, « Annuler » et « Décocher » rendent le focus à la case participante. « Décocher » focalise le titre lorsque l’entreprise retirée disparaît de la liste. |

Dans le scénario de changement de compte, une première écriture du compte A réussit et la seconde reste en vol. Après déconnexion et connexion du compte B, le refus tardif de A ne déclenche ni relecture supplémentaire, ni message, ni redirection pour B. La liste affichée garde les données de la lecture faite pour B. Le test de mutation détecte le retrait du garde-fou de session.

## Nouveaux constats

### 1. Majeure — Un POST toujours en cours peut être déclaré « Non enregistré »

**Confirmé dans Chromium avec une API fictive. Rare, fausse l’état affiché d’une écriture en cours, à corriger.** Faire partir un POST. Simuler une réponse perdue ou un `504` alors que le serveur traite encore l’écriture. La relecture part effectivement après l’échec vu par le navigateur, mais le serveur n’a pas encore validé la convention. Elle reçoit `200` avec la case vide. L’interface affiche « Non enregistré ». Faire ensuite valider le POST dans le banc. La case reste vide et le refus reste affiché jusqu’à la prochaine lecture réussie. À la reprise automatique, la case se coche et le message disparaît. Le scénario a été vérifié avec les deux types d’erreur.

**Correction minimale.** Pour une réponse de transport perdue ou un délai dépassé, conserver « Enregistrement non confirmé » lorsque la relecture trouve encore l’ancien état. Une lecture positive peut confirmer le résultat. Pour annoncer un refus définitif, attendre une réponse qui établit l’échec de l’opération. Ajouter un test où le POST se valide après le premier GET de vérification. `frontend/src/agreements/useTicks.ts:95–106,124–139`

### 2. Mineure — Une lecture abandonnée peut encore rediriger la page sur un `403`

**Confirmé dans Chromium avec une API fictive. Rare, interrompt un parcours autorisé, à corriger.** Au retour sur la page après expiration du cache, retenir le premier GET. Faire réussir le POST côté serveur et perdre sa réponse. La nouvelle lecture part et reçoit `200`. La case s’affiche cochée. Rendre le `403` de la lecture abandonnée. Chromium quitte « Conventions » pour `/pilotage`. L’annulation retire la requête de TanStack Query, mais le client HTTP en traite encore le refus alors que la page est active.

**Correction minimale.** Transmettre le signal d’annulation aux appels de lecture, y compris ceux de `fetchQuery`. Vérifier que le signal est encore actif avant de propager le refus d’une lecture. Conserver le traitement d’un `403` courant sur la page. Tester l’ordre `200` de la nouvelle lecture, puis `403` de l’ancienne. `frontend/src/agreements/useTicks.ts:69–76` · `frontend/src/agreements/api.ts:47–59` · `frontend/src/lib/api.ts:165–201`

### 3. Mineure — L’annonce d’une suppression reste inexacte si un autre envoi passe ensuite

**Confirmé dans Chromium avec une API fictive. Rare, touche à l’annonce seule, à consigner.** Décocher A et cocher B à la suite. Le DELETE de A réussit et une autre session recoche A. Le POST de B réussit ensuite. Le GET final affiche les deux cases cochées. Le banc relève « A décochée », puis « B enregistrée », sans correction pour A. La file garde seulement la dernière action à réconcilier avec le GET. Dans une autre sonde, la relecture finale reçoit `503` alors que la liste avait déjà vu le nouvel identifiant de A. La case reste cochée et l’annonce reste « décochée ». Dans les deux cas, le DELETE ne vise que l’ancien identifiant.

**Correction minimale.** Réconcilier chaque suppression de la file avec l’état disponible après la relecture. En l’absence d’une vérification exploitable, annoncer la suppression de la convention visée sans affirmer l’état de la case. Tester le lot DELETE puis POST et la relecture finale en échec. `frontend/src/agreements/useTicks.ts:81–92,111–122,156–165`

### 4. Mineure — La fermeture automatique d’une confirmation perd le focus

**Confirmé au clavier dans Chromium. Rare, effet d’interface, à consigner.** Ouvrir la confirmation pendant une relecture déjà en vol. Le focus va à « Annuler ». Rendre une liste en lecture seule, un nouvel identifiant de convention ou un autre événement. La confirmation disparaît et le focus tombe sur `body`. Dans chaque variante, la confirmation reste fermée et l’actualisation reprend.

**Correction minimale.** Si le focus se trouve dans la confirmation au moment où elle est abandonnée, le rendre à la case encore utilisable ou au titre. Garder le focus en place si l’utilisateur l’a déjà déplacé. `frontend/src/agreements/AgreementList.tsx:13–19,67–76` · `frontend/src/agreements/AgreementRow.tsx:75–80` · `frontend/src/agreements/focus.ts:1–6`

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. `npx vitest run --maxWorkers=2` donne **778 tests réussis dans 36 fichiers, en 133,70 s**. Vite signale un fichier JavaScript minifié de 1 079,74 kB.
- **Laravel.** `docker compose run --rm -T php php artisan test tests/Feature/Agreements`, sur une copie isolée et MySQL 8.0 `jobdating_test`. **20 tests réussis, 140 assertions, 133,70 s**.
- **Sensibilité.** **Neuf variantes frontend sur neuf** font échouer leur test dans une copie temporaire. Elles retirent l’annulation préalable, le départ de la relecture hors connexion, le traitement du `403` hors écran ou du `401`, la correction de l’annonce, l’abandon de la confirmation, les deux protections du focus ou la garde de session. Les huit nouveaux tests réagissent à ces variantes. Ils ne couvrent pas l’écriture qui reste en cours après la perte de réponse, le refus tardif d’une lecture annulée ni la correction de l’annonce pour plusieurs envois.
- **Chromium.** Build courant avec API fictive interceptée. Cache vide, réseau coupé, retour sur la page, relecture en échec puis reprise et changement de compte. Le focus a été vérifié au clavier et les annonces dans le DOM. Pas d’essai avec un lecteur d’écran.
- **Diff.** `git diff develop --check` réussi avec avertissements de conversion de fins de ligne. Suite Laravel complète, E2E et charge hors périmètre.

## Verdict

**À reprendre.** La relecture part après l’échec vu par le navigateur, mais elle peut encore précéder la validation de l’écriture et transformer une incertitude en refus définitif. Un refus tardif d’une lecture abandonnée peut également fermer la page malgré une lecture plus récente réussie.
