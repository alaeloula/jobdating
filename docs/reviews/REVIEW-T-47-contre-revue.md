# Contre-revue du code T-47 — Page « Entreprises » en cartes

Date : 03/12/2026. Branche : `feature/T-47-entreprises-cartes`. Base : `develop`, `9666337aee65b41933dca16cef82a2bfcd5558c2`. Changements non commités.

Contre-revue limitée aux corrections du rapport `REVIEW-T-47-cartes.md` et à leurs régressions, selon le prompt, `AGENTS.md` et `CLAUDE.md`. Lecture du composant, des deux tests ajoutés et du paragraphe de traitement dans `PROGRESS.md`. Seul ce rapport est ajouté ; aucun fichier de code modifié.

## Constat 1 — Emplacement long dans la ligne : Corrigé

**Preuve :** `frontend/src/learner/LearnerCompanyCard.tsx:143` remplace `shrink-0` par une colonne `max-w-[35%] min-w-0`, avec retour à la ligne. L'emplacement reste complet, le bloc principal conserve une largeur utile.

Mesures Edge sur le rendu du véritable composant, styles du nouveau build local et enveloppe `max-w-3xl px-4` du layout apprenant. Données fictives : nom de 150 caractères, secteur long, étage et table de 50 caractères chacun, filière et compétence de 100 caractères sans espace dans la raison.

| Largeur de fenêtre | Liste : largeur / contenu | Bloc nom et raison | Emplacement | Hauteur de la ligne longue |
| --- | --- | ---: | ---: | ---: |
| 1024 px | 734 / 734 px | 396,31 px | 245,69 px | 291 px |
| 1100 px | 734 / 734 px | 396,31 px | 245,69 px | 291 px |
| 1200 px | 734 / 734 px | 396,31 px | 245,69 px | 291 px |
| 1280 px | 734 / 734 px | 396,31 px | 245,69 px | 291 px |

Aucun descendant visible de la liste ne présente de débordement horizontal supérieur à l'arrondi d'un pixel. Le nom, la raison et l'emplacement passent à la ligne sans être coupés. La hauteur dépend du jeu de textes utilisé ; les 165 px annoncés dans `PROGRESS` ne sont pas une exigence.

Avec les valeurs courtes, la ligne reste compacte : hauteur de 87 px, emplacement d'environ 78 px, sans débordement. À 375 px, les cartes restent affichées même lorsque Liste est mémorisée, et la bascule reste masquée.

Le test de `frontend/src/learner/companyViews.test.tsx:145` passe et contrôle les classes de dimensionnement ainsi que l'absence de `shrink-0`. **Limite :** malgré son intitulé, il utilise encore « Étage 1 · B12 », sans valeurs de 50 caractères, et ne mesure pas la géométrie. Les mesures navigateur ci-dessus complètent ce contrôle structurel.

## Constat 2 — Contraste des libellés : Corrigé

**Preuve :** `frontend/src/learner/LearnerCompanyCard.tsx:99` et `:103` utilisent maintenant `text-slate-600`. Le test de `frontend/src/learner/companyViews.test.tsx:155` vérifie cette classe et passe.

Couleurs résolues dans Edge, avec composition des fonds des ancêtres sur le blanc de la carte, puis calcul de luminance relative :

| Texte | Texte RGB | Fond final RGB | Contraste |
| --- | --- | --- | ---: |
| Étage / Table | (69, 85, 108) | (243, 246, 255) | **7,02:1** |
| À venir, vue Liste sans emplacement | (98, 116, 142) | (255, 255, 255) | **4,76:1** |

Les deux contrastes dépassent 4,5:1. Le résultat annoncé pour les libellés est confirmé. « À venir » est désormais en `text-slate-500`, également à la ligne 143.

## Nouveau constat — Mineur : raison longue coupée dans les cartes

**Bug confirmé, préexistant aux deux corrections.** Fichier : `frontend/src/learner/LearnerCompanyCard.tsx:116` et `:118`.

**Scénario :** afficher une entreprise suggérée en cartes, à 375 px ou sur ordinateur, avec une filière ou une compétence comprenant une longue séquence sans espace. Le jeu fictif ci-dessus contient 100 caractères par valeur. Le paragraphe de raison est un conteneur flex ; son enfant `span` conserve sa largeur minimale automatique. Il déborde au lieu de rétrécir, puis est coupé par le `overflow-hidden` de la carte.

**Preuves :** à 375 px, le paragraphe mesure 294 px mais son contenu atteint 850 px ; le `span` mesure environ 829,58 px. À 1280 px en trois colonnes, le paragraphe mesure environ 200,66 px et son contenu atteint également 850 px. La capture à 375 px confirme visuellement la coupure de la filière et de la compétence à droite. Le débordement reste interne à la carte : vérifier uniquement la largeur de la page ou de la liste ne le détecte pas.

**Impact :** une partie de la raison de suggestion devient illisible dans Entreprises et dans le résumé Ma journée, qui emploie la même carte. Le badge reste identifiable ; les valeurs usuelles avec des mots courts et la vue Liste ne présentent pas ce défaut.

**Correctif minimal :** ajouter `min-w-0` au `span` contenant `reasonText`, puis conserver le retour à la ligne. Vérification temporaire dans le DOM de la fixture à 375 px : cette seule propriété ramène le contenu du paragraphe à 294 px et le `span` à 274 px, sans débordement. Aucun changement appliqué au code du dépôt. Ajouter une vérification navigateur de la raison longue dans la carte.

**Fréquence / report :** cas limite probablement rare, fréquence réelle inconnue ; aucune dépendance technique identifiée pour les tâches suivantes. Un report dans `ERREURS_A_CORRIGER.md` est possible si accepté ; ce rapport ne réalise pas ce report.

La première revue affirmait que les raisons longues des cartes ne débordaient pas. Cette conclusion était trop large : le contrôle détaillé des descendants et la capture effectués ici la corrigent. Le défaut n'est pas attribué à la correction de la ligne ni au changement de contraste.

## Régressions et contrôles locaux

Vingt combinaisons principales mesurées dans Edge : 375, 1024, 1100, 1200 et 1280 px ; cartes ou Liste mémorisée ; données usuelles ou longues. Les cartes usuelles restent lisibles ; l'emplacement long revient à la ligne dans les cartes. Le défaut de raison décrit ci-dessus est la réserve restante. L'arbre d'accessibilité expose une seule liste à chaque affichage vérifié. Les deux corrections ne changent ni les données ni la logique des filtres ou de l'authentification.

Commandes effectivement exécutées dans `frontend` :

| Commande | Résultat |
| --- | --- |
| `npm run lint` | Succès, aucune erreur signalée |
| `npx vitest run src/learner src/events` | **7 fichiers, 89 tests réussis**, durée 23,05 s |
| `npm run build` | Succès TypeScript et Vite, 238 modules transformés |

Avertissement non bloquant du build : certains chunks dépassent 500 kB. La suite complète de 247 tests annoncée dans `PROGRESS` n'a pas été rejouée ici. Les tests ciblés passent malgré le défaut résiduel de raison longue.

Mesures sur des fixtures React locales et données fictives, sans connexion de bout en bout à l'API. Scripts et captures temporaires hors dépôt ; navigateurs de contrôle fermés. Diff backend vide, aucun test backend lancé. Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation de la base `jobdating`. Exclusions du prompt respectées. Aucun commit ni push.

## Verdict

**À fusionner après corrections mineures.** Les deux constats initiaux sont corrigés. Une correction locale reste nécessaire pour la raison longue des cartes, défaut confirmé lors de cette contre-revue.
