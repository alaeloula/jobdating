# Revue du code T-46 — Page de connexion animée

Date : **02/12/2026**. Branche : `feature/T-46-connexion-animee`. Base : `develop`, **5d05053**, également HEAD. Changements non commités, suppression de la photo comprise.

## Références et périmètre

Comparaison avec PLAN-T-46 **v1.1**, CURRENT_TASK, l'entrée T-46 de PROGRESS et AUTH-01. Fichiers examinés : LoginPage.tsx, LoginShowcase.tsx, showcaseStyles.ts, loginShowcase.test.tsx ; comparaison du formulaire et de sa logique avec develop, lecture des hooks et tests d'authentification existants. Le formulaire terminal agrandi et ses commandes sont bien autorisés par le retour du responsable technique consigné dans PROGRESS.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Autres exclusions respectées. Mesures sur le composant réel rendu avec données/messages fictifs, CSS du build local et profil Edge temporaire isolé. Aucun compte réel utilisé.

## Constats

### 1. Mineur — Contraste insuffisant du texte indicatif de l'identifiant

**Fichier :** `frontend/src/pages/LoginPage.tsx:256`, classe `placeholder:text-indigo-300/40` du champ identifiant.

**Bug confirmé. Scénario :** ouvrir la connexion avec le champ identifiant vide. Le texte « Votre identifiant », en taille normale de 18 px, est affiché avec une opacité de 40 % sur le fond sombre du champ. Le libellé reste lisible, mais cette seconde information visible est trop peu contrastée.

**Preuve locale :** styles calculés dans Edge, conversion des couleurs CSS par canvas et composition de l'alpha : fond RGB **(27, 24, 64)**, texte RGB **(162, 180, 255)** à **40 %**, couleur résultante proche de **(81, 86, 140)** ; contraste **2,46:1**, inférieur au seuil AA de **4,5:1** pour ce texte. Ce contrôle ne repose pas seulement sur le nom de la classe Tailwind.

**Correction minimale :** éclaircir le placeholder ou augmenter son opacité pour atteindre au moins 4,5:1 sur ce fond, puis remesurer dans le navigateur. Conserver le libellé associé et les attributs d'autocomplétion.

**Impact et fréquence :** lisibilité réduite pour les personnes malvoyantes ; cas systématique lorsque le champ est vide, sans défaut d'authentification. Aucun impact sur les tâches suivantes, mais ce n'est pas un cas rare ; correction visuelle locale conseillée avant fusion.

### 2. Mineur — Le badge final recouvre une partie de la dernière ligne dans le bandeau mobile

**Fichier :** `frontend/src/auth/LoginShowcase.tsx:86`, badge positionné en absolu avec `right-2 bottom-2` en mode compact.

**Bug confirmé. Scénario :** afficher la page à **375 px**, en mode « moins d'animations ». Le code est immédiatement complet et le badge final opaque ; le badge « Entretien commencé » recouvre le bas de la fin de la cinquième ligne `// ✓ Entretien commencé`. Le même placement s'applique lorsque le badge apparaît dans le cycle animé.

**Preuve locale :** capture Edge et mesure des rectangles du texte et du badge à 375 px : texte de la ligne 5 entre **y=175 et 188 px**, badge entre **y=182 et 206 px**, intersection de près de **36 × 6 px** sur la fin du texte. Le chevauchement est absent horizontalement dans les mesures à 1024 et 1280 px. Le mode réduit n'ajoute pas de mouvement, mais son état final n'est pas entièrement dégagé.

**Correction minimale :** réserver une zone pour le badge sous les lignes en mode compact, ou le remettre dans le flux à cet endroit. Vérifier l'état final avec et sans animation, sur mobile, et conserver les textes complets ; un test de longueur en `ch` ne détecte pas un élément superposé.

**Impact et fréquence :** défaut décoratif seulement, sans incidence sur le formulaire ou les lecteurs d'écran puisque le panneau est masqué à ces derniers. Reproductible sur le mobile prévu, donc pas rare ; aucun impact sur les contrats des tâches suivantes. Un report serait envisageable si accepté explicitement, mais aucun report n'a été inscrit par le relecteur.

## Points vérifiés sans autre remarque

