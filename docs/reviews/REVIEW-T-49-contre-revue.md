# Contre-revue 1 du code T-49 — erreurs connues

**Date** 29 décembre 2026 · **Branche** `fix/T-49-erreurs-connues` · **Base `develop` et HEAD** `4295ea8`

**Tâche** JD-51 · **Événement** janvier 2027. Revue du diff de travail et des nouveaux fichiers T-49. [Revue initiale](REVIEW-T-49-erreurs-connues.md) · [Corrections annoncées](../PROGRESS.md) · [Plan T-49](../tasks/PLAN-T-49.md)

## Vérification des six constats

| Constat de la première revue | Statut | Preuve |
| --- | --- | --- |
| 1. Ancien recruteur enregistré après une relecture | **Corrigé en partie** | Après un `503`, « Recharger les choix » rapporte C et le prochain envoi affecte bien C. Avec des options déjà en cache, une lecture lancée avant la confirmation de B est remplacée par une lecture qui renvoie B. En revanche, lorsque le cache est vide, la première lecture peut finir après la confirmation de B et faire enregistrer C, dont la préférence était antérieure. Voir le constat 1 ci-dessous. Le test du choix refusé vérifie le retour au recruteur valable après actualisation. |
| 2. Succès de l’ancien lien qui ferme le nouveau formulaire | **Corrigé** | Sur les deux écrans, le nouveau formulaire et la saisie restent en place après le succès de l’ancien lien. Après activation, le bandeau affiche l’identité de la session ouverte par A. Lorsque la vérification de B est encore en vol au succès de A, le banc compte une vérification de A et deux de B, puis le formulaire s’affiche. Les deux URL, les entrées d’historique accessibles à la page et les stockages inspectés sont nettoyés du fragment. Le jeton reste dans l’état React et ne passe pas par le cache TanStack. |
| 3. Erreur réseau tardive de `/me` | **Corrigé** | Chromium garde l’accès à `/pilotage` malgré la coupure de l’ancien `/me`. Deux sondes Vitest confirment qu’une panne de la requête courante donne `network_error` et qu’une annulation propage toujours l’exception d’origine, y compris après un changement de session. |
| 4. Décalage de la grille et barre d’actions en fenêtre basse | **Corrigé pour le scénario retenu** | À 1 180 × 820 px, la barre reste collante dans les grilles entreprise et administrateur. En réduisant à 490 px pendant la saisie, le décalage de colonne disparaît, la barre reprend sa place dans le flux et le commentaire reste dégagé. La barre redevient collante en quittant le champ. Pointeur tactile simulé dans Chromium. |
| 5. Focus des confirmations et des formulaires | **Corrigé en partie** | À 375 et 1 280 px, le focus va à « Annuler » à l’ouverture, revient au déclencheur à l’annulation et atteint le message après un retrait ou une désactivation réussie. Un premier refus est focalisé sur les deux onglets. Un refus identique répété perd le focus dans le catalogue. La réinitialisation depuis les participantes transmet le bon événement et affiche la fiche. Voir les constats 2 et 3 ci-dessous. |
| 6. Retour pendant une relance lente de l’historique | **Corrigé** | Dans les deux historiques, les tests gardent « Précédent » disponible sur une page suivante qui échoue puis pendant un nouvel essai lent. Deux sondes supplémentaires vérifient que la pagination et « Réessayer » restent disponibles après une relecture en échec d’une page en cache. Le premier chargement reste muet. Voir le constat 4 ci-dessous. |

## Constats encore ouverts ou nouveaux

### 1. Majeure — Une lecture des options lancée avant l’enregistrement peut encore imposer un ancien recruteur

**Confirmé dans Chromium avec une API fictive. Rare, touche aux données, à corriger.** Ouvrir un passage avec le recruteur B déjà enregistré et retenir la toute première lecture des options. Elle a lu l’ancienne préférence C. Choisir « Recruteur non précisé », attendre l’enregistrement, puis rechoisir B, qui reste disponible dans les choix connus de la grille. Au succès de B, le banc compte toujours une seule lecture des options. Rendre la réponse C, couper puis rallumer « Je souhaite revoir cet apprenant ». Le dernier `PATCH` enregistre C alors que B venait d’être confirmé. Avec un cache déjà rempli, la même inversion est neutralisée par une nouvelle lecture.

**Correction minimale.** Après confirmation du choix, annuler explicitement toute lecture des options déjà en cours avant d’en lancer une nouvelle, y compris lorsque le cache est vide. Le compteur actuel indique quand une réponse a été enregistrée dans le cache. Il ne donne pas l’ordre de départ des lectures. Ajouter un test qui retient la première lecture, enregistre B puis rend l’ancienne réponse. Vérifier le recruteur envoyé après réactivation. `frontend/src/pages/CompanyInterviewPage.tsx:375–411` · `frontend/src/companies/evaluationApi.ts:144–152` · `frontend/src/companies/EvaluationGrid.tsx:545–555,578–584`

