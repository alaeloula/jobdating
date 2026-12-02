# Deuxième contre-revue du code T-46 — Page de connexion animée

Date : 02/12/2026. Branche : `feature/T-46-connexion-animee`. Base : `develop`, `5d0505381e5dc18ed143cd13f3c94a84fc524bfd`. Modifications non commitées.

Contre-revue limitée aux deux constats résiduels du rapport précédent et aux régressions de leurs corrections. Lecture des consignes `AGENTS.md`, `CLAUDE.md`, du prompt, du rapport précédent et de `PROGRESS`. Aucun fichier de code modifié.

## Point 1 — Bouton visible avec les messages : Corrigé

Preuve : `frontend/src/pages/LoginPage.tsx:67` calcule `hasMessage` à partir de la session expirée, de l'avis et de l'erreur serveur. Les espacements sont réduits conditionnellement, l'introduction disparaît avec un message et le bandeau mobile reçoit `bare={hasMessage}` à la ligne 78. `frontend/src/auth/LoginShowcase.tsx:138` et `:147` conservent la marque et masquent uniquement l'éditeur du bandeau compact lorsque `bare` est actif. Les branches sans message rétablissent les espacements, l'introduction et l'éditeur.

Mesures dans Edge headless sur le rendu du véritable composant, avec les styles du build local : position du bord inférieur du bouton, en pixels CSS depuis le haut de la fenêtre. Dans les vingt cas, le bouton est entièrement dans la fenêtre.

| Fenêtre | Sans message | Session expirée | Avis | Les deux |
| --- | ---: | ---: | ---: | ---: |
| 375 × 812 | 804 | 591 | 665 | 731 |
| 768 × 1024 | 754 | 571 | 571 | 617 |
| 1024 × 700 | 677 | 623 | 623 | 689 |
| 1280 × 700 | 629 | 559 | 569 | 613 |
| 1920 × 1080 | 762 | 749 | 749 | 772 |

Les messages conservent leur contenu ; aucune règle ne les masque ou ne les tronque. L'avis utilisé pour les mesures est fictif. Les vingt rendus conservent trois pastilles de profil et les deux champs, sans débordement horizontal. L'aide et le lien restent présents dans le composant. Les tests de `frontend/src/auth/loginShowcase.test.tsx:189` et `:203` vérifient les variantes avec et sans message, l'introduction, le bandeau, les profils et le bouton.

## Point 2 — Libellé et lien du mot de passe : Corrigé

Preuve : `frontend/src/pages/LoginPage.tsx:191` emploie une grille avec deux colonnes, `minmax(0,1fr)` et `fit-content(55%)`, un espacement et le retour à la ligne du texte. Le champ occupe la ligne suivante. Le lien reste après le champ et le bouton de visibilité dans le DOM. Le test de `frontend/src/auth/loginShowcase.test.tsx:209` vérifie les colonnes distinctes et l'absence de position absolue.

Dans Edge, aucun chevauchement sur les vingt rendus ci-dessus : largeur d'intersection entre libellé et lien égale à zéro. Contrôles supplémentaires également sans chevauchement ni débordement horizontal :

- fenêtre 375 × 812 avec taille du texte portée à 200 % ;
- fenêtre 375 × 812 avec le libellé fictif plus long « Mot de passe professionnel » ;
- fenêtres CSS 188 × 406 et 512 × 350, avec facteur de pixels 2, pour vérifier le rétrécissement de l'espace disponible.

Le contrôle à 200 % porte sur le texte via la taille racine ; les deux dernières dimensions constituent des simulations de l'espace disponible au zoom. Aucun critère de maintien du bouton dans la hauteur initiale n'est appliqué au texte agrandi.

Parcours réel avec la touche Tab dans Edge : Entreprise → Apprenant → Équipe → identifiant → mot de passe → œil → « Mot de passe oublié ? » → connexion. L'ordre attendu du lien est conservé.

## Régressions et nouveaux constats

Aucun nouveau défaut confirmé relevé dans ce périmètre. Le diff ne change pas la logique d'authentification. Les tests ciblés couvrent notamment les profils, l'œil, les messages, la soumission et son état en cours.

Le mode de réduction des animations a été activé pour les vingt mesures navigateur : zéro animation active dans chaque rendu. Le badge reste dans le flux ; l'opacité du placeholder reste à 80 %. Ces deux corrections antérieures restent présentes dans le code et couvertes par les tests ; le contraste et l'intersection du badge n'ont pas été remesurés dans cette seconde contre-revue.

## Contrôles locaux

Commandes exécutées dans `frontend` :

| Commande | Résultat |
| --- | --- |
| `npm run lint` | Succès, code de sortie 0 |
| `npx vitest run src/auth` | Succès : 2 fichiers, 29 tests réussis |
| `npm run build` | Succès TypeScript et Vite, 238 modules transformés |

Le build émet l'avertissement non bloquant de taille de certains chunks supérieure à 500 kB. La suite frontend complète annoncée dans `PROGRESS` n'a pas été rejouée ; les résultats ci-dessus sont ceux de cette contre-revue.

Les mesures navigateur utilisent un rendu local du composant avec des messages fictifs ; elles ne constituent pas une connexion de bout en bout à l'API. Aucun test backend lancé : aucun changement backend dans le diff. Aucune interrogation de la base locale, aucun vrai CV, fichier de Téléchargements, classeur ou fichier `.env` ouvert. Les exclusions du prompt sont respectées.

## Verdict

**À fusionner.** Les deux constats résiduels sont corrigés et les contrôles locaux demandés passent. Ce verdict porte sur la contre-revue ciblée T-46 ; aucune fusion, aucun commit et aucun push effectués.
