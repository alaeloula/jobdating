# Plan T-46 (JD-47) — Page de connexion : animation « monde IT »

Version 1.1 — 01/12/2026. Branche `feature/T-46-connexion-animee` (base `develop`, `5d05053`). Frontend seulement.

Références : `docs/tasks/CURRENT_TASK.md` ; CDC AUTH-01 ; maquette `00-connexion` ; aperçus D + E présentés et choisis le 01/12.

Historique : v1.1 — décisions 4 et 5 tranchées, code démarré sans revue du plan (accord du 01/12).

## 1. Décisions

| # | Sujet | Choix | Date |
|---|---|---|---|
| 1 | Animation | D + E combinés : symboles du métier qui montent en fond, éditeur de code qui tape une « rencontre » au premier plan, en boucle | 01/12 |
| 2 | Technique | Aucune dépendance : composant React + CSS (`@keyframes` déclarées dans `index.css`, classes Tailwind `motion-safe:`) ; pas de JavaScript d'animation (pas de minuterie) | 01/12 |
| 3 | Accessibilité | Panneau entièrement décoratif (`aria-hidden`) ; `prefers-reduced-motion` : aucune animation, éditeur affiché complet (état final) et symboles immobiles ; contraste AA du titre | 01/12 |
| 4 | Mobile | Bandeau animé réduit au-dessus du formulaire | 01/12 |
| 5 | Photo du campus | Supprimée du dépôt (reste dans l'historique git) | 01/12 |
| 6 | Texte de l'éditeur | Fictif et générique (`const apprenant = 'Full stack JS'`, `await jobDating.rencontre(apprenant, entreprise)`, `// ✓ Entretien commencé`) ; aucun nom réel | 01/12 |

## 2. Conception

### 2.1 Composant `src/auth/LoginShowcase.tsx`

- Fond indigo foncé (couleurs du site), grille de points discrète.
- **Symboles flottants** : ~14 éléments `<span>` positionnés (`left` en %, taille, couleur, durée et délai différents), animation `float-up` (translation verticale + fondu), boucle infinie ; répartition déterministe (pas d'aléatoire : rendu identique, tests stables).
- **Éditeur** : carte arrondie, barre avec trois pastilles et onglet `rencontre.ts`, numéros de ligne ; 5 lignes colorées (mots-clés, chaînes, commentaire) révélées l'une après l'autre (`type` en `steps()` sur la largeur, délais en cascade), curseur clignotant ; à la fin, badge « ✓ Entretien commencé » qui apparaît ; cycle complet ≈ 9 s puis recommence (animation globale du bloc pour le redémarrage).
- **Titre** : « JobDating 2027 », « YouCode », accroche « Les apprenants rencontrent les entreprises » ; petits compteurs décoratifs facultatifs (sans données réelles).
- Taille adaptée : panneau plein écran à gauche sur `lg` ; version bandeau si la décision 4 l'adopte.

### 2.2 `LoginPage`

Remplace le bloc photo par `<LoginShowcase />` ; formulaire, messages et logique inchangés. Import de la photo supprimé.

### 2.3 Performance

Animations uniquement sur `transform` et `opacity` (et `width` en `steps()` pour la frappe, sur 5 petits éléments) ; aucune image ; aucun calcul JavaScript.

## 3. Tests

**Frontend** (`src/auth/loginShowcase.test.tsx`, et tests de connexion existants inchangés) :
- le panneau est caché aux lecteurs d'écran (`aria-hidden`) et ne contient aucun élément focalisable ;
- la page de connexion garde son titre, ses champs, ses messages et sa soumission (tests existants) ;
- plus aucune image du campus chargée (`role="img"` « Campus YouCode » absent) ;
- `prefers-reduced-motion` : les classes d'animation sont sous `motion-safe:` (vérification des classes).

Recette navigateur : ordinateur (1280 px et 1024 px) et mobile (375 px) ; animation fluide, pas de défilement horizontal, formulaire inchangé ; mode « moins d'animations » (émulation) : rendu immobile et lisible.

## 4. Risques

- Animation perçue comme distrayante : vitesse lente, contrastes doux, coupée par `prefers-reduced-motion`.
- La largeur animée en `steps()` dépend de la police monospace : lignes courtes, police mono système.

## 5. Ordre

1. `@keyframes` et composant, intégration dans `LoginPage`.
2. Tests, contrôles, recette (vidéo ou captures), PROGRESS, prompt de revue Codex.