### 2. Majeure — Une réinitialisation tardive ferme un autre formulaire en cours de saisie

**Confirmé dans Chromium à 375 px avec une API fictive. Rare, fait perdre la saisie, à corriger.** Depuis « Participantes à l’événement », confirmer la réinitialisation du mot de passe de l’entreprise A et retenir le succès. Passer dans « Toutes les entreprises », ouvrir la modification de B et saisir un autre nom. Rendre le succès de A. Sa fiche de connexion apparaît et prend le focus. Le formulaire de B et le nom saisi disparaissent. Le POST de réinitialisation portait bien l’identifiant de l’événement. La fermeture inconditionnelle du panneau au succès existait déjà sur `develop`.

**Correction minimale.** Afficher la fiche de A sans fermer ni remonter un formulaire de B ouvert depuis l’envoi. Donner à la fiche et au formulaire des clés indépendantes et conserver le focus quand il est dans un champ de saisie. Tester la réponse tardive pendant l’édition d’une autre entreprise. `frontend/src/pages/CompaniesPage.tsx:63–72,85–86,155,291–327` · `frontend/src/lib/reveal.ts:17–20`

### 3. Mineure — Le focus se perd au deuxième refus identique et après la réinitialisation sur ordinateur

**Confirmé dans Chromium, systématique dans les parcours reproduits, à corriger.** À 375 et 1 280 px, confirmer deux fois la désactivation de la même entreprise en renvoyant le même `409`. Le premier message reçoit le focus. Au deuxième refus, l’ancien message est toujours monté et son traitement de focus ne repart pas. Le focus reste sur le document après fermeture de la confirmation. Pour le retrait d’une participante, les deux refus successifs reçoivent le focus. Autre cas à 1 280 px, une réinitialisation réussie depuis les participantes ouvre la fiche, mais le focus reste sur le document. À 375 px, la fiche reçoit le focus.

**Correction minimale.** Effacer le résultat précédent au lancement d’une confirmation dans le catalogue pour que chaque réponse puisse être annoncée et focalisée. Après une réinitialisation réussie, transférer le focus à la fiche si le déclencheur a disparu et si aucun autre champ n’est actif, à toutes les largeurs. `frontend/src/pages/CompaniesPage.tsx:53–78,114–131,291–301` · `frontend/src/events/ParticipantsPanel.tsx:64–82` · `frontend/src/lib/reveal.ts:10–20`

### 4. Mineure — Le premier chargement de l’historique ne s’affiche pas

**Confirmé par deux sondes Vitest. Visible si la première lecture tarde, sans impact sur les imports, à consigner.** Retenir la réponse de la page 1 dans chacun des deux imports. La section affiche seulement le titre « Historique des imports » jusqu’à la réponse. Le composant affiche déjà « Chargement de l’historique… » pour une page suivante jamais lue. Le premier chargement était déjà muet avant la correction.

**Correction minimale.** Afficher le statut de chargement lors d’un premier chargement sans données. Réserver « Précédent » aux pages au-delà de la première. `frontend/src/lib/HistoryStatus.tsx:12–24` · `frontend/src/pages/CompanyImportPage.tsx:455–470` · `frontend/src/pages/LearnerImportPage.tsx:393–419`

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. Vitest `run --maxWorkers=2` donne **759 tests réussis dans 36 fichiers, en 173,55 s**. Vite signale un fichier JavaScript minifié de 1 089,08 kB.
- **Chromium.** Application compilée et API fictive interceptées. Relecture des recruteurs avec et sans options en cache, succès et vérifications tardifs des liens, coupure réseau de l’ancien `/me`, focus sur les deux onglets et fiche de réinitialisation à 375 et 1 280 px, barres des deux grilles à 820 puis 490 px de haut. Aucun essai sur tablette physique.
- **Sondes Vitest.** **4 réussies** pour la panne de la session courante, l’annulation et la relecture en échec dans les deux historiques. **2 échecs sur le code actuel** reproduisent le premier chargement muet.
- **Sensibilité des tests.** Dans une copie temporaire, le retrait des protections concernant la préférence relue, la garde des succès tardifs, la panne réseau tardive, le focus et le retour pendant une relance déclenche **9 échecs attendus**. Désactiver séparément la reprise de la vérification déclenche **2 échecs supplémentaires** sur les liens. Ces tests ne couvrent pas la lecture des options lancée avant confirmation quand le cache est vide, le deuxième refus identique ou la réponse tardive pendant l’édition d’une autre entreprise.
- **Diff.** `git diff develop --check` réussi avec avertissements de conversion de fins de ligne. Vérifications sur données fictives. Suites Laravel, E2E et charge hors de cette contre-revue.

## Verdict

**À reprendre.** La grille peut encore attribuer automatiquement l’entretien au mauvais recruteur. La réinitialisation d’un mot de passe peut aussi effacer la saisie d’un autre formulaire. Les deux scénarios sont reproductibles et doivent être couverts avant fusion.
