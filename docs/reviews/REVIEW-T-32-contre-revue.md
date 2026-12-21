# Contre-revue du code T-32 — Compléter, modifier, annuler un passage

Date : **05/12/2026**. Branche : `feature/T-32-modifier`. Base `develop` : `31c7a5c5669cd39caef018d4c3fed9456b83db08`. Modifications non commitées.

Contre-revue selon le prompt, AGENTS.md, CLAUDE.md, la première revue, le plan v1.2 et les corrections de PROGRESS. Décisions 1 à 8 conservées. Périmètre : corrections de réconciliation, cache, première lecture à la réouverture et tests associés ; contrôle des régressions T-31. Aucun fichier source ou test du dépôt modifié.

## Suivi des deux constats

| Constat précédent | État | Vérification |
| --- | --- | --- |
| Majeur : relectures réussies ignorées par la grille, après récupération Terminer/Annuler ou réouverture depuis un cache ancien | **Corrigé sur les scénarios reproduits** | Les **quatre sondes originales passent** : récupération après Terminer, récupération après Annuler, retrait conservant l'étiquette ajoutée ailleurs, réouverture après invalidation 503 puis GET réussi. `CompanyInterviewPage.tsx:96` prépare la réconciliation au lancement du GET de récupération ; `:103` applique son résultat. `onSaved`, `:320`, conserve désormais l'évaluation confirmée dans le cache. La reprise unique de lecture à l'ouverture, `:338`, complète le traitement du cache ancien. |
| Mineur : test de changement de mode insensible à une réinitialisation du hook | **Corrigé** | Le test `evaluation.test.tsx:1068` modifie et confirme niveau/commentaire pendant une relecture retardée, puis vérifie leur conservation et la reprise des rubriques libres. Avec `key={passage.data?.status}` ajouté à `Body` dans une copie temporaire de la page, il **échoue maintenant** sur la conservation du niveau local. Le test passe sur le code réel. |

## Nouveaux constats

Aucun nouveau défaut reproduit dans les scénarios exécutés.

## Points vérifiés sans remarque

- **Récupération après Terminer/Annuler :** `prepareReread`, ligne 412, capture `autosave.snapshot()` au lancement effectif de la relecture, après l'échec de l'action. La réponse utilise la réconciliation existante, sans réinitialiser le hook. Les deux actions transmettent ce rappel ; le contrôle de montage du parent précède son application. Le test livré d'annulation avec sauvegarde en vol passe.
- **Protection des saisies :** l'instantané exposé conserve les marqueurs des rubriques en attente, en vol et du commentaire différé ; les versions et la protection par couple restent appliquées dans `reconcile`. Les sondes complémentaires vérifient notamment une sauvegarde confirmée avant le retour de la première lecture et les deux couples parent/dépendance. Une ancienne suite Non retenu ou une ancienne demande désactivée ne supprime pas le choix enfant confirmé plus récemment.
- **Mise à jour du cache :** `onSaved` continue d'alimenter le carnet et remplace seulement `evaluation` dans le passage en cache ; les attributs du passage sont préservés. Le hook conserve séparément ses gardes locales lors du traitement de l'ACK. Le rejeu T-31 couvre les libellés, les contacts créés, les retours retardés et les relectures croisées : aucune régression reproduite.
- **Première lecture depuis le cache :** l'instantané est propre à l'ouverture ; la reprise est consommée une fois après la fin de la lecture. Les sondes vérifient une lecture réussie et une lecture 503 après un ACK, puis une invalidation passive ultérieure : le choix confirmé reste et cette lecture passive ne touche pas la grille. Dans le cas réussi, le commentaire libre est repris depuis la première lecture. L'échec ne doit pas être confondu avec une vérification fraîche des données ; aucune fraîcheur serveur n'est alléguée lorsque le GET échoue.
- **Démontage :** une réponse retardée de la première lecture du passage 7 ne modifie pas la grille du passage 8 ouvert entre-temps. L'initialisation par passage, les références de composant et les gardes de montage restent conservées.
- **Chemins passifs :** aucune synchronisation générale de la grille sur chaque changement de `p.evaluation` n'a été introduite. Après la première lecture d'ouverture, les projections du CV restent distinctes des relectures explicitement demandées. Les anciennes sondes CV retardées passent.
- **Finalisation et modes :** barrière stricte de Modifier, barrière non stricte de Terminer, motifs de fermeture distincts des avertissements, absence de `finish` en mode Modifier et quatre liens de fiche restent couverts par les tests du dépôt. Le changement de statut ne démonte pas `Body` dans le code réel.
- **Sensibilité des tests :** l'essai de clé confirme la correction du test signalé. Les scénarios livrés de récupération et de réouverture sont complétés par les sondes indépendantes ; les seuls essais sur copies modifiées concernent des fichiers temporaires hors dépôt.

