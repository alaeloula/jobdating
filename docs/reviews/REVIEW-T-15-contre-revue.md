# Contre-revue du code T-15 — Programme de l'événement

Date : **01/12/2026**. Branche : `feature/T-15-programme`. Base : `develop`, **c179972**, également HEAD. Changements non commités.

## Périmètre

Contre-revue limitée des deux constats de `REVIEW-T-15-programme.md`, selon le prompt, AGENTS.md, CLAUDE.md et le paragraphe de correction dans PROGRESS. Fichiers examinés : ProgramPanel.tsx, program.ts, program.test.tsx et leurs intégrations EventsPage/ProgramPage. Les décisions du plan v1.1 restent acquises.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Autres exclusions respectées. Reproductions frontend avec composants et hooks réels, réponses HTTP fictives et fichiers temporaires extérieurs au dépôt.

## Constats rejoués

| Constat initial | État | Preuve |
|---|---|---|
| **1 — Écran encore modifiable après archivage concurrent** | **Corrigé** | `ProgramPanel.tsx:346` lit l'archivage renvoyé avec le programme ; ligne 374, cet état interdit l'édition même si la liste Events reste ancienne. La mention de lecture seule apparaît et le refus est conservé hors du formulaire masqué, ligne 282. `program.ts:59` invalide aussi `['events']`. Le test « constat 1 » passe avec liste toujours non archivée, programme relu archivé, formulaire/boutons retirés, message conservé et au moins deux lectures de la liste. |
| **2 — Blocs hors vue et focus non déplacé** | **Partiellement corrigé** | `ProgramList` rend le bloc dans la ligne concernée (`ProgramPanel.tsx:43`, `:310`). À l'ouverture, le focus rejoint l'heure de début ou la confirmation ; l'annulation le restitue au déclencheur. Le test « constat 2 » passe. Les reproductions avec huit créneaux et les mesures Edge confirment le placement et la visibilité. **Le retour du focus après une écriture reste défaillant lorsque la relecture est retardée**, voir ci-dessous. |

## Constat résiduel

### 1. Mineur — Le retour du focus est consommé pendant que le bouton cible est encore désactivé

**Fichier :** `frontend/src/events/ProgramPanel.tsx:95` ; séquence de réussite lignes **151–155**.

**Bug confirmé.** Après une modification ou une suppression réussie, `closeAll(focusAfter)` ferme le bloc et programme le retour du focus. Mais `pending` reste vrai jusqu'à la fin de `await refresh()` ; Modifier et Ajouter sont donc encore désactivés. L'effet de layout trouve ce bouton, efface immédiatement `focusNext.current`, puis appelle `focus()` sur une cible désactivée. La tentative échoue. Le rendu suivant réactive le bouton sans nouvelle tentative de focus.

**Scénario reproductible :** sur la page Programme de la CME, modifier Accueil, puis Enregistrer ; répondre immédiatement au PATCH avec succès, mais retenir la réponse GET de relecture du courant. Le formulaire disparaît, le bouton Modifier est désactivé et le focus retombe sur le document. Libérer ensuite le GET : le bouton redevient actif, mais le focus ne revient pas. Même résultat après DELETE réussi pour le retour attendu à Ajouter.

**Preuve locale :** deux reproductions dynamiques jsdom avec ProgramPage, son hook et QueryClient réels, réponses fictives et promesse GET libérée manuellement. Pour **modification et suppression**, ouverture correctement focalisée ; pendant la relecture, cible désactivée et focus sur `body` ; après relecture, cible active mais focus toujours sur `body`. Les tests ajoutés renvoient immédiatement les lectures : ils passent et ne verrouillent pas cet entrelacement.

**Correctif minimal :** différer la restitution jusqu'à ce que la cible soit active, ou conserver la demande dans `focusNext` tant que le focus n'a pas pu être appliqué. Ne pas effacer cette demande avant une tentative effectivement possible. Ajouter un GET de relecture retardé aux scénarios d'enregistrement et de suppression et vérifier le focus après sa libération.

**Impact et fréquence :** perte de position au clavier après une action pourtant réussie ; aucun effet sur les droits ni les données. Le cas ne nécessite qu'un délai réseau normal, donc pas rare. Sans incidence sur les contrats des tâches suivantes ; correction locale conseillée avant fusion plutôt qu'un report automatique. Aucun report inscrit dans ERREURS_A_CORRIGER par le relecteur.

## Effets de bord vérifiés

- Les **56 tests ciblés** passent : changement d'événement et effacement du brouillon, ancienne lecture ignorée, double clic, refus de chevauchement avec saisie conservée, 409, écriture réussie suivie d'une erreur de relecture, branches d'erreur exclusives après `null`, lecture seule Direction, menus, affichage participant et coordonnées non envoyées.
- Suppression refusée : reproduction supplémentaire sur ProgramEditor réel, réponse fictive 503 ; la confirmation reste ouverte, son erreur est affichée **dans la confirmation**, avec **une seule alerte** dans le document.
- Ouverture de Modifier/Supprimer : quatre reproductions avec huit créneaux, textes ordinaires puis salle/intervenants/description aux bornes et sans espace. Le bloc appartient à la **première ligne** et contient le focus. L'annulation et les restitutions avec relecture immédiate sont couvertes par le test ajouté.
- Mesures Edge à 375 px sur le HTML issu de ces états et le CSS du build local, en réappliquant les mêmes opérations `focus()` et `scrollIntoView({block: 'nearest'})` : largeur **375/375 px** dans les quatre cas. Premier champ visible à **265–307 px** en cas ordinaire, **382–424 px** avec textes longs ; confirmation visible à **188–318 px**, puis **338–468 px** avec textes longs, pour une zone visible de **807 px**. Le défilement rejoint bien la cible longue, contrairement à la première revue. Ce contrôle porte sur le contenu isolé, pas sur une session authentifiée complète.

## Tests et limites

**Exécutés pendant cette contre-revue :**

- `npm run lint` : réussi, code de sortie **0**.
- `npx vitest run src/events src/layout` : **4 fichiers, 56 tests réussis**, code de sortie **0**.
- `npm run build` : TypeScript et Vite réussis, code de sortie **0** ; avertissement de taille de certains bundles, sans échec du build.
- Reproductions jsdom de relecture retardée après PATCH/DELETE, suppression refusée et ouvertures dans une liste de huit créneaux ; mesures Edge isolées décrites ci-dessus. Aucun test ajouté au dépôt.

**Backend non relancé**, conformément au périmètre : aucune correction backend annoncée. Résultat exécuté par le relecteur lors de la revue initiale, **non rejoué ici** : suite Events **133 tests réussis, 665 assertions**, dont les quatre tests de concurrence programme. Cela ne remplace pas la suite backend complète prévue avant la PR.

**Communiqués dans PROGRESS, non rejoués intégralement :** frontend **209 tests**, lint et build réussis ; tests de correction vérifiés rouges sans leur protection ; recette CME à 375 px avec focus et retour à l'annulation. La suite complète frontend et la recette sur compte de démonstration n'ont pas été répétées ici. Les résultats backend rapides et l'obligation de suite complète avant PR restent ceux de PROGRESS.

## Verdict

**À fusionner après corrections mineures.** Le constat 1 est corrigé ; le placement des blocs et leur focus à l'ouverture le sont aussi. Corriger le retour du focus après une écriture dont la relecture prend du temps. Aucun autre défaut établi dans le périmètre limité de cette contre-revue.
