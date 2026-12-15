# Tâche courante – T-44 (JD-50) : suivi des passages par l'équipe CME

Branche : `feature/T-44-suivi-passages` (base `develop`, `dc20353`).

Pas de `US-XXX.md` : ce fichier sert de référence (processus du 14/11). Sprint **S5 – Statistiques, exports et suivi** (prévu 08 → 13/12 ; débordement sur S6). Suit T-60 (statistiques) et T-61 (exports, fusionné le 14/12).

## Références

- **Présentation fonctionnelle V3** (20/11 ; copiée le 14/12 dans `docs/reference/PRESENTATION_FONCTIONNELLE_V3.pdf`, point 1) : « Évolution 3 – Commentaires de l'équipe CME dans le suivi des passages », **maquette Figure 7** (`v3-cme-suivi-commentaires.png`, données de remplacement uniquement), règles de gestion et droits des commentaires, « Reste à préciser » (suppression définitive ou masquée).
- DECISIONS **16/11 « Suivi des passages (équipe CME) »** (remplace SUIVI-01 « Entretiens complémentaires demandés ») ; **16/11 « Rappels J+7, J+30, J+90 »** ; **20/11 « Suivi des passages : commentaires de l'équipe CME »** ; 16/11 « Évolutions V2 » (maquette validée `CmeSuiviPassages`) ; 14/12 « Exports (T-61) » (outillage d'export commun, journal des exports).
- CDC V2 : **5.5** « Suivi des passages » (une ligne par passage, évaluation résumée, auteur de la saisie, indicateur de modification, filtrable et exportable) ; 5.6 (filtres combinables, RG-FIL-01 à 06) ; 5.7 (RG-EXP-01 à 06) ; TRA-01 (journal) ; matrice des droits (Direction en lecture seule ; jamais l'entreprise ni l'apprenant).
- Code existant : `passages`, `evaluations` (suite, opportunités, `followup_requested`, `recruiter_id`), `company_recruiters`, référentiel des opportunités, `AuditLogger`, outillage d'export de T-61 (`ExportRunner`, `ExportDefinition`, `export_logs`), service de statistiques de T-60 (filtres), notifications par e-mail existantes (`app/Notifications`). Aucune permission « suivi » n'existe encore.

## Ce que disent les décisions