Ces contrôles ne constituent pas une preuve de tous les ordonnancements réseau possibles. Aucun risque hypothétique supplémentaire n'est présenté comme défaut confirmé.

## Tests locaux exécutés

Commandes dans `frontend` :

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies` | **130 tests réussis, 6 fichiers, 31,45 s**, code 0. Aucun dépassement de délai ; pas de relance avec un seul worker nécessaire. |
| `npm run build` | Réussi, code 0 ; TypeScript/Vite, 244 modules, avertissement de taille des paquets sans échec. |
| `git diff --check` depuis la racine | Réussi, code 0 ; avertissements LF/CRLF sur les fichiers déjà modifiés. |

**Sondes indépendantes sur les sources réelles**, React/JSDOM, données et transport fictifs, hors dépôt :

```powershell
$oldDir = Join-Path $env:TEMP 'jd32-review-probes'
npx vitest run --config "$oldDir\vite.config.mts" --reporter=json --outputFile="$oldDir\counter-results.json"

$probeDir = Join-Path $env:TEMP 'jd32-counter-probes'
npx vitest run --config "$probeDir\vite.config.mts" --reporter=json --outputFile="$probeDir\settled-results.json"

$t31Dir = Join-Path $env:TEMP 'jd31-verif6-probes'
npx vitest run --config "$t31Dir\vite.config.mts" -t 'verif' --reporter=json --outputFile="$t31Dir\t32-counter-results.json"
```

- Quatre anciennes sondes T-32 : **4 réussies, 0 échec**, code 0.
- Compléments cache/lecture/ACK/démontage/couples : **5 réussis, 0 échec**, code 0. Une première version des sondes donnait 3 réussis et 2 échecs en vérifiant avant la fin de la lecture et de son rendu ; l'attente de fin de requête et de traitement React a corrigé ces deux sondes. Les conclusions ci-dessus portent sur les états stabilisés.
- Régression T-31 : **25 réussis, 0 échec, 23 ignorés**, code 0. Les tests ignorés sont exclus par le filtre de ce fichier temporaire ; le périmètre du dépôt a été exécuté séparément sans ce filtre.

**Essai de sensibilité**, avec le test actuel et une copie de la page dont `Body` est identifié par statut :

```powershell
npx vitest run --config "$probeDir\sensitivity.config.mts" -t 'saisie faite pendant la relecture' --reporter=json --outputFile="$probeDir\sensitivity-results.json"
```

Résultat : **1 échec attendu, 0 réussi, 56 ignorés**, code 1. Le niveau local disparaît après le changement de mode sur cette copie volontairement incorrecte. Cette exécution vérifie le test ; elle ne signale pas un échec du code réel.

**Backend : aucun test ni PHPStan relancé**, facultatifs pour cette contre-revue et backend inchangé. La première revue avait exécuté les 95 tests ciblés Évaluations/Passages (548 assertions) et PHPStan avec succès ; PROGRESS communique également la suite complète à 837 tests. Ces résultats antérieurs sont distincts des contrôles frontend exécutés le 05/12.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune requête ni migration sur `jobdating`. Pas de nouvelle recette visuelle ni de lecteur d'écran. Aucun commit ni push. Seul livrable du dépôt : ce rapport.

## Verdict

**À fusionner.** Les deux constats précédents sont corrigés sur leurs preuves et le test renforcé détecte désormais la réinitialisation interdite. Les 130 tests du périmètre, les 34 sondes indépendantes, lint et build réussissent ; aucun nouveau défaut reproduit.
