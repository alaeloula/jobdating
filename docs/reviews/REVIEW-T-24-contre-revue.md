# Contre-revue du code T-24 — Fiche apprenant côté entreprise

Date : **01/12/2026**. Branche : `feature/T-24-fiche-apprenant-entreprise`. Base : `develop`, commit `0f0295c`, également HEAD. Modifications non commitées.

## Périmètre

Contre-revue limitée des quatre constats de `REVIEW-T-24-fiche-apprenant.md`, des corrections annoncées dans PROGRESS et des effets de bord demandés. Références : plan T-24 v1.1, décisions 1 à 6, CURRENT_TASK ; AGENTS.md et CLAUDE.md appliqués. La refonte du 30/11, les composants visuels et le réglage de test déjà examinés restent pris en compte ; les décisions validées ne sont pas remises en cause.

Aucun code applicatif ni test du dépôt modifié, aucun commit ni push. Seul ce rapport est ajouté. Contrôles complémentaires et fixture navigateur placés hors dépôt, données et PDF fictifs uniquement. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de `jobdating` ni appel partenaire. Exclusions respectées.

## Constats rejoués

| Constat initial | État | Vérification et résultat |
|---|---|---|
| 1 — Retour mobile après changement de courant conservant la page 2 | **Corrigé** | `CompanyLearnersPage.tsx:30` restaure le dernier événement connu depuis `evt` ; `:71` initialise le contexte avec cette valeur. `address` à `:75` la conserve dans l'adresse de retour, tandis que l'API utilise toujours sa liste de paramètres indépendante. Le test « revue constat 1 » rejoué revient de A/page 2 vers B/page 1 et vérifie qu'aucun appel ne contient `evt=`. |
| 2 — Saisie perdue avant la fin du délai de recherche | **Corrigé** | `CompanyLearnersPage.tsx:97` remplace l'adresse de liste avec la saisie courante avant d'ajouter la navigation vers la fiche. Une saisie non encore lancée entraîne la page 1. Le test « revue constat 2 » rejoué conserve la valeur au retour sans attendre les 300 ms ; un contrôle supplémentaire vérifie l'historique complet. |
| 3 — Fenêtre maintenue après un 404 | **Corrigé** | `CompanyLearnerSheet.tsx:31` signale l'indisponibilité via `onGone`, transmis par le dialogue ; le parent ferme la fenêtre et affiche le message focalisable (`CompanyLearnersPage.tsx:250`, `:447`). Le test existant de 404 à la relecture vérifie fermeture, relecture, message et focus. Le nouveau cas mobile conserve le message dans sa page. Le cas d'une ligne d'origine supprimée a aussi été rejoué. |
| 4 — Débordement de toute la page à 768 px | **Corrigé** | `CompanyLearnersPage.tsx:284` affiche les cartes sous 1 024 px ; la bascule reste masquée sous cette limite (`:227`). À partir de 1 024 px, le tableau est dans `max-w-full overflow-x-auto` (`:362`). Mesures Edge isolées : aucun débordement du document à 768, 1 024 ou 1 280 px ; à 1 024 px, le défilement reste local au tableau. |

Les quatre constats sont corrigés ; aucun report dans `docs/ERREURS_A_CORRIGER.md` n'est nécessaire à leur sujet.

## Effets de bord

### Adresse et navigation

Contrôles React complémentaires exécutés sous **StrictMode**, avec réponses API fictives :

- `evt=999` et page 2, face à un courant serveur 1 : retour en page 1 ; `evt=abc`, absent ou égal au courant : navigation valide, sans requête contenant `evt`. Les quatre variantes passent. La valeur ne figure ni dans la clé des paramètres API construits par `eventLearnersQuery`, ni dans un identifiant d'événement envoyé au serveur. Elle sert uniquement à la cohérence de la pagination.
- Historique initial Accueil → liste avec recherche et page 2 ; nouvelle saisie puis ouverture immédiate d'une fiche mobile : le premier retour navigateur retrouve la nouvelle recherche en page 1 ; le retour suivant atteint l'Accueil. Le remplacement puis l'ajout n'introduisent pas d'entrée de liste supplémentaire.
- 404 avec retrait simultané de la ligne d'origine : la fenêtre disparaît, le message au-dessus de la liste reçoit le focus, l'ancienne ligne est déconnectée du DOM et aucun enfant de `body` ne reste inerte. Ouvrir ensuite une autre fiche disponible efface ce message.