- **Authentification :** schéma de validation, mutation, traitement des erreurs serveur/par champ, état de session expirée, avis et lien de renvoi d'activation conservés. Aucun champ de profil ajouté à la soumission. Les tests existants restent verts pour connexion, erreurs génériques, limitation de tentatives, retours vers la page demandée avec paramètres, droits de navigation, déconnexion et renouvellement CSRF.
- **Pastilles et œil :** boutons de type button, état `aria-pressed`, aide liée à l'identifiant par `aria-describedby`. L'œil conserve le même champ, son nom, sa valeur et `autocomplete="current-password"` en alternant son type ; libellé Afficher/Masquer adapté. Identifiant toujours en `autocomplete="username"`, sans capitalisation ni correction orthographique. Les pastilles restent une aide, pas un choix de rôle serveur.
- **Titre et décoration :** h1 JobDating accessible malgré son affichage visuellement masqué, h2 Connexion, libellés de champs conservés ; deux panneaux `aria-hidden` sans lien, bouton ou autre élément focalisable. Icônes et signes décoratifs du formulaire également masqués aux lecteurs d'écran. Tous les textes de l'éditeur sont fictifs.
- **Clavier :** parcours Tab réel dans Edge : première pastille focalisée avec `:focus-visible`, contour automatique clair de 1 px ; l'œil et le bouton de soumission ont leur anneau explicite. Aucun contrôle n'est ajouté dans le panneau décoratif.
- **Mouvement réduit :** émulation Edge de `prefers-reduced-motion: reduce` : **zéro animation** renvoyée par `document.getAnimations()` aux six dimensions testées, lignes affichées et badge présent. En mode `no-preference`, les animations attendues sont actives. Le curseur alterne sur un cycle d'une seconde ; aucun clignotement rapide de grande surface relevé. Le chevauchement du badge reste le constat 2.
- **Frappe :** longueur calculée en points de code, police monospace et largeur en `ch` cohérentes pour les lignes ordinaires. Les mesures finales des lignes 1 à 4 ne montrent pas de texte débordant de leur largeur. Le caractère de validation utilise une métrique légèrement différente sur ce système : ligne 5, largeur de défilement supérieure d'environ 2–3 px ; cette mesure ne prouve pas un défaut de connexion ni un problème général de police.
- **Styles et coût :** les deux balises style injectent la même constante, avec classes/keyframes préfixées `showcase-` : pas de définition contradictoire observée. Une injection unique au niveau LoginPage ou une feuille dédiée éviterait la duplication si souhaité ; aucun correctif indispensable démontré pour ce point. Pas de minuterie JavaScript, de dépendance ajoutée ou de calcul aléatoire ; quantité de symboles bornée. Aucune mesure de fluidité GPU sur appareil mobile réel n'est revendiquée.
- **Photo :** suppression bien présente dans le diff, plus aucune référence `campus-youcode` dans les sources frontend ; le nouveau build ne produit plus cette image. Les autres pages d'authentification ne sont pas modifiées.

## Mise en page mesurée

Émulation de dimensions exactes dans Edge, état réduit pour stabiliser le rendu. Aucun défilement horizontal sur les six tailles. Le formulaire demeure accessible par défilement vertical lorsqu'il dépasse la hauteur disponible.

| Zone visible | Hauteur du document | Position verticale du bouton de connexion |
|---|---:|---:|
| 375 × 812 | 1 050 px | 817–873 px |
| 768 × 1024 | 1 024 px | 751–807 px |
| 1024 × 700 | 958 px | 701–757 px |
| 1280 × 700 | 878 px | 641–697 px |
| 1280 × 900 | 900 px | 652–708 px |
| 1920 × 1080 | 1 080 px | 730–786 px |

Le nouveau formulaire agrandi ne tient donc pas entièrement sur un écran mobile ou un ordinateur de 700 px de haut ; le bouton est même sous la zone initiale à 375 et 1024 px. Cette observation est communiquée comme limite de la présentation choisie, sans l'assimiler à un champ inaccessible. Avec session expirée et avis fictif simultanés à 1280 × 700, hauteur du document **1 018 px**, bas du bouton **837 px**. Le navigateur permet toujours de l'atteindre.

## Tests et limites

**Exécutés pendant cette revue :**

- `npm run lint` : réussi, code de sortie **0**.
- `npx vitest run src/auth` : **2 fichiers, 23 tests réussis**, code de sortie **0**.
- `npm run build` : TypeScript et Vite réussis, code de sortie **0** ; avertissement de taille de certains bundles, sans échec du build.
- Edge isolé, piloté via son protocole de débogage local : six tailles de fenêtre, émulation effective du mouvement réduit, comparaison avec le mode animé, styles/couleurs calculés, focus au clavier, captures et mesures de superposition. Rendu provenant de LoginPage et de ses composants réels avec le CSS du build ; pas de connexion à l'application métier.

Les tests de panneau vérifient structure, classes/styles et longueur des lignes ; ils ne mesurent ni contraste réel, ni superposition, ni disposition. Ils passent malgré les deux constats. Le test du bouton vérifie son état désactivé pendant l'envoi ; il ne constitue pas un test exhaustif des gestionnaires de mots de passe externes.

**Communiqués dans PROGRESS, non rejoués intégralement ici :** frontend lint, **234 tests** et build réussis après la refonte terminal ; contrôles rouges de l'œil et du blocage d'un nouvel envoi ; recettes locales sur ordinateur et mobile. Les observations antérieures mentionnent un test T-24 instable sous charge : la suite complète frontend n'a pas été relancée dans cette revue. **Aucun test backend exécuté**, backend inchangé.

## Verdict

**À fusionner après corrections mineures.** La connexion et les garanties existantes restent conservées sur le périmètre contrôlé. Corriger le contraste du placeholder et dégager la dernière ligne du bandeau mobile lorsque le badge final est présent. Aucun défaut majeur ni fuite de données établi.
