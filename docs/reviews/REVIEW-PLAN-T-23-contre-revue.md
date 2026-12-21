# Contre-revue du plan T-23 — Liste des apprenants côté entreprise

Date : 30/11/2026. Branche : `feature/T-23-apprenants-entreprise`. Plan examiné : **v1.1**. Base : `develop`, commit `51ae72d`, également HEAD. Documents non commités.

## Périmètre

Contre-revue limitée des quatre constats et des remarques de `REVIEW-PLAN-T-23.md`, avant implémentation. Lecture du plan v1.1, de CURRENT_TASK, de l'ajout du 30/11 dans DECISIONS et des consignes AGENTS.md/CLAUDE.md. Les décisions métier communiquées sont appliquées sans les remettre en cause.

Aucun fichier applicatif modifié, aucun commit ni push. Seul ce rapport est ajouté. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; exclusions respectées.

## Constats rejoués

« Corrigé » signifie ici **corrigé dans le plan**, sans certification d'un code T-23 ou de tests encore à écrire.

| Constat initial | État | Éléments vérifiés dans le plan v1.1 |
|---|---|---|
| 1 — Cohérence événement/en-tête/résultats | **Corrigé** | § 2.4 (`PLAN-T-23.md:43`) : `event {id, name, date, location}` et `placement` proviennent de la même réponse que les lignes ; l'en-tête utilise cette réponse. § 3 : conservation des lignes seulement pour le même événement, retour en page 1 au changement et aucune ancienne ligne en `not_participating`. § 4 : changement d'événement et réponses tardives prévus dans les tests. L'identifiant renvoyé ne devient pas un paramètre d'autorisation. |
| 2 — Chargement groupé de l'identité | **Corrigé** | § 2.4 (`:46`) : `user`, `campus`, `promotion`, `schoolClass.filiere` et `withExists('cv')` explicités. § 4 : nombre de requêtes comparé pour 10 et 60 inscrits sur la réponse sérialisée. La jointure de recherche n'est plus supposée charger implicitement `user`. |
| 3 — Référentiels inactifs | **Corrigé** | Décision 8 et § 2.5 (`:50`) : options avec `?inactives=1` et mention « (inactive) ». § 4 : inscrit lié à une classe ou un campus inactif retrouvé par son filtre, et marquage vérifié côté interface. Cela ne réintroduit pas les comptes apprenants désactivés, qui restent exclus. |
| 4 — Matrice de sécurité | **Corrigé** | § 2.1 à 2.3 : groupe `auth:sanctum` + `session.valid`, rôle et permission ; paramètres validés seulement ; paramètres parasites ignorés ; statut actif imposé ; second `CONCAT` dans le groupe de recherche. § 4 (`:72` à `:80`) : désactivation après une réponse autorisée → 401, courant A → B, identifiants parasites, CNIE/téléphone sentinelles, recherche combinée aux filtres et au périmètre, routes CME toujours refusées à l'entreprise, non-régression CME. |

Les quatre lacunes initiales sont donc traitées ; aucun report dans `docs/ERREURS_A_CORRIGER.md` n'est nécessaire pour ces constats de plan.

## Remarques de la première revue

Toutes les précisions demandées sont présentes au § 3 :

- E-mail sous le nom dans la cellule « Apprenant » du tableau, et dans les cartes mobiles : les homonymes peuvent être distingués avant T-24.
- Accès au profil entreprise conservé lors de l'ajout du menu Apprenants.
- Mention « Mise à jour… » pendant le rechargement d'une page déjà affichée.
- Libellés accessibles des filtres et compteur annoncé avec `aria-live`.
- Noms/e-mails longs et absence de débordement à 375 px ; recette navigateur réelle explicitement demandée aux § 4 et 6, sans la remplacer par un test DOM.

Les reports vers T-24, T-30 et T-33 restent cohérents avec les décisions maintenues : fiche/CV, passages et notion de rencontre ne sont pas introduits dans T-23. Tri stable, initiales et visibilité avant le jour J sont conservés.

## Cohérence de la décision 3

**La nouvelle décision est correctement appliquée.** `DECISIONS.md:45` enregistre expressément l'écart avec RG-ENT-01 pour la liste. Le plan (§ 1, décision 3 ; § 2.2 ; § 5) et CURRENT_TASK reprennent ce choix : avant, pendant et après le jour J, la liste reste ouverte à l'entreprise participante tant que l'événement reste courant.

Le plan ne comporte plus d'état `finished` ni de fermeture fondée sur `Event::isFinished()`. Le § 4 prévoit explicitement « terminé mais encore courant → `open` ». Les contrôles d'inscription de l'entreprise, d'inscription non retirée des apprenants et de comptes actifs continuent de s'appliquer après le jour J.

La désignation de B ferme l'accès à la liste de l'ancien courant A ; elle peut ouvrir celle de B si l'entreprise participe à B. Les deux cas sont prévus au § 4. Aucun événement courant, ou absence de participation au nouveau courant, donne `not_participating`, sans retour aux anciennes éditions.

L'extension ne concerne que les informations de liste prévues, dont le booléen `has_cv`. Aucun accès à une fiche, aucun lien ni contenu CV n'est ajouté. La portée après le jour J pour la fiche et le CV est explicitement laissée à la décision T-24, y compris dans la ligne DECISIONS. Mon avis antérieur favorable à une liste fermée est ainsi remplacé par le choix désormais tranché du responsable technique ; ce choix n'est pas un défaut à corriger.

Les deux questions de la première revue sont résolues : décision 3 tranchée et enregistrée ; référentiels inactifs inclus selon la décision 8.

## Nouveaux constats

Aucun nouveau défaut évident relevé dans ce périmètre limité. Aucun constat supplémentaire de gravité Bloquant, Majeur ou Mineur à reporter.

La mise en œuvre devra encore démontrer les garanties annoncées, notamment les réponses tardives au changement d'événement, l'absence de N+1 après sérialisation et les contrôles serveur. Ce sont les vérifications prévues au plan, pas des bugs confirmés ni des réserves métier nouvelles.

## Validation et limites

Vérifications locales : lectures croisées des documents, diff de DECISIONS, contrôle de la branche et de la base, recherche des anciens états et des ajouts attendus. Aucun code T-23 ni test T-23 exécuté pendant cette contre-revue du plan ; aucune mesure de performance ou recette navigateur réalisée.

Référence de départ **communiquée dans PROGRESS, non rejouée ici** : frontend lint, **161 tests** et build réussis ; backend complet **643 tests réussis, 3 472 assertions**, code de sortie 0. L'entrée d'outillage du 30/11 communique la suite complète en 12 min 21, avec 617 tests pour la suite rapide et 26 pour le groupe lent. Ces résultats ne valident pas la future implémentation T-23.

Le plan conserve les contrôles après développement : tests nouveaux, non-régression CME, suite rapide puis complète seule, contrôles frontend et recette à 375 px. Le test de charge reste en T-51.

## Verdict

**Plan validé.** Les quatre constats et les remarques sont intégrés ; les deux décisions en attente sont tranchées et cohérentes entre les documents. Aucune correction supplémentaire du plan demandée dans cette contre-revue. Ce verdict ne constitue pas une approbation du code ni une autorisation de fusion.
