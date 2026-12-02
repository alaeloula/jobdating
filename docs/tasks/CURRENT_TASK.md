# Tâche courante – T-46 (JD-47) : page de connexion — animation « monde IT »

Branche : `feature/T-46-connexion-animee` (base `develop`, `5d05053`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Demande du responsable technique le 01/12 (amélioration du front-end, avant T-30), ticket créé dans le sprint S3.

## Références

- CDC V2 : AUTH-01 (écran de connexion, page d'accueil par rôle).
- Maquette : `00-connexion` (formulaire). Choix du 14/11 (commentaire du code, non inscrit dans DECISIONS) : photo du campus sur grand écran seulement.
- Aperçus présentés le 01/12 : animation **D + E combinés** retenue.

## Périmètre

- Remplacer la photo du campus (panneau gauche, grand écran) par une **animation « monde IT »** :
  - en fond : symboles du métier (`</>`, `{ }`, `git`, `SQL`, `npm`, `=>`, `( )`…) qui montent lentement ;
  - au premier plan : un **éditeur de code** (trois pastilles, lignes numérotées, coloration) qui tape une « rencontre » apprenant / entreprise, affiche « ✓ Entretien commencé », puis recommence ;
  - titre « JobDating 2027 » / « YouCode » et une phrase d'accroche.
- Contraintes : **aucune dépendance** (CSS et SVG, animations Tailwind / `@keyframes`) ; **décorative** (`aria-hidden`, aucun texte lu par les lecteurs d'écran) ; **`prefers-reduced-motion`** : tout s'arrête, état final affiché ; formulaire, messages et comportements de connexion **inchangés**.

## Hors périmètre

- Logique d'authentification, messages, routes.
- Autres pages (activation, mot de passe oublié) : inchangées.

## Points tranchés le 01/12

1. Mobile : bandeau animé réduit au-dessus du formulaire.
2. Photo `src/assets/campus-youcode.jpg` : supprimée du dépôt (reste dans l'historique git).
3. Code démarré sans revue du plan ; revue Codex du code comme d'habitude.

## Contrôles locaux

- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
- Backend : non modifié.
