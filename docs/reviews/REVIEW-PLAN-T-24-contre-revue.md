# Contre-revue du plan T-24 — Fiche apprenant côté entreprise

Date : 30/11/2026. Branche : `feature/T-24-fiche-apprenant-entreprise`. Plan examiné : **v1.1**. Base : `develop`, commit `0f0295c`, également HEAD. Documents non commités.

## Périmètre

Contre-revue limitée des quatre constats, des compléments de validation et des deux questions de `REVIEW-PLAN-T-24.md`, avant implémentation. Lecture croisée du plan v1.1, de CURRENT_TASK, des décisions du 30/11 et du code de référence T-21/T-23 ; AGENTS.md et CLAUDE.md appliqués.

Les décisions 1 à 6 sont prises en compte sans remise en cause. Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier, aucune interrogation de `jobdating`. Exclusions respectées.

## Constats rejoués

« Corrigé » signifie ici **corrigé dans le plan**, sans certification d'une implémentation ou de tests T-24 encore à écrire.

| Constat initial | État | Éléments vérifiés dans le plan v1.1 |
|---|---|---|
| 1 — Majeur : arbitrage des deux couches modales | **Corrigé** | § 3.3 : pile partagée dans `modalLayers.ts`, inscription/retrait des couches, seule la couche supérieure traite Échap et retient le focus. La fiche suspend ses gestionnaires pendant le plein écran ; restauration des modifications d'`inert`, retour du focus en deux étapes et nettoyage au démontage explicités. § 4 : vrai `CvViewer`, pdf.js/octet simulés, premier puis second Échap, Tab/Maj+Tab et démontage. Le problème n'est plus confié au seul attribut `inert`. |
| 2 — Mineur : conservation de l'état au retour mobile | **Corrigé** | § 3.4 : recherche, filtres et page dans l'URL ; conservation au retour et au rechargement ; arrivée directe sans historique avec destination de repli. Une seule présentation montée, choisie au clic ; pas de seconde fiche au redimensionnement. Retour en page 1 au changement de courant maintenu. § 4 : scénario recherche + filtres + page 2 → fiche → retour, et arrivée directe. |
| 3 — Mineur : identité de la visionneuse | **Corrigé** | § 3.1 et § 3.5 : `owner` primitif `event:${id}`, clé de montage `${id}:${cv.version}`, abandon de l'ancienne instance au changement d'identité. `onOutdated` relit fiche et liste ; aucun renouvellement en boucle d'un 404 de périmètre. § 4 : absence de nouveau chargement à version constante, remontage au remplacement et non-régression des usages existants. |
| 4 — Mineur : projections liste et fiche | **Corrigé** | § 2.4 : `CompanyLearnerResource` de liste inchangée ; `CompanyLearnerSheetResource` distincte, composition explicite sans `has_cv`, avec compétences et seules métadonnées CV prévues. Relations de fiche chargées en groupe ; compétences actives triées par libellé puis identifiant. § 4 : clés exactes de fiche, clés et nombre de requêtes de liste inchangés. |

Les quatre constats initiaux sont traités ; aucun report dans `docs/ERREURS_A_CORRIGER.md` n'est nécessaire à leur sujet.

## Décisions et compléments de validation

**Décision 5 confirmée et intégrée** au § 1, au § 2.3 et dans CURRENT_TASK : même 404 générique pour inexistant/hors périmètre ; autorisation avant `no_cv` ; 401/403 globaux conservés. Les tests prévoient aussi le hors périmètre avec ou sans CV : la présence du document ne doit pas distinguer les réponses.

**Décision 6 confirmée et intégrée** au § 1 et au § 2.5 : identifiant et instantané du nom de l'entreprise déduits du compte, dans la même ligne d'audit ; aucune ligne à l'émission du lien. Les tests distinguent aperçu et téléchargement et vérifient utilisateur, entreprise, apprenant, version et date. L'ordre lecture/journal/envoi et le refus d'envoyer si le journal échoue restent explicites au § 2.3.

