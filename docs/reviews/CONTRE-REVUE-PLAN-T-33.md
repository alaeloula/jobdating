# Contre-revue du plan T-33 — Tableau de bord entreprise et « Mes passages »

Date : **07/12/2026**. Plan **v1.1**. Branche vérifiée : `feature/T-33-mes-passages`. Base `develop` : `8834ac5b02a1b4bfbf078258d0c72b411b6aa8ac`. Documents non commités ; implémentation T-33 non écrite.

Contre-revue selon le prompt, AGENTS.md et CLAUDE.md, par comparaison avec la première revue, CURRENT_TASK et le code de référence. Les décisions 1 à 12 sont considérées comme validées. Les références CDC et les cinq maquettes consultées à la première revue restent applicables ; aucune nouvelle recette visuelle n'est alléguée.

## Suivi des trois constats et des trois questions

| Point de la première revue | État | Réponse du plan v1.1 |
| --- | --- | --- |
| Constat 1 : rang stable avant filtres et limite | **Corrigé dans le plan** | Décision 10 ; § 2.1 : fenêtre sur les rencontres non annulées de l'entreprise et de l'événement, puis restrictions externes. § 2.3 : second passage seul après filtre, premier hors des cinq derniers, égalité des heures et comparaison au détail. |
| Constat 2 : accès au profil sur téléphone | **Corrigé dans le plan** | Décision 11 et § 3.4 : bouton Mon compte dans l'en-tête vers `/profil`, avec trois onglets conservés. § 3.5 : navigation réelle à 375 px, nom accessible et focus. |
| Constat 3 : dernier passage de la vue groupée | **Corrigé / suggestion prise en compte** | Décision 4 et § 2.1 : regroupement après filtres et onglet ; nombre et dernier passage correspondants. § 2.3 : ancien À évaluer et récent Évalué, puis deux suites différentes. |
| Question 1 : recherche et compteur Retenu | **Répondue** | Décisions 3 et 5 validées : pas de recherche supplémentaire, trois compteurs ; écart au compteur de la maquette ordinateur explicitement destiné à DECISIONS. Avis favorable maintenu. |
| Question 2 : lien de la vue groupée vers le passage à compléter | **Répondue** | Décision 4 : l'onglet À évaluer ouvre le dernier passage correspondant, même si une rencontre évaluée plus récente existe. |
| Question 3 : contexte événement et distinction avant/après | **Répondue sur le contrat** | Décision 12 et § 2.1–2.2 : événement identifié, emplacement et phase serveur dans liste/résumé ; § 3.3 : affichages commandés par la phase. Le cas de réponses de contextes différents mérite le test complémentaire ci-dessous. |

## Nouveau constat

### 1. Suggestion — Ajouter un scénario de changement d'événement courant entre les réponses du tableau de bord

**Plan :** décision 12 ; § 3.1, § 3.3 et tests § 3.5. **Référence existante :** `frontend/src/pages/CompanyHomePage.tsx`, qui charge déjà événement/emplacement/programme avec `useMyCompanyEvent`.

**Point restant :** le nouveau résumé apporte son propre `event.id`, tandis que le tableau de bord conserve le chargement existant. Les tests prévus couvrent les anciens filtres et les erreurs, mais pas explicitement deux réponses portant sur des événements courants différents. Avoir l'identifiant dans le contrat permet de traiter ce cas ; le plan n'en décrit pas encore l'affichage.

**Scénario à tester :** le résumé A est en cache ou sa réponse est retardée ; l'administration désigne B comme événement courant, puis le contexte existant renvoie B avant le rafraîchissement du résumé. Vérifier que compteurs, derniers passages et carte de phase de A ne sont pas présentés comme ceux de B. Variante : l'entreprise ne participe pas à B et la réponse du résumé A arrive ensuite.

**Impact possible :** mélange temporaire de contextes et d'actions sur des passages devenus inaccessibles. Ce n'est ni un défaut T-33 reproduit, ni une fuite entre entreprises démontrée : le code n'existe pas encore.

**Proposition minimale :** choisir un contexte commun pour chaque ensemble affiché, ou vérifier l'égalité des identifiants et masquer les sections incompatibles pendant la vérification. Ne pas transformer une incertitude de contexte en zéro passage. Ajouter un test de réponse retardée et de non-participation après changement, sans imposer de scrutation périodique ni de nouvelle route.

**Fréquence / report :** changement peu fréquent pendant une session, mais pertinent pour les composants partagés à venir. Complément de couverture recommandé dans T-33 ; ne nécessite pas de nouvelle décision métier et ne bloque pas la réalisation du plan.

## Points vérifiés sans remarque

