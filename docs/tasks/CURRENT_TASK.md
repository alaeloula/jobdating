# Tâche courante – T-69 : conventions, une simple case à cocher

Branche : `feature/T-69-conventions-case` (base `develop`, `84fed9d`). Issue Jira : **JD-56**.

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer).

**État : fiche validée le 30/12/2026, sans attendre la Direction. Code et tests écrits ; revue et 2 contre-revues de Codex traitées (E-42 à E-44 notés) ; suite backend et E2E passés, PR ouverte.**

## Demande

Retour des CME, rapporté par l'utilisateur le 30/12/2026 : pour les conventions, ils veulent seulement **une case à cocher à côté de chaque entreprise**. Place choisie par l'utilisateur : la **page « Conventions »**.

## Références

- DECISIONS 16/12 et 21/12 (T-66) : écran avec entreprise, date de signature et remarque. **Cette tâche les remplace en partie.**
- Fonction absente du CDC et de la présentation : aucune contradiction avec eux.
- Code actuel : `frontend/src/agreements/`, `frontend/src/pages/AgreementsPage.tsx`, `backend/app/Services/Agreements/PartnershipAgreementService.php`.

## Résultat attendu

**Écran**
- La page « Conventions » liste **toutes les entreprises participantes** de l'événement courant, par ordre alphabétique, avec une case « Convention signée » devant chaque nom.
- Cocher enregistre tout de suite. La ligne affiche alors qui a coché et quand (« CME Démo, à 10:12 »).
- Décocher demande une confirmation avec le nom de l'entreprise.
- Le total « 2 signées sur 5 entreprises » et la recherche par nom restent.
- Le formulaire disparaît : plus de date de signature ni de remarque, plus de bouton « Corriger ».
- Événement archivé ou non courant : cases visibles, non modifiables.

**Règles**
- Droits inchangés : administrateur, CME et Direction cochent et décochent ; jamais l'entreprise ni l'apprenant. Contrôle côté serveur.
- Deux personnes cochent la même entreprise : une seule convention, et l'écran montre qui a coché en premier, sans message d'erreur.
- Convention déjà décochée par quelqu'un d'autre : la case se vide, sans erreur.
- Décocher ne doit jamais effacer une convention recochée entre-temps par quelqu'un d'autre.
- Enregistrement impossible (réseau, serveur) : la case revient à son état réel, avec un message qui nomme l'entreprise.
- Une entreprise retirée de l'événement garde sa convention et reste dans la liste, avec la mention « Retirée de l'événement ».
- Journal d'audit : ajout et suppression, comme aujourd'hui.

## Points validés le 30/12/2026

1. **Date** : l'application garde seulement le moment où la case est cochée. Une convention signée le jour J mais cochée le lendemain porte donc la date du lendemain.
2. **Remarques et dates déjà saisies** : plus affichées, mais gardées dans la base. Aucune migration, aucune donnée supprimée. Sur la recette, ce sont des données fictives.
3. **Confirmation** pour décocher seulement, pas pour cocher.
4. **Accord de la Direction** : non attendu, choix de l'utilisateur. La Direction utilise cette page : l'informer.

## Texte ajouté à DECISIONS

> **30/12/2026 — Conventions : une case à cocher (T-69).** La page « Conventions » liste les entreprises participantes avec une case « Convention signée ». Cocher enregistre l'auteur et l'heure ; décocher demande une confirmation. Plus de date de signature ni de remarque à saisir. Droits inchangés (administrateur, CME, Direction). Remplace la saisie de la date et de la remarque (16/12 et 21/12). Source : retour des CME du 30/12/2026.

## Plan

1. **Serveur** : l'ajout ne demande plus que l'événement et l'entreprise ; date du jour (heure du Maroc) mise par le serveur ; ajout déjà fait reconnu ; route de correction retirée ; suppression par l'identifiant de la convention affichée. **Écart avec le plan initial** : le contrôle de version est retiré, car plus rien ne se corrige ; une convention recochée a un nouvel identifiant et n'est donc jamais effacée par une ancienne page.
2. **Écran** : liste à cases ; retrait du formulaire, des brouillons et de leurs tests devenus inutiles.
3. **Tests** : droits des cinq rôles, double clic, deux personnes en même temps, coche et décoche croisées, panne réseau, événement archivé, entreprise retirée, réponse tardive après un changement d'événement ; défauts volontaires.
4. **Navigateur**, données fictives, à 375, 820 et 1 280 px : grande zone à toucher sur téléphone, clavier, aucun débordement.
5. Revue Codex, suite backend complète, E2E avec accord, puis commit et PR sur demande.

## Critères d'acceptation

- Une CME coche une entreprise en un seul geste, sur téléphone comme sur ordinateur ; après rechargement, la case est toujours cochée.
- Le total change tout de suite et correspond à la liste relue.
- Un compte entreprise ou apprenant reçoit un refus du serveur.
- Aucune autre page ne change ; aucune convention existante n'est perdue.

## Conséquence

E-22 (focus du formulaire des conventions) a disparu avec le formulaire : fermée dans `ERREURS_A_CORRIGER.md`.

## Hors périmètre

Case dans la page « Entreprises » ; statistiques et export des conventions ; document signé à joindre ; autres retours des CME (tickets suivants, après l'accord de la Direction) ; T-68.
