# Tâche courante – T-60 (JD-40) : service de statistiques unique et filtres

Branche : `feature/T-60-statistiques` (base `develop`, `2e1bc95`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint **S5 – Statistiques, exports et suivi** (08 → 13/12, replanification du 07/12 : tout avant le 25/12). Première tâche du sprint : T-61 (exports), T-44 (suivi CME) et T-62 (Direction) réutiliseront ce service.

## Références

- CDC V2 : **5.1** (RG-STAT-01 à 10 et exemple de référence), **5.2** STAT-01 (tableau de bord général), **5.3** STAT-02 (par entreprise), **5.4** STAT-03 (par apprenant), 5.5 (vue « Passages »), **5.6** STAT-04 (filtres, RG-FIL-01 à 06), 5.7 STAT-05 (exports : T-61), **5.8** (droits), 11.4 (tests des statistiques : jeu de référence, filtres seuls / par paires / combinés, bornes de dates).
- Maquettes : `stats-01-vue-globale`, `stats-02-par-entreprise`, `stats-03-par-apprenant` (menu administrateur « Statistiques »).
- DECISIONS : 16/11 et 20/11 (suivi CME = T-44), 23/11 (un événement par année scolaire ; événement courant), 03/12 (passages annulés exclus des statistiques), 07/12 (T-33 : comptage des passages de l'entreprise).
- Code : passages (T-30), évaluations et référentiels (T-31), `CompanyPassageList` (T-33, même comptage RG-STAT-01 / 02 pour une entreprise), filtres des apprenants (`LearnerFilters`).

## Ce que dit la référence

- **Un seul calcul** pour l'écran et l'export (RG-EXP-01) : le service de T-60 sera appelé tel quel par T-61.
- **Comptage** : passages non annulés ; apprenants et entreprises **distincts** ; taux d'évaluation = évalués ÷ passages ; niveaux : répartition 1 à 4, moyenne et nombre de valeurs (critère renseigné seulement) ; intéressants = au moins une évaluation « Retenu » ou « À l'étude », retenus = au moins une « Retenu », avec le nombre de passages correspondants ; un total n'est **jamais** une somme de lignes ; 0 pour un compteur vide, « — » pour une moyenne vide.
- **Filtres** (RG-FIL) : ET entre filtres, OU entre valeurs d'un même filtre ; recalcul automatique ; dans l'adresse ; résumé lisible ; « Réinitialiser » ; jamais d'élargissement du périmètre.
- **Droits** : tableau de bord, par entreprise et par apprenant : administrateur et CME (Direction : T-62) ; ni entreprise ni apprenant.

## Points à trancher (proposés le 07/12)

1. **Écran** : page **« Statistiques »** (administrateur et CME) avec trois onglets **Vue globale · Par entreprise · Par apprenant** (maquettes). Pas de bouton « Exporter » (T-61). La vue « Passages » (5.5) relève de **T-44**, qui la remplace (décision du 16/11).
2. **Filtres** : événement (choix multiple, défaut : courant), entreprise, apprenant (recherche), filière, campus, classe, suite envisagée (dont « Non renseignée »), opportunité, statut du passage (À évaluer / Évalué) — **et la période** (intervalle de dates, RG-STAT-08) ? Proposition : **sans période** (un événement dure un jour ; l'événement suffit), comme pour « Mes passages ».
3. **Vue globale** : compteurs du CDC (passages, apprenants distincts, entreprises distinctes, passages évalués, taux d'évaluation, apprenants intéressants, apprenants retenus) **avec** les rappels de la maquette (« sur N inscrits », « sur N participantes », « à évaluer ») ; répartitions : suite envisagée, opportunités, **niveaux par critère** (moyenne, répartition 1 à 4, nombre de valeurs), points forts et points à améliorer les plus cités, passages par filière et par campus ; classements : entreprises et apprenants par nombre de passages (10 premiers).
4. **Alertes (STAT-06)** : hors T-60, avec **T-42** (qui réutilisera ce service et ses seuils).
5. **Par entreprise** : tableau de la maquette (passages, apprenants distincts, retenus, à l'étude, non retenus, à évaluer) + intéressants ; **toutes les entreprises participantes**, même sans passage ; ligne **Total recalculée** ; tri par colonne. Détail d'une entreprise (historique, STAT-02) : en filtrant sur elle (Vue globale) ; la liste de ses passages arrive avec T-44.
6. **Par apprenant** : tableau de la maquette (filière, campus, passages, « retenu par N entreprises », CV) ; **tous les inscrits**, même sans passage ; raccourcis « Sans passage (n) » et « Retenus au moins une fois (n) » ; pagination (≈ 400 apprenants). **Détail d'un apprenant** (STAT-03 : entreprises rencontrées, évaluations reçues et commentaires, par entreprise) dans un **volet** au clic — proposé dans T-60.
7. **Menu** : entrée « Statistiques » pour l'administrateur et la CME.
8. **Jeu de référence versionné** (CDC 11.4) : données fictives reprenant l'exemple 5.1 + passages répétés, annulés, plusieurs événements, inscrits sans passage, évaluations incomplètes ; résultats attendus écrits à la main et comparés automatiquement.

## Hors périmètre

- Exports (T-61), alertes (T-42), suivi CME et vue « Passages » (T-44), espace Direction (T-62), statistiques de l'entreprise elle-même (déjà couvertes par T-33).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build` ; `npm run e2e` (parcours entreprise inchangé)
