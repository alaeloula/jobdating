# Tâche courante – T-70 : conventions, filtre Signées / Non signées

Branche : `feature/T-70-filtre-conventions` (base `develop`, `d76498f`). Issue Jira : **JD-57**.

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer).

**État : fiche validée le 31/12/2026. Code et tests écrits ; revue Codex traitée (constats 1 à 3 corrigés, 4 noté dans E-45) ; contre-revue traitée (cas rare noté E-47, code inchangé) ; E2E passé ; PR ouverte.**

## Demande

Utilisateur, 31/12/2026, après l'installation de T-69 sur la recette : environ **50 entreprises** sont attendues, un filtre « signées / pas signées » serait très utile sur la page « Conventions ».

## Références

- DECISIONS 30/12 (T-69) : une case à cocher par entreprise ; 21/12 (T-66) : recherche simple par nom dans la liste affichée. **Cette tâche les complète, sans rien remplacer.**
- Fonction absente du CDC et de la présentation : aucune contradiction avec eux.
- Code actuel : `frontend/src/agreements/AgreementList.tsx`, `frontend/src/agreements/api.ts`, `frontend/src/pages/AgreementsPage.tsx`.

## Résultat attendu

**Écran**
- Sous la recherche, trois boutons : **Toutes · Non signées · Signées**, chacun avec son nombre. « Toutes » à l'ouverture de la page.
- Les nombres et la barre de progression comptent **toute la liste**, quels que soient le filtre et la recherche. Ils changent dès le clic sur une case.
- La recherche et le filtre s'appliquent ensemble.
- Même aspect que les boutons de la page « Alertes » ; faciles à toucher sur téléphone.
- Messages quand la liste est vide : « Toutes les conventions sont signées. », « Aucune convention signée pour le moment. », ou « Aucune entreprise ne correspond à « … » » avec le filtre choisi.

**Règles**
- Une entreprise que **je** coche ou décoche reste à sa place, avec son nouvel état, jusqu'à ce que je change de filtre ou de recherche, ou que je clique à nouveau sur le filtre choisi. La liste ne bouge donc pas sous la souris et une erreur se corrige sur place. Elle n'est plus gardée si son enregistrement est refusé ou si quelqu'un d'autre la change ensuite (revue T-70).
- Une entreprise cochée ou décochée **par quelqu'un d'autre** change de liste à l'actualisation automatique : « Non signées » montre ce qui reste vraiment à faire.
- Enregistrement refusé ou non confirmé : le message reste visible, sur la ligne ou au-dessus de la liste si la ligne n'est pas affichée (comme aujourd'hui).
- Changer de filtre ferme une demande « Décocher ? » ouverte, comme la recherche, pour ne pas bloquer l'actualisation.
- « Retirée de l'événement » : l'entreprise compte dans « Signées », comme dans le total actuel ; décochée, elle quitte la liste.
- Événement en lecture seule : le filtre fonctionne, les cases restent bloquées.
- Droits inchangés : administrateur, CME et Direction.

## Points validés le 31/12/2026

1. **La ligne que je viens de cocher reste visible** jusqu'au changement de filtre ou de recherche (essayé dans l'aperçu du 31/12).
2. **La ligne cochée par quelqu'un d'autre** quitte « Non signées » à l'actualisation automatique.
3. **Le filtre n'est pas gardé** : quitter la page puis revenir affiche « Toutes ».
4. **Accord de la Direction** : non attendu, car aucune règle ni aucun droit ne change.

## Texte ajouté à DECISIONS

> **31/12/2026 — Conventions : filtre Toutes / Non signées / Signées (T-70).** Chaque bouton affiche son nombre, sur toute la liste. Une entreprise que l'on vient de cocher ou décocher reste affichée jusqu'au changement de filtre ou de recherche. Droits inchangés. Complète la recherche par nom (21/12) et la case à cocher (30/12). Source : demande de l'utilisateur du 31/12/2026.

## Plan

1. **Écran seulement** : aucun changement du serveur, de la base ni des droits ; aucune dépendance. Le navigateur reçoit déjà toutes les entreprises.
2. **Code** : calcul du filtre et des nombres dans `api.ts`, boutons et lignes gardées dans `AgreementList.tsx`. Les nombres et la barre de progression utilisent le même calcul.
3. **Tests** : nombres, filtre avec recherche, ligne gardée après coche et décoche, changement fait par quelqu'un d'autre, refus et réponse perdue, messages de liste vide, confirmation fermée, entreprise retirée, lecture seule, clavier et lecteur d'écran ; défauts volontaires.
4. **Navigateur**, 50 entreprises fictives, à 375, 820 et 1 280 px.
5. Revue Codex, suite frontend complète, E2E avec accord, puis commit et PR sur demande. La suite backend complète passe dans la CI de la PR.

## Critères d'acceptation

- Avec 50 entreprises, un clic montre seulement celles qui n'ont pas signé.
- Non signées + Signées = Toutes, à tout moment.
- Après une coche dans « Non signées », la ligne reste à sa place ; après un clic sur un filtre, chaque entreprise est dans la bonne liste.
- La case à cocher, la confirmation et les messages d'erreur de T-69 fonctionnent comme avant.

## Hors périmètre

Filtre gardé en mémoire ou dans l'adresse ; tri ; export et statistiques des conventions ; autres retours des CME (T-71 et suivants, après l'accord de la Direction) ; T-68.
