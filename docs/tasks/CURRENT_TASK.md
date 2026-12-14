# Tâche courante – T-61 (JD-41) : exports CSV et Excel, journal des exports

Branche : `feature/T-61-export` (base `develop`, `774cb82`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint **S5 – Statistiques, exports et suivi** (08 → 13/12). Suit T-60 (service de statistiques unique, fusionné le 08/12).

## Références

- CDC V2 : **5.7** STAT-05 (CSV et Excel, RG-EXP-01 à 06), **5.8** (droits : exports administrateur et CME ; entreprise : ses données ; apprenant : aucun), **ENT-09** (export de l'entreprise depuis « Mes passages »), **TRA-02** (journal des exports : auteur, type, format, filtres, nombre de lignes, date), 11.5 (comparaison automatique écran / export pour chaque vue et chaque format), PC-43 (modèle Excel de la CME), PC-32 (pas de PDF).
- ARCHITECTURE : 7.2 (`StatsFilters` → `StatsService` → JSON pour l'écran ou flux OpenSpout pour l'export), table `export_logs`, limitation de débit des exports.
- DECISIONS : 16/11 (bouton « Exporter » du journal d'audit `admin-13` reporté à T-61), 07/12 (T-33 « Mes passages »), 07/12 (T-34 : l'export ENT-09 sera ajouté au scénario de bout en bout), 07/12 et 08/12 (T-60, décisions 11 et 14 : vue croisée apprenant × entreprise calculée par `cross()`, « Done » dans chaque case rencontrée, un onglet par campus).
- Code : `StatsService` (`overview`, `byCompany`, `byLearner()->all()`, `cross()`, `passages()`), `CompanyPassageList` (T-33), `AuditLogController` (T-06), import Excel / CSV existant avec **OpenSpout** (déjà installé : aucune dépendance à ajouter).

## Ce que dit la référence

- **Même calcul que l'écran, mêmes filtres** ; une vue paginée est exportée **en entier** (RG-EXP-01).
- Le fichier indique **les filtres, la date et l'heure, l'auteur** (RG-EXP-02) ; droits identiques à l'écran (RG-EXP-03).
- **Téléchargé directement, jamais conservé sur le serveur** (RG-EXP-04) : génération en flux.
- Valeurs commençant par `=`, `+`, `-`, `@` **neutralisées** (RG-EXP-05).
- **Chaque export journalisé** (RG-EXP-06, TRA-02).
- CSV : une ligne par passage (détail) ou par entité (vue agrégée), UTF-8 lisible par Excel. Excel : modèle de la CME (PC-43), à défaut onglets « Filtres appliqués », « Indicateurs », « Détail ».
- Entreprise (ENT-09) : ses seules données, depuis « Mes passages » filtré ; jamais envoyé par e-mail.

## Points à trancher (proposés le 08/12)

1. **Modèle Excel (PC-43)** : le classeur réel de la CME ne doit pas être ouvert (données réelles). On reprend la **forme** vue sur la capture du 07/12 (sans ses données) pour la vue croisée : un onglet par campus, colonnes « Nom et prénom », « Entretiens » (nombre de passages), puis une colonne par entreprise avec « Done ». Est-ce que cela vaut validation de PC-43, ou faut-il un modèle vierge de la CME ?
2. **Contenu de l'Excel des statistiques** (un seul fichier, **exactement les filtres affichés à l'écran** : une CME qui filtre sur son campus obtient un fichier limité à ce campus — indicateurs, entreprises, apprenants, détail, et un seul onglet de vue croisée ; remarque de l'utilisateur du 08/12 : chaque campus a sa propre équipe CME, mais **chaque compte CME garde la liberté de voir tous les campus** — aucune restriction par compte, le filtre suffit) : onglets « Filtres appliqués » (filtres, date, heure, auteur), « Indicateurs » (compteurs et répartitions de la vue globale), « Par entreprise » (avec Total), « Par apprenant » (toute la sélection, raccourci compris), « Détail » (une ligne par passage : événement, date et heure, entreprise, apprenant, filière, campus, classe, statut, suite, opportunités, niveaux, points forts / à améliorer, commentaire, entretien complémentaire), puis la **vue croisée** (un onglet par campus).
3. **CSV des statistiques** : un fichier par vue (un CSV n'a qu'une feuille) — « Détail des passages », « Par entreprise », « Par apprenant » ; séparateur `;` et UTF-8 avec BOM pour Excel en français.
4. **Boutons** : page « Statistiques » → bouton **« Exporter »** (Excel complet ; CSV de l'onglet affiché) ; « Mes passages » (entreprise) → **« Exporter »** (CSV ou Excel, filtres et vue actifs, événement courant) ; « Journal d'audit » (administrateur) → **« Exporter »** (filtres actifs).
5. **Journal des exports (TRA-02)** : table `export_logs` (auteur, type, format, filtres, nombre de lignes, date). Consultation : un onglet **« Exports »** dans la page « Journal d'audit » (administrateur), avec filtres auteur / type / dates ?
6. **Neutralisation (RG-EXP-05)** : apostrophe ajoutée devant tout **texte** commençant par `=`, `+`, `-`, `@` (aussi tabulation et retour chariot) ; les nombres restent des nombres.
7. **Limitation de débit** : 10 exports par minute et par compte (au-delà : message « réessayez dans une minute »).
8. **Tests** : pour chaque vue et chaque format, comparaison automatique écran / fichier sur le jeu de référence de T-60 (CDC 11.5) ; neutralisation ; droits (entreprise limitée à ses données, apprenant et Direction refusés) ; journal ; scénario de bout en bout complété par l'export de l'entreprise (décision T-34).
