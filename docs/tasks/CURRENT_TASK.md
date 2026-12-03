# Tâche courante – T-48 (JD-49) : entreprise, page « Apprenants » — vue Cartes par défaut

Branche : `feature/T-48-apprenants-cartes` (base `develop`, `34f7bb7`).

Pas de `US-XXX.md` : demande du responsable technique le 01/12 (amélioration du front-end), ticket JD-49 dans le sprint S3.

## Périmètre

- Page « Apprenants » de l'entreprise (T-23 / T-24) : la vue **Cartes** devient la présentation par défaut sur ordinateur (aujourd'hui Tableau).
- Inchangés : bascule Tableau / Cartes (ordinateur seulement), mémorisation du dernier choix sur l'appareil (un « Tableau » déjà choisi reste respecté), cartes et tableau eux-mêmes, filtres, adresse, fiche.

## Contrôles locaux

- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
- Backend : non modifié.
