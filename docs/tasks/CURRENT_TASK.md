# Tâche courante – T-47 (JD-48) : apprenant, page « Entreprises » — vue Cartes par défaut

Branche : `feature/T-47-entreprises-cartes` (base `develop`, `9666337`).

Pas de `US-XXX.md` : ce fichier sert de référence. Demande du responsable technique le 01/12 (amélioration du front-end), ticket JD-48 dans le sprint S3 ; aperçu présenté et validé le 02/12.

## Références

- CDC V2 : APP-00, APP-01 ; DECISIONS du 01/12 (T-40 : informations disponibles seulement ; T-45 : suggestions).
- Maquettes `apprenant-01-ma-journee`, `apprenant-02-entreprises` ; vue Cartes côté entreprise (T-24) pour la bascule.

## Périmètre

- Page « Entreprises » : deux présentations, **Cartes (par défaut)** et **Liste** ; bascule Cartes / Liste **sur ordinateur seulement** (sur mobile : toujours les cartes) ; dernier choix mémorisé sur l'appareil.
- Carte (aperçu validé) : initiales sur fond de couleur propre à l'entreprise, nom, secteur en pastille (« Secteur non renseigné » sinon), **emplacement en grand** (Étage / Table, « Emplacement à venir » sinon) ; entreprise suggérée : bandeau et bordure rouges, badge « Suggérée pour vous », raison.
- Liste : lignes compactes (initiales, nom, badge « Suggérée », secteur, emplacement à droite).
- « Ma journée » : les 3 entreprises du résumé utilisent la même carte.
- Inchangés : données, ordre, recherche, filtres, adresse, états d'erreur (T-40).

## Points tranchés le 02/12

1. Aperçu validé tel quel.
2. Bascule sur ordinateur seulement.
3. Mêmes cartes dans « Ma journée ».
4. Code démarré sans revue du plan (tâche d'interface) ; revue Codex du code comme d'habitude.

## Contrôles locaux

- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
- Backend : non modifié.