- **Un seul écran** liste **tous les passages** de l'événement ; il **remplace** « Passages des entreprises » dans le menu de la CME.
- **Par passage** : apprenant, entreprise, **choix du jour J** (suite envisagée de l'entreprise, lecture seule, « Non renseigné » si vide), **entretien complémentaire** (Oui avec recruteur et coordonnées ; ou « Recruteur non précisé » avec le contact de l'entreprise ; sinon Non), **statut de suivi**.
- **Détail** au clic, dans un volet : évaluation de l'entreprise (lecture seule), entretien complémentaire, statut de suivi, type final, **historique des changements**, **commentaires**.
- **Statut de suivi** : « En cours » au départ pour tout passage (rien n'est signé, même pour un apprenant retenu). La CME et l'administrateur le passent à **Concluant** (**type final obligatoire**, parmi les opportunités) ou **Abandonné**, à tout moment et dans les deux sens. Il ne modifie **jamais** l'évaluation de l'entreprise. **Passage annulé** : dans la liste, « Abandonné (annulé) » au jour J et « Abandonné » en suivi, toujours modifiable. Chaque changement est journalisé.
- **Commentaires** : CME et administrateur ajoutent des commentaires datés (auteur, date, 2 000 caractères au plus) ; correction ou suppression par **leur auteur ou un administrateur** ; chaque ajout, correction, suppression journalisé ; ils figurent dans l'export.
- **Lecture** : CME, administrateur, **Direction** ; **jamais** l'entreprise ni l'apprenant.
- **Filtres** : événement, statut de suivi, choix du jour J, entretien complémentaire, type, entreprise, filière, campus. **Compteurs** : passages, en cours, concluants, abandonnés, entretiens complémentaires demandés. **Export CSV et Excel journalisé**.
- **Maquette V3 (Figure 7)** : colonnes Apprenant (filière · campus), Entreprise, Choix du jour J, Suivi, **Commentaires CME** (nombre · début du dernier · date ; « Aucun · Ajouter ») ; filtre supplémentaire **« Avec commentaires »** ; boutons « Exporter (CSV) » et « Exporter (Excel) » ; **volet à droite** : commentaires du plus récent au plus ancien (auteur, date, « vous », « corrigé », « Corriger · Supprimer »), zone de saisie « 0 / 2 000 · jamais visible par l'entreprise ni l'apprenant ». Journal des commentaires : **auteur et date** (V3, « Traçabilité »).
- **Rappels J+7, J+30, J+90** : **bandeau groupé** dans la liste (« [n] suivis sont encore En cours ») et **notification groupée par jalon** à l'équipe CME, pour tous les passages encore « En cours » ; **commande planifiée quotidienne, avec rattrapage** si le serveur était arrêté.

## Points à trancher (proposés le 14/12, mis à jour avec la V3) — **validés le 14/12**

1. **Maquette** : trouvée dans la présentation V3 (Figure 7). Copier la V3 (`.pdf`) dans `docs/reference/` pour qu'elle fasse partie des sources du projet ? L'écran suit cette maquette, avec un aperçu visuel soumis avant tout code d'écran.
2. **Événement** : filtre à choix multiple, **événement courant par défaut** (comme « Statistiques »), et non un seul événement ?
3. **Droits** : deux nouvelles permissions — `follow_up.view` (administrateur, CME, Direction) et `follow_up.manage` (statut et commentaires : administrateur, CME). La Direction voit l'écran en **lecture seule dès T-44** (sans boutons), son espace propre restant pour T-62 ?
4. **Stockage du statut** : une ligne de suivi créée **au premier changement** (sans ligne : « En cours », ou « Abandonné » pour un passage annulé) ; **historique** dans une table dédiée (ancien et nouveau statut, type final, auteur, date), affiché dans le volet, en plus du journal d'audit ?
5. **Type final** : **un seul** type, parmi les opportunités du référentiel (actives), obligatoire pour « Concluant » et effacé si on revient à « En cours » ou « Abandonné » ?
6. **Suppression d'un commentaire** (« Reste à préciser » de la V3) : **définitive** (le texte disparaît ; le journal garde auteur et date), ou **masquée** (texte conservé en base, invisible à l'écran et dans l'export) ? Proposition : définitive, comme le laisse entendre la décision du 20/11.
7. **Rappels J+7, J+30, J+90** — **contradiction signalée** : la décision du 16/11 prévoit une « notification groupée » à l'équipe CME, mais le CDC (4.7, NOTIF-01) n'admet que des **notifications internes** (cloche et compteur), dont le module (**T-41**, sprint S6) n'existe pas encore. Proposition :
   - T-44 : jalons comptés depuis la **date de l'événement** ; **bandeau** dès le premier jalon passé, tant qu'il reste des suivis « En cours » ; **commande quotidienne** (par exemple 08:00, heure du Maroc) qui **mémorise** chaque jalon atteint par événement (rattrapage sans doublon) ;
   - T-41 : la notification interne groupée de chaque jalon mémorisé, à l'équipe CME (pas d'e-mail).
8. **Compteurs et passages annulés** : les annulés sont **dans la liste** (décision) ; le compteur « Passages » les **exclut** (même règle que les statistiques, RG-STAT-01) avec une mention « dont n annulés » ?
9. **CDC 5.5** (« auteur de la saisie », « indicateur de modification ») : la décision du 16/11 et la maquette ne les reprennent pas. Proposition : dans le volet, le recruteur ou le compte entreprise ayant saisi l'évaluation et la date de sa dernière modification ; rien de plus ?
10. **Export** : CSV et Excel avec l'outillage de T-61 (même chemin sûr, mentions, journal des exports, type `suivi_passages`), mêmes filtres que l'écran ; colonnes = liste + type final + commentaires (auteur, date, texte) ; disponible pour CME et administrateur — et la **Direction** (la décision ne le précise pas) ?
11. **Menu** : entrée « **Suivi des passages** » pour CME, administrateur et Direction. L'écran « Passages des entreprises » cité par la décision n'existe pas dans le code : rien à retirer.

Précisions de la validation du 14/12 :
- point 1 : V3 copiée dans `docs/reference/PRESENTATION_FONCTIONNELLE_V3.pdf` ;
- point 6 : suppression **définitive** ; le journal garde l'auteur et la date ;
- point 7 : T-44 sans e-mail ; la notification interne de chaque jalon mémorisé sera branchée dans T-41 ;
- point 10 : la **Direction exporte aussi** (CDC, matrice des droits « Exporter : ✅ » ; PC-09 « consultation complète (…) et export Excel ») ; elle a déjà `exports.create`.
