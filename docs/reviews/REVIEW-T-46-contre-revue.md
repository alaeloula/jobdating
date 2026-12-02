# Contre-revue du code T-46 — Page de connexion animée

Date : **02/12/2026**. Branche : `feature/T-46-connexion-animee`. Base : `develop`, **5d05053**, également HEAD. Changements non commités.

## Périmètre

Contre-revue limitée des deux constats de REVIEW-T-46-connexion.md et du compactage demandé, selon le prompt, AGENTS.md, CLAUDE.md et PROGRESS. Lecture des changements de LoginPage.tsx, LoginShowcase.tsx et loginShowcase.test.tsx ; mesures sur le rendu réel et le CSS du build local.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `backend/.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de la base locale `jobdating`. Autres exclusions respectées. Fixtures locales avec messages fictifs, profil Edge temporaire isolé ; aucun compte réel utilisé.

## Constats rejoués et compactage

| Point | État | Preuve |
|---|---|---|
| **1 — Contraste du texte indicatif** | **Corrigé** | `LoginPage.tsx:256` passe à `placeholder:text-indigo-300/80`. Mesure Edge des couleurs calculées, composition de l'alpha et luminances : **environ 5,81:1**, supérieur à 4,5:1. L'écart mineur avec les 5,85 annoncés ne change pas la conformité. Le nouveau test de classe/opacité passe ; la mesure navigateur confirme le résultat réel. |
| **2 — Badge sur la ligne 5** | **Corrigé** | `LoginShowcase.tsx`, rangée après les lignes : badge `.showcase-done` dans le flux à côté du curseur, plus en position absolue. Intersection verticale avec la ligne 5 : **0 px** aux cinq tailles en mouvement réduit, également à 375 et 1280 px dans l'état animé de fin de frappe. Le test de placement passe. |
| **Compactage et lien oublié** | **Partiellement corrigé** | Bouton entièrement visible sans défilement aux cinq tailles **sans message**. Pas de défilement horizontal ; ordre clavier champ mot de passe → œil → lien oublié → connexion confirmé. Avec certains messages, le bouton sort de la zone visible ; le positionnement absolu du lien ne résiste pas à l'agrandissement du texte, voir ci-dessous. |

## Constats résiduels

### 1. Mineur — Le compactage ne garde pas le bouton visible lorsque des messages sont affichés

**Fichier :** `frontend/src/pages/LoginPage.tsx:120` et `:127` (bandeaux avec marge verticale), formulaire et bouton ligne **222**.

**Écart confirmé au contrôle demandé.** Les mesures nominales sont améliorées, mais les bandeaux de session expirée et d'avis occupent de la place au-dessus du formulaire. À 375 × 812, la session expirée seule place le bas du bouton à **874 px** ; à 1024 × 700, à **767 px**. Il faut donc faire défiler pour atteindre tout le bouton. Un avis fictif court et les deux messages simultanés produisent aussi le dépassement indiqué dans le tableau ci-dessous.

**Scénario reproductible :** ouvrir `/login` dans l'état de navigation `expired=true`, sans autre erreur, aux deux tailles ci-dessus. Le texte utilisé pour la session expirée est celui du composant réel, pas un texte allongé artificiellement. La connexion reste possible par défilement : aucun bouton coupé définitivement ni blocage d'authentification établi.

**Correction minimale :** adapter les espacements et la disposition aux écrans bas et à la présence des messages, sans supprimer leur contenu ou leur visibilité. Rejouer les dimensions cibles avec session expirée, avis et cumul, en vérifiant le rectangle complet du bouton ; le seul contrôle du cas nominal ne couvre pas cette demande.

**Fréquence et suites :** état normal après expiration d'une session, pas un cas rare. Aucun impact sur les données ou les tâches suivantes ; c'est une limite de présentation par rapport à l'objectif explicite de compactage. Si le défilement avec messages est accepté par le responsable technique, il faut l'acter comme limite, plutôt que déclarer ce contrôle réussi sans réserve. Aucun report inscrit par le relecteur.

### 2. Mineur — Le lien oublié peut recouvrir le libellé quand le texte est agrandi

**Fichier :** `frontend/src/pages/LoginPage.tsx:214`, lien `absolute top-0 right-0` dans le groupe mot de passe.

**Bug confirmé.** Le lien est maintenant après le champ dans le DOM, ce qui corrige l'ordre du clavier, mais sa position visuelle ne réserve aucune place dans la rangée du libellé. Les deux textes peuvent occuper la même zone lorsqu'ils prennent plus de largeur.

**Scénario reproductible :** à 375 px, agrandir le texte à **200 %**, en conservant la largeur de la page. Reproduction Edge avec taille racine doublée, libellé et lien calculés à 28 px : intersection de leurs rectangles d'environ **185 × 80 px**. Avec le texte courant et une largeur CSS de 188 px représentant le zoom de page à 200 % d'une fenêtre de 375 px, le chevauchement est aussi reproduit (**85 × 40 px**). À la largeur CSS de 512 px représentant un écran de 1024 px zoomé à 200 %, aucun chevauchement n'a été mesuré avec les textes courants : le défaut dépend de l'espace disponible.

Le contrôle de robustesse demandé avec un libellé plus long (« Mot de passe professionnel », injecté uniquement dans la fixture) produit également un chevauchement à 375 px. Ce dernier essai est distinct du texte réellement livré ; le constat ne repose pas uniquement sur cette variante.

**Impact :** libellé et action visuellement confondus, particulièrement pour les utilisateurs agrandissant le texte. Le lien reste après le champ au clavier ; aucun changement de destination ni de logique de connexion.

**Correction minimale :** utiliser une disposition qui réserve la place des deux éléments et permette leur retour à la ligne lorsque nécessaire, tout en gardant le lien après le champ dans le DOM. Vérifier les textes agrandis et longs dans un navigateur ; une assertion d'ordre DOM ne vérifie pas la superposition visuelle.

**Fréquence et suites :** dépend des réglages d'accessibilité et de la largeur, sans impact sur les contrats futurs. Correction locale recommandée, sans report automatique comme cas rare ; aucun report inscrit dans ERREURS_A_CORRIGER.

## Mesures de compactage

Bas du bouton en pixels, page initialement en haut. En gras : bouton dépassant la hauteur de la zone visible.

| Zone visible | Sans message | Session expirée seule | Avis seul | Deux messages |
|---|---:|---:|---:|---:|
| 375 × 812 | 784 | **874** | **894** | **984** |
| 768 × 1024 | 754 | 824 | 824 | 894 |
| 1024 × 700 | 677 | **767** | **767** | **857** |
| 1280 × 700 | 629 | 699 | **719** | **789** |
| 1920 × 1080 | 762 | 797 | 797 | 832 |

L'avis fictif utilisé indique qu'un mot de passe a été modifié et que la connexion est possible. Le test de session expirée utilise le message existant de LoginPage. Les mesures incluent les retours à la ligne réellement produits par Edge ; le résultat mobile nominal diffère des 750 px communiqués, mais reste dans les 812 px demandés.

## Effets de bord vérifiés

- **Contraste corrigé :** fond RGB `(27, 24, 64)`, placeholder proche de `(162, 179, 255)` à 80 %, mesuré par styles calculés et canvas. Les libellés et attributs d'autocomplétion restent intacts.
- **Mouvement réduit :** émulation effective `prefers-reduced-motion: reduce` : **zéro animation** dans les vingt combinaisons taille/messages du tableau. Lignes complètes et badge dans le flux. En mode animé, état final de l'éditeur positionné à 9 secondes : pas de recouvrement du badge à 375 et 1280 px.
- **Clavier réel dans Edge :** Entreprise → Apprenant → Équipe → identifiant → mot de passe → œil → Mot de passe oublié → Se connecter. Le déplacement visuel du lien n'a donc pas changé cet ordre.
- **Absence de défilement horizontal :** aucune des vingt combinaisons de taille/messages ne dépasse la largeur disponible. Le formulaire reste atteignable par défilement vertical. Les essais de texte agrandi ne provoquent pas de débordement horizontal global, mais restent concernés par le constat 2.
- Les tests de connexion, erreurs, redirections, pastilles, œil et état d'envoi restent verts. Aucun préremplissage de compte introduit dans le code ; aucune valeur réelle utilisée dans les fixtures.

## Tests et limites

**Exécutés pendant cette contre-revue :**

- `npm run lint` : réussi, code de sortie **0**.
- `npx vitest run src/auth` : **2 fichiers, 26 tests réussis**, code de sortie **0**.
- `npm run build` : TypeScript et Vite réussis, code de sortie **0** ; avertissement de taille de certains bundles, sans échec du build.
- Rendu des composants réels avec QueryClient/MemoryRouter et CSS du build, puis Edge isolé piloté via son protocole local : contraste, cinq tailles avec quatre états de messages, mouvement réduit et animé, clavier, agrandissement et mesures de chevauchement. Aucun appel à l'API métier.

Les trois nouveaux tests prouvent l'opacité attendue, le placement structurel du badge et l'ordre DOM du lien. Ils ne mesurent pas la hauteur avec messages ni le chevauchement de textes : ils passent malgré les limites ci-dessus. **Aucun test backend exécuté**, backend inchangé.

**Communiqués dans PROGRESS, non rejoués intégralement ici :** frontend **237 tests**, lint et build réussis, contrôle rouge du badge absolu et recettes de compactage. La suite complète frontend et la recette authentifiée n'ont pas été répétées. Les mesures du présent rapport sont indépendantes des chiffres communiqués.

## Verdict

**À fusionner après corrections mineures.** Les deux constats de la première revue sont corrigés. Achever le compactage dans les états avec messages, ou faire accepter explicitement sa limite, et empêcher le chevauchement du lien oublié avec le libellé agrandi. Aucun défaut majeur ni régression de la logique d'authentification établi.