- **Fenêtre et rang :** la sous-requête avec `ROW_NUMBER()` est réalisable sur MySQL 8. En contraignant d'abord entreprise, événement et non-annulation, la partition par `learner_id` suffit ; une requête externe applique ensuite suite, filière, campus, statut et limite. Le comptage de `CompanyMeetings::number` utilise le même ordre chronologique avec départage par identifiant. Ne pas joindre les opportunités avant la fenêtre d'une façon qui duplique les passages. Aucun SQL n'a été exécuté pour cette vérification de faisabilité.
- **Budget :** le rang n'exige plus d'appel par ligne. Le chargement groupé et les agrégats permettent un nombre constant de requêtes pour les deux vues et le résumé. Les tests 1/30 passages, avec plusieurs opportunités, sont étendus aux trois chemins ; ils vérifieront le budget réel lors de l'implémentation.
- **Vue groupée et compteurs :** les lignes regroupées suivent les filtres et l'onglet ; les compteurs/totaux d'onglets excluent l'onglet actif conformément au choix explicite. Ce sont des portées différentes, maintenant documentées. `learners` est un compte distinct : un même apprenant présent dans les deux statuts ne doit pas être compté deux fois dans le total global. Ne pas additionner les nombres d'apprenants des onglets pour obtenir ce total.
- **Phase :** à partir d'une même heure serveur convertie en `Africa/Casablanca`, comparer sa date civile à celle de l'événement : antérieure → `before`, égale → `day`, postérieure → `after`. À minuit local suivant le jour J, la phase devient `after` et `isOpen` devient faux. Conserver `can_write` calculé par `PassageService::isOpen`, qui vérifie aussi courant et non archivé ; la phase décrit le calendrier, pas à elle seule une autorisation. Un événement archivé ne peut pas être courant selon la décision du 23/11.
- **Tests temporels :** la couverture avant/jour/après est prévue. Utiliser la même valeur temporelle pour phase et `can_write` d'une réponse, et exercer les bornes 23:59:59 / 00:00:00 en heure du Maroc. Aucun calcul côté navigateur n'est nécessaire pour décider si le bandeau ou la carte après événement doit apparaître.
- **Contexte :** nom/date/lieu/emplacement ne sont plus des données manquantes dans le contrat. Pour `not_participating`, conserver des champs de contexte cohérents avec l'absence de participation, sans exposer une ancienne liste. Le résumé global reste sans filtres ; les compteurs filtrés ne sont pas tenus de lui être numériquement égaux.
- **Invalidations :** § 3.1 distingue désormais le raccordement de `onSaved` et celui d'`invalidateAfterPassage`. Les tests couvrent démarrage, Terminer, Annuler et sauvegarde acceptée. Conserver le carnet et la mise à jour du passage en cache de T-32 ; l'invalidation des nouvelles listes ne doit pas devenir une synchronisation passive non protégée de la grille.
- **Erreurs :** résumé inconnu/en échec distinct de zéro, pastille et bandeau masqués, erreur explicite dans l'accueil ; événement/programme existants préservés. Le plan prévoit maintenant écriture réussie puis échec de rafraîchissement, Réessayer et réponse d'ancien filtre ignorée. La clé de requête doit inclure tous les filtres et la vue pour que cette isolation soit effective.
- **Navigation et mobile :** accès Mon compte défini sans quatrième onglet ; destinations Compléter/Modifier/Voir inchangées ; chemins de retour autorisés et requête conservée. Les ouvertures depuis l'accueil devront choisir une adresse de retour acceptée, comme prévu, plutôt que perdre silencieusement le contexte.
- **Périmètre et confidentialité :** rôle, permission existante, événement courant et participation restent contrôlés côté serveur ; annulés exclus ; ressource dédiée sans CV/commentaires/contacts. `/summary` précède le détail qui garde sa contrainte numérique. La décision du 30/11 maintient la consultation après le jour J tant que l'événement reste courant.

## Questions éventuelles

Aucune décision métier supplémentaire demandée : les trois questions précédentes ont reçu une réponse. Le test de changement de contexte proposé ci-dessus complète l'application de la décision 12.

## Contrôles locaux et limites

`npx vitest run src/companies`, dans `frontend` : **130 tests réussis, 6 fichiers, 24,79 s, code 0**. Il s'agit du socle existant ; ces résultats ne valident pas une implémentation T-33 encore absente. Branche et SHA de base vérifiés.

Aucun test backend, lint ou build exécuté pour cette contre-revue documentaire. Aucun SQL exécuté, aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation ni migration de `jobdating`. Aucun fichier source ou test modifié, aucun commit ni push. Seul livrable : ce rapport.

## Verdict

**Plan validé.** Les deux mineurs et la suggestion précédents sont traités ; les trois questions sont closes sur les décisions validées. La fenêtre de rang, le regroupement filtré, la phase serveur et l'accès mobile sont réalisables avec le code de référence. Le test complémentaire de changement d'événement est recommandé lors de l'implémentation ; aucun nouveau point bloquant identifié.
