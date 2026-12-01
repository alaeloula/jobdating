# Contre-revue du code T-40 — Espace apprenant

Date : **01/12/2026**. Branche : `feature/T-40-espace-apprenant`. Base : `develop`, **921d105**, également HEAD. Changements non commités.

## Périmètre

Contre-revue limitée du constat de REVIEW-T-40-espace-apprenant.md, selon le prompt, AGENTS.md, CLAUDE.md et le paragraphe de correction dans PROGRESS. Lecture de la condition de nettoyage et des deux nouveaux tests ; vérification des effets sur les lectures ultérieures et la navigation. Les décisions du plan v1.1 restent acquises.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Exclusions respectées. Reproductions sur composants/hooks réels avec données fictives et fetch simulé, sans fichier de test ajouté au dépôt.

## Constat rejoué

**Constat 1 — Partiellement corrigé.** `frontend/src/pages/LearnerCompaniesPage.tsx:47` ajoute `!day.isFetching` à la condition de nettoyage. Les deux tests « revue du code, constat 1 » passent : cache ancien avec relecture retardée, puis cache ancien avec relecture en échec.

Reproduction indépendante du scénario initial : cache de l'événement A, lien filtré pour B, GET retenu par une promesse. Pendant `fetchStatus='fetching'`, l'adresse conserve recherche, secteur et étage ; après réception de B, les menus gardent `s:industrie` et `f:2`, et **une seule entreprise** correspond. Le défaut initial est donc corrigé lorsque la lecture peut s'exécuter.

La condition autorise encore le nettoyage lorsque cette lecture est **suspendue hors connexion**, état distinct d'une lecture en cours. Le cas résiduel est confirmé ci-dessous.

## Constat résiduel

### 1. Mineur — Une relecture suspendue hors connexion permet encore le nettoyage sur l'ancienne liste

**Fichier :** `frontend/src/pages/LearnerCompaniesPage.tsx:47`, effet de suppression des paramètres qui suit. Tests actuels : `frontend/src/learner/learnerSpace.test.tsx:302` et `:330`.

**Bug confirmé.** TanStack Query peut avoir simultanément `status='success'`, anciennes données en cache et `fetchStatus='paused'` lorsque la nouvelle lecture attend le retour du réseau. `isFetching` est alors faux. La nouvelle condition `isSuccess && !isFetching && data != null` est donc vraie avant que la nouvelle réponse puisse être reçue.

**Scénario reproductible :** garder en cache une liste Banque/étage 1. Sans réseau, ouvrir dans l'application `/ma-journee/entreprises?q=Alpha&secteur=s%3Aindustrie&etage=f%3A2`. La lecture du courant est suspendue. Rétablir ensuite le réseau : la nouvelle réponse contient Alpha industrie/étage 2 et Alpha banque/étage 1. Les filtres devraient être conservés jusqu'à cette réponse, puis rester actifs puisqu'ils sont valides.

**Preuve locale :** LearnerCompaniesPage, son hook, MemoryRouter et QueryClient réels dans jsdom ; état hors connexion piloté par `onlineManager`, réponse HTTP fictive après reprise. Avant reconnexion : `status='success'`, `fetchStatus='paused'`, **zéro appel fetch**, mais adresse déjà réduite à `?q=Alpha`. Après reconnexion et succès : secteur et étage sur Tous, **deux entreprises** affichées au lieu d'une. C'est la même perte de filtres sur données anciennes, sans lecture exécutée entre-temps.

**Correctif minimal :** exiger une lecture terminée, et pas seulement l'absence de lecture active : par exemple `day.isSuccess && day.fetchStatus === 'idle' && day.data != null`. Cela exclut à la fois `fetching` et `paused`. Ajouter une variante ancienne liste en cache → réseau absent/lecture suspendue → reconnexion, en vérifiant adresse inchangée avant la réponse et filtres conservés après une réponse qui les rend valides.

**Impact et fréquence :** perte de sélection au retour du réseau, sans fuite ni modification des droits. Intermittent, mais perte de connexion plausible sur l'interface mobile ; le problème n'est pas hypothétique. Aucun impact sur les contrats des tâches suivantes ; un report pourrait être accepté explicitement par le responsable technique, mais la correction est locale. Aucun report ajouté dans ERREURS_A_CORRIGER.

## Effets de bord vérifiés

- **Premier chargement sans cache :** le test de lien direct retardé reste vert ; le filtre inconnu est retiré après succès, en conservant la recherche et le secteur valide.
- **Erreur et absence d'événement :** les tests existants et les deux ajouts passent ; pas de nettoyage sur erreur, branches d'alerte exclusives après `null`, anciennes informations signalées avec données conservées.
- **Retour arrière/avant :** reproduction avec MemoryRouter sur le vrai composant après réception de B ; changer le secteur puis revenir en arrière restitue l'adresse et les filtres précédents ; avancer restitue la sélection suivante. **Un seul GET**, celui du chargement, sur cette séquence ; aucune boucle de navigation observée.
- **Actualisation ultérieure :** reproduction via `focusManager` après une première lecture réussie. Le retour de focus déclenche un deuxième GET retardé ; l'adresse reste inchangée pendant cette lecture. À sa réussite, l'ancien étage devenu absent est retiré, tandis que `q=Alpha` et le secteur encore valide restent présents. **Deux GET au total**, sans relance en boucle.
- Les tests ciblés couvrant résumé de trois entreprises, CV indépendant, filtres, programme, suggestions et menus restent verts. Aucun changement de disposition : les mesures mobiles de la première revue n'ont pas été rejouées.

## Tests et limites

**Exécutés pendant cette contre-revue :**

- `npm run lint` : réussi, code de sortie **0**.
- `npx vitest run src/learner src/events src/layout` : **7 fichiers, 93 tests réussis**, code de sortie **0**.
- `npm run build` : TypeScript et Vite réussis, code de sortie **0** ; avertissement de taille de certains bundles, sans échec du build.
- Reproductions dynamiques jsdom : cache ancien avec relecture retardée, cache ancien avec lecture suspendue/reconnexion, retour arrière/avant et actualisation ultérieure au retour de focus. Aucun appel à l'API métier ni recette sur compte de démonstration.

**Backend non relancé** : aucun changement backend dans le diff, aucun test backend requis par le prompt. Résultats **communiqués dans PROGRESS, non rejoués intégralement ici** : frontend complet **226 tests**, lint et build réussis ; deux tests ajoutés vérifiés rouges avec l'ancienne condition ; dernière suite backend complète **742 tests, 3 936 assertions**, code de sortie 0. La suite frontend complète n'a pas été répétée.

Les deux nouveaux tests ne simulent pas `fetchStatus='paused'` : ils passent malgré le cas résiduel. Les reproductions de navigation utilisent MemoryRouter, pas une session complète dans un navigateur.

## Verdict

**À fusionner après corrections mineures.** La relecture active et son échec sont correctement traités. Exclure aussi la lecture suspendue avant de nettoyer l'adresse, puis couvrir sa reprise après reconnexion. Aucun autre défaut établi dans le périmètre limité de cette contre-revue.
