# Tâche courante – T-40 (JD-32) : espace apprenant — « Ma journée », entreprises présentes, état du CV

Branche : `feature/T-40-espace-apprenant` (base `develop`, `921d105`).

Pas de `US-XXX.md` pour cette tâche : ce fichier sert de référence (processus du 14/11). Ticket déplacé dans le sprint S3 le 01/12 ; « Mes passages » (APP-02) séparé dans **JD-46** (T-40b, après T-30).

## Références

- CDC V2 : **APP-00** (« Ma journée » : événement, programme, entreprises avec emplacement et lien vers la liste complète, état du CV « CV disponible » / « CV manquant : contactez l'équipe CME »), **APP-01** (entreprises présentes, recherche, filtre par secteur), **APP-03** (état du CV).
- DECISIONS : 23/11 (événement courant seulement), 01/12 (suggestions T-45 ; programme T-15 ; **page « Entreprises » et « Ma journée » (T-40)**).
- Maquettes : `apprenant-01-ma-journee.png`, `apprenant-02-entreprises.png`.
- Code existant : `GET /me/learner-event` (événement, entreprises avec secteur, emplacement, suggestion ; programme), `GET /me/cv` (T-21), `LearnerDayPage`, `MyCvPage`.

## Périmètre

- **Page « Entreprises »** (nouvel onglet du menu apprenant) : liste complète des entreprises présentes de l'événement courant, suggérées d'abord (badge et raison, T-45) ; recherche par nom ; filtres **secteur** et **étage** ; nom, initiales, secteur (s'il est renseigné), emplacement.
- **« Ma journée »** (ordre de la maquette) : événement ; état du CV (« CV disponible pour les entreprises · ajouté le … » ou « CV manquant : contactez l'équipe CME ») ; programme ; **3 premières entreprises** (suggérées d'abord) et « Tout voir (N) ».

## Hors périmètre

- Description et site web des entreprises (non fournis par l'import) — DECISIONS du 01/12.
- « Mes passages » et « Rencontrée / Pas encore rencontrée » : JD-46, après T-30.

## Points tranchés le 01/12

1. Rencontrée / Pas encore rencontrée : plus tard avec JD-46.
2. Filtres : nom, secteur et étage.
3. Seulement les informations disponibles (nom, secteur, emplacement, suggestion) : pas de fenêtre de détail.
4. Résumé dans « Ma journée » : les 3 premières (suggérées d'abord) + « Tout voir (N) ».

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