Le contrôle de focus cible le message final après la disparition du dialogue, et non l'alerte transitoire rendue dans la fiche avant son démontage.

### Présentation et couches modales

Recette Edge sans interface, avec fixture statique reprenant les composants actuels, CSS compilée, nom et e-mail longs fictifs, API simulée et vrai rendu pdf.js d'un PDF construit par `FakePdf::classic` :

| Largeur de fenêtre | Présentation observée | Largeur du document | Tableau / cadre |
|---|---|---|---|
| 768 px | Cartes, tableau et bascule masqués | 768 px | Tableau masqué |
| 1 024 px | Tableau et bascule visibles | 1 024 px | Environ 680 / 672 px ; `overflow-x: auto` local |
| 1 280 px | Tableau et bascule visibles | 1 280 px | 928 / 928 px |

La fiche reste une fenêtre sur ordinateur dès 768 px : le changement de seuil de **liste** ne modifie pas la décision de présentation de la **fiche**. Son conteneur reste sans débordement horizontal aux largeurs testées : 720 px à 768, 976 px à 1 024, 1 024 px à 1 280 et 1 440. Le défilement interne de l'aperçu PDF reste distinct de celui de la fenêtre. La fiche mobile à 375 px conserve une largeur de document de 375 px.

Le contrôle navigateur retrouve aussi le comportement prévu : premier Échap → plein écran fermé, fiche encore présente et focus sur « Ouvrir en plein écran » ; second Échap → fiche fermée, aucun enfant de `body` inerte, focus sur le bouton de la ligne. Bascule Tableau/Cartes vérifiée. Les tests existants de plein écran et de démontage ont en plus été rejoués sous StrictMode.

## Nouveaux constats

Aucun nouveau défaut confirmé dans les corrections examinées ou les scénarios complémentaires. Aucun constat supplémentaire à classer ou à reporter. Cette conclusion concerne la contre-revue limitée ; elle n'est pas une nouvelle revue exhaustive du backend.

## Validation et limites

### Exécuté pendant cette contre-revue

- Vérification de la branche/base, lecture des corrections, des tests et des paragraphes PROGRESS correspondants ; contrôle du diff suivi pertinent sans erreur d'espacement, avertissement LF/CRLF seulement.
- `npm.cmd run test -- src/companies src/cv src/layout` : **94 tests réussis, 8 fichiers**, code de sortie 0, **20,07 s**. Les corrections et la non-régression ciblée des listes, de la consultation et de la navigation sont incluses.
- Contrôles temporaires sous StrictMode : **11 tests réussis, 9 désélectionnés**, code de sortie 0, **6,27 s** au dernier passage. Ils comprennent les quatre variantes d'`evt`, les cas focus/message et historique, ainsi que les scénarios de correction et de plein écran sélectionnés depuis les tests existants.
- Recette navigateur isolée décrite ci-dessus : composants actuels et PDF fictif réel, aucune base métier ni serveur Laravel utilisé. Compilation de la fixture hors dépôt, distincte du build complet du projet. Profil navigateur et serveur temporaires arrêtés après les mesures.

### Résultats communiqués, non rejoués ici

PROGRESS, corrections du 01/12 : frontend lint, **187 tests** et build réussis. L'implémenteur indique avoir vérifié les trois premiers tests concernés rouges avec l'ancien comportement ; le retrait des protections n'a pas été reproduit dans cette contre-revue.

Backend annoncé inchangé depuis la suite complète verte : **684 tests réussis, 3 682 assertions**, code de sortie 0. Aucun test backend lancé pendant cette contre-revue frontend. La revue précédente du 01/12 avait également communiqué **116 tests backend ciblés réussis, 783 assertions** ; ce résultat n'est pas compté comme une nouvelle exécution ici.

Les suites complètes, le lint, le build du projet et les analyses statiques ne sont pas présentés comme rejoués. La fixture navigateur vérifie les largeurs et interactions précisées, sans certifier tous les états possibles ni l'environnement métier réel. Aucun téléchargement vers le dossier utilisateur effectué.

## Verdict

**À fusionner.** Les quatre constats sont corrigés et leurs scénarios rejoués avec succès ; les contrôles d'effets de bord et les mesures navigateur ne révèlent aucun nouveau défaut confirmé dans le périmètre examiné.
