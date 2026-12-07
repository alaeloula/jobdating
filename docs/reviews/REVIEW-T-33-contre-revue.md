# Contre-revue du code T-33 — Tableau de bord entreprise et « Mes passages »

Date : **07/12/2026**. Branche : `feature/T-33-mes-passages`. Base `develop` : `8834ac5b02a1b4bfbf078258d0c72b411b6aa8ac`. Modifications non commitées.

Contre-revue selon le prompt, AGENTS.md et CLAUDE.md, par comparaison avec la première revue, le plan v1.2 et les corrections de PROGRESS. Décisions 1 à 12 conservées. Périmètre : chargement des filtres, indicateurs du résumé, notifications de retour et sensibilité des tests d'invalidation. Aucun fichier source ou test du dépôt modifié.

## Suivi des trois constats et de la suggestion

| Constat précédent | État | Preuve |
| --- | --- | --- |
| Mineur 1 : anciennes lignes et compteurs sous un nouveau filtre en attente | **Corrigé** | `CompanyPassagesPage.tsx` utilise `isPlaceholderData` : compteurs remplacés (`:95`), nombres d'onglets retirés (`:108`), lignes remplacées par le chargement (`:134`). La sonde précédente passe et le nouveau test livré vérifie aussi les chiffres et l'état de chargement, puis le résultat vide. |
| Mineur 2 : pastille et rappel conservés après un rafraîchissement 503 | **Corrigé** | `AppLayout.tsx:119` et `CompanyDay.tsx:152` contrôlent maintenant `!summary.isError`. Les deux sondes passent ; les tests livrés couvrent succès → échec → reprise. L'accueil conserve son avertissement sur les derniers chiffres connus. |
| Mineur 3 : confirmation perdue au retour vers l'accueil | **Corrigé** | `CompanyHomePage.tsx:18` consomme désormais la notification. Le hook `usePassageNotice` et le composant `PassageNotice` sont partagés avec Apprenants et Mes passages. Le parcours Terminer → accueil passe, ainsi que trois sondes de suppression de l'état d'historique et de non-réapparition. |
| Suggestion 4 : test ne prouvant pas l'invalidation de liste | **Traitée** | Le cache est préchargé et configuré avec `staleTime: Infinity`. Les tests de Terminer, Annuler et démarrage réussissent sur le code réel. Sur une copie de l'API sans invalidation de `['my-passages']`, les **trois échouent**, alors que l'ancien test passait. |

## Nouveaux constats

Aucun nouveau défaut reproduit dans le périmètre vérifié.

## Points vérifiés sans remarque

- **Filtres :** la garde ne change ni les clés de requête ni le périmètre des données. Pendant le changement, les contrôles restent utilisables ; les résultats, compteurs et nombres d'onglets précédents sont masqués. Le premier chargement, l'erreur avec Réessayer, les résultats vides et Effacer les filtres restent couverts par les tests du dépôt. La réponse retardée d'un ancien onglet ne remplace pas les résultats courants.
- **Résumé :** inconnu, zéro et erreur restent distincts. Après 503, les indicateurs sans avertissement sont masqués ; après succès, ils reviennent. L'accueil peut conserver les chiffres en cache avec son avertissement explicite. La protection contre le résumé d'un autre événement et sa relecture ne sont pas modifiées.
- **Notifications :** lecture à l'arrivée, retrait de `passageNotice` par remplacement de l'entrée d'historique, affichage local jusqu'à fermeture. Les sondes sur les trois écrans vérifient l'affichage, l'état de navigation remis à null, la fermeture, puis un aller-retour dans l'historique sans réapparition. L'extraction du mécanisme ne change pas le comportement de retour T-30 sur Apprenants.
- **Succès et erreur indépendants :** l'accueil affiche la confirmation en dehors du chargement de l'événement et du résumé ; ces chargements ne conditionnent donc pas sa présence. Le message de succès ne remplace pas les avertissements des données éventuellement périmées.
- **Invalidations :** les nouveaux tests distinguent désormais un cache invalidé d'un simple chargement au remontage. Terminer/Annuler échouent sur la copie incorrecte car le second GET de liste n'a pas lieu ; après démarrage, le lien vers le nouveau passage reste absent sur cette copie. La relecture du résumé est conservée dans l'essai pour isoler l'invalidation de liste.
- **Régressions :** filtres et adresse de retour, libellés, accès Mon compte, grille T-31/T-32, tests de navigation et programme restent verts dans le périmètre exécuté. Aucun changement du service de comptage, des autorisations ou du rang backend n'est introduit par ces corrections.

## Tests locaux exécutés

Commandes dans `frontend` :

| Contrôle | Résultat exact |
| --- | --- |
| `npm run lint` | Réussi, code 0. |
| `npx vitest run src/companies src/layout src/events` | **209 tests réussis, 11 fichiers, 18,37 s**, code 0. Aucun dépassement de délai ; pas de relance avec un seul worker nécessaire. |
| `npm run build` | Réussi, code 0 ; TypeScript/Vite, 250 modules ; avertissement de taille des paquets sans échec. |
| `git diff --check` depuis la racine | Réussi ; avertissements LF/CRLF sur les fichiers déjà modifiés. |

**Sondes indépendantes hors dépôt**, imports des sources réelles, React/JSDOM, requêtes et données fictives :

```powershell
$probeDir = Join-Path $env:TEMP 'jd33-counter-probes'
npx vitest run --config "$probeDir\vite.config.mts" --reporter=json --outputFile="$probeDir\final-results.json"
```

Résultat : **7 réussies, 0 échec**, code 0 : quatre sondes de la première revue et trois sondes de cycle de notification, une par écran. Au premier rejeu des anciennes sondes sans adaptation, 3 réussissaient et celle du rappel vérifiait son absence avant le rendu de l'état d'erreur. L'assertion attend désormais ce rendu avec `waitFor` ; le rappel disparaît bien. Aucun changement produit n'a été effectué pour obtenir ces résultats.

**Essai de sensibilité** : copie temporaire de `passagesApi.ts` privée uniquement de l'invalidation de liste, alias Vite, tests actuels copiés hors dépôt :

```powershell
$sensitivityDir = Join-Path $env:TEMP 'jd33-review-probes'
npx vitest run --config "$sensitivityDir\sensitivity.config.mts" -t 'après.*Mes passages|après un démarrage' --reporter=json --outputFile="$sensitivityDir\counter-sensitivity.json"
```

Résultat : **3 échecs attendus, 0 réussi, 19 ignorés**, code 1. Ces échecs concernent la copie volontairement incorrecte ; les trois tests passent sur le code réel dans les 209 tests ci-dessus.

**Backend : aucun test ni PHPStan relancé**, facultatifs pour cette contre-revue et backend inchangé. La première revue a exécuté **106 tests ciblés, 651 assertions**, groupe lent compris, et PHPStan avec succès. Ces résultats antérieurs sont distincts des contrôles frontend présents ; la suite backend complète reste à lancer seule avant la PR selon le processus du projet.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation ni migration de `jobdating`. Pas de nouvelle recette navigateur à 375 px ou sur ordinateur, ni de lecteur d'écran. Aucun commit ni push. Seul livrable du dépôt : ce rapport.

## Verdict

**À fusionner.** Les trois mineurs sont corrigés sur les scénarios reproduits et la suggestion de test est traitée avec une sensibilité démontrée. Les 209 tests du périmètre, les sept sondes indépendantes, lint et build réussissent ; aucun nouveau défaut reproduit.