Les autres compléments de la première revue sont repris :

- § 2.1 et § 4 : périmètre partagé, liste inchangée, entreprise sans fiche → 403, absence de courant/non-participation, apprenant actif et non retiré. `includes` est défini comme booléen d'autorisation sans exception.
- § 4 : après émission du lien, désactivation/suppression/retrait de l'apprenant, retrait de l'entreprise, changement de courant, retrait de `cv.view`, désactivation du lecteur ou expiration de session → refus sans ligne de consultation. Les protections de compte signé et de version sont conservées.
- § 4 : fichier illisible → 503 sans ligne ; panne du journal → pas d'envoi ; comportement du personnel inchangé.
- § 3.6 et § 4 : 401 nettoie les couches ; 404 pendant une relecture ne laisse pas une fiche en cache présentée comme disponible. La relecture de liste apporte l'état « non participante », sans inventer un état distinct dans la réponse de fiche.

Les deux nouvelles décisions métier enregistrées dans DECISIONS restent cohérentes avec le plan et CURRENT_TASK : fiche/CV après le jour J tant que l'événement reste courant, compétences actives visibles. Les anciennes mentions « à ajouter à DECISIONS » de CURRENT_TASK ont été corrigées. Les deux questions de la première revue sont résolues.

## Effets sur l'existant

- **Visionneuse partagée :** le § 3.3 prévoit le fonctionnement de la pile lorsqu'une visionneuse est seule ; le § 4 exige les tests existants du personnel et de « Mon CV ». Le passage à un propriétaire entreprise primitif évite de modifier la stabilité des identités existantes. Le plan identifie expressément ce risque de non-régression au § 5.
- **Liste T-23 :** le déplacement de l'état dans l'URL est identifié au § 5 et accompagné de l'adaptation de ses tests. Le contrat serveur, les filtres et le retour en page 1 au changement d'événement sont conservés ; la séparation des ressources protège les clés et le nombre de requêtes. Les corrections récentes de pagination et de relecture restent à préserver par cette suite existante lors du développement.
- **Accessibilité :** les tests avec le vrai composant complètent désormais les tests isolés et la recette navigateur ; ils couvrent l'interaction qui manquait. L'exécution future devra démontrer ces garanties, notamment le nettoyage et le focus, sans considérer la seule existence de la pile comme une preuve.

## Nouveaux constats

Aucun nouveau défaut évident relevé dans le périmètre limité de cette contre-revue. Aucun constat supplémentaire de gravité Bloquant, Majeur ou Mineur à reporter.

Les adaptations de la pile et de l'état URL sont des travaux de mise en œuvre explicitement prévus et testés dans le plan ; aucun bug de leur implémentation encore inexistante n'est affirmé.

## Validation et limites

Vérifications locales : lectures croisées, diff de DECISIONS, contrôle de branche/base et comparaison des contrats proposés avec le code de référence. **Aucun test T-24 exécuté : il s'agit d'une contre-revue du plan avant le code.** Aucun test de charge ni recette navigateur réelle effectué.

Référence de départ **communiquée dans PROGRESS, non rejouée ici** : backend complet **665 tests réussis, 3 575 assertions**, code de sortie 0 ; derniers contrôles frontend, lint, **173 tests** et build réussis. Ces résultats concernent l'existant et ne certifient pas les futures modifications T-24.

Le plan conserve les contrôles après développement : tests fiche, consultation et liste, tests frontend intégrant le vrai `CvViewer`, non-régression personnel/« Mon CV », recette ordinateur et 375 px, puis contrôles complets ; une seule suite backend à la fois. Mesure de charge en T-51.

## Verdict

**Plan validé.** Les quatre constats et les compléments de validation sont intégrés ; les décisions 5 et 6 sont confirmées et cohérentes entre les documents. Aucune correction supplémentaire du plan demandée dans cette contre-revue. Ce verdict ne vaut pas approbation du code ni autorisation de fusion.
