# Revue du plan T-32 — Compléter, modifier, annuler un passage

Date : 04/12/2026. Plan v1.0. Branche vérifiée : `feature/T-32-modifier`. Base : `develop`, `31c7a5c5669cd39caef018d4c3fed9456b83db08`. Documents non commités.

## Références et périmètre

Lecture du plan, de CURRENT_TASK, d'AGENTS.md, de CLAUDE.md, d'ENT-06 et des règles RG-EVA-05/06/09/10, RG-PAS-07/10/12, PC-06 et PC-41 du CDC. Comparaison avec les décisions T-30/T-31 et la maquette locale `entreprise-06-modifier-evaluation.png`, effectivement consultée. Lecture des services, contrôleur et ressource d'évaluation/passage, de l'écran, du hook de sauvegarde, de la fiche et des tests existants concernés.

Il s'agit d'une revue de plan : les constats ci-dessous portent sur des omissions ou contradictions de spécification, pas sur des défauts reproduits d'une implémentation T-32 déjà livrée. Aucun code modifié.

## Avis sur les décisions

- **Décisions 1 à 5 : conservées.** La décision 1 concilie les références : ENT-05 prévoit déjà la sauvegarde automatique, la maquette 06 l'annonce explicitement, et « Enregistrer les modifications » devient la barrière de confirmation et de retour prévue par ENT-06. Elle ne doit ni refaire `finish`, ni changer l'heure de fin, ni promettre que les choix attendent ce bouton pour être persistés. Son inscription dans DECISIONS est prévue.
- **Décision 6 : avis favorable**, avec la correction du point d'entrée « À évaluer » décrite au constat 2. La lecture seule après le jour J respecte RG-PAS-12 ; l'autorisation reste déterminée côté serveur.
- **Décision 7 : avis favorable.** Après suppression d'`evaluation_locked`, les sauvegardes restent autorisées sur « Évalué ». Le verrou du passage sérialise sauvegarde et `finish`, dont le retour sans effet préserve l'heure de fin existante. Si une relecture actualise le statut affiché, le tableau des modes peut normalement faire passer l'écran en « Modifier » ; il n'est pas nécessaire de figer artificiellement le mode initial. Annulation et fermeture temporelle restent des refus distincts.

## Constats

### 1. Mineur — La sortie de finalisation doit distinguer erreur récupérable et fermeture définitive

**Plan :** § 3.1, lignes 42–43 ; tests § 3.3, ligne 54. **Code de référence :** `frontend/src/pages/CompanyInterviewPage.tsx:258`, `:269`, `:327` ; `frontend/src/companies/useEvaluationAutosave.ts:205`, `:290`.

**Problème confirmé dans le texte :** « échec → rien n'est annoncé, grille de nouveau modifiable » s'applique indistinctement à tous les échecs. Cela convient à une finalisation interrompue par un incident récupérable, mais pas à `passage_closed`, `passage_cancelled` ou 404. La réutilisation annoncée du code conserve au contraire un hook définitivement fermé pour ces réponses. Il faut également conserver la raison métier si la relecture suivante échoue : le code existant peut remplacer ce message par l'avertissement générique de relecture, puis celui de finalisation.

**Scénario à couvrir :** un commentaire part au clic sur « Enregistrer les modifications » ; le jour J se termine, ou une autre session annule le passage ; PATCH renvoie 409, puis GET renvoie 503. Aucun retour de succès ne doit survenir. La grille reste bloquée et la raison connue doit rester explicite, même si le détail actualisé n'a pas pu être obtenu. Variante récupérable : PATCH 422 suivi d'un GET en échec, puis correction et nouvelle finalisation ; ne pas annoncer que le choix refusé a été enregistré.

**Impact :** contrat d'interface ambigu et risque de message trompeur ou d'invitation à réessayer une écriture définitivement fermée. Aucun contournement de l'autorisation serveur n'est identifié. Ces enchaînements T-32 ne sont pas testés dans cette revue.

**Correction minimale :** préciser trois sorties : succès confirmé ; refus/incertitude récupérable avec message et possibilité de correction ; fermeture/hors périmètre sans réactivation des écritures. Préserver séparément le motif de fermeture et l'avertissement d'échec de relecture. Ajouter les tests 409 + GET 503, 422 + GET 503 + correction, et incident réseau + reprise dans le mode « Modifier ».

**Fréquence / report :** la combinaison avec un GET en échec est moins fréquente, mais touche une exigence explicite d'ENT-06 et le chemin commun de finalisation. À préciser dans T-32 plutôt qu'à reporter comme sans impact.

### 2. Mineur — La fiche propose encore « Compléter » après le jour J pour un passage « À évaluer »

**Plan :** décision 6, ligne 16, contre § 3.2, lignes 48–49 ; tests ligne 54.

**Problème :** la décision 6 propose les deux libellés de consultation, mais le détail applique la condition hors jour J uniquement au passage « Évalué ». Pour « À évaluer », il impose toujours « Compléter » ; « Voir le passage » n'est pas repris dans les tests.

**Scénario :** le lendemain de l'événement courant, ouvrir la fiche d'un apprenant dont le dernier passage est resté « À évaluer ». RG-PAS-12 prévoit précisément que cet état peut persister. Le lien doit ouvrir le même passage en lecture, sans suggérer une saisie autorisée.

**Impact :** libellé d'action incohérent avec le mode effectivement accessible ; aucun droit supplémentaire côté serveur.

**Correction minimale :** écrire la matrice complète : jour J, « Compléter » / « Modifier l'évaluation » ; hors jour J, « Voir le passage » / « Voir l'évaluation ». Tester les quatre branches, avec absence de POST de démarrage lors de la consultation ou reprise.

**Fréquence / report :** cas courant après l'événement ; correction locale, sans blocage technique des tâches suivantes, mais à intégrer au présent changement de libellés.

### 3. Mineur — Le résultat du test de concurrence sauvegarde/annulation dépend de l'ordre des verrous

**Plan :** § 2, ligne 26. **Référence :** `backend/tests/Feature/Evaluations/EvaluationConcurrencyTest.php:180` et `PassageService::cancel`.

**Problème :** « sauvegarde pendant une annulation → 409 inchangé » ne précise pas l'ordre, contrairement au cas `finish`. Le test existant force l'annulation à obtenir le verrou avant la sauvegarde ; le 409 n'est donc pas le résultat universel des deux opérations simultanées.

**Scénarios et résultats attendus :**

1. Annulation validée avant acquisition du verrou par la sauvegarde : celle-ci reçoit 409 `passage_cancelled`, sans nouvelle écriture d'évaluation.
2. Sauvegarde validée avant acquisition du verrou par l'annulation : la sauvegarde réussit, puis l'annulation réussit ; le passage reste annulé, l'évaluation et les traces sont conservées, et le passage est exclu des rencontres comptées.

**Impact :** risque d'écrire un test d'ordonnancement incorrect ou de ne vérifier qu'un côté de la concurrence. Aucun défaut du protocole de verrous actuel n'est identifié par lecture.

**Correction minimale :** préciser les deux résultats dans le plan et ajouter la variante inverse au groupe lent, en partant aussi d'un passage « Évalué ». Ne pas demander de supprimer rétroactivement la sauvegarde qui avait légitimement précédé l'annulation.

**Fréquence / report :** concurrence peu fréquente ; compléter ce test est limité et utile aux futurs parcours de passages. Report possible comme complément de couverture, sans modifier la règle métier ni l'implémentation des verrous.

## Points vérifiés sans remarque

- Le retrait ciblé d'`evaluation_locked` suffit pour ouvrir la modification ; les contrôles d'entreprise, d'événement courant, d'annulation et du jour J après les verrous restent nécessaires et sont explicitement conservés.
- Le contrôleur et `EvaluationService::FIELDS` limitent déjà l'écriture aux rubriques ; l'identité du passage n'est pas fournie par le formulaire. Les tests T-32 doivent conserver ces garanties sur « Évalué », ainsi que l'absence de nouveau passage et la stabilité de `started_at`, de `ended_at` et du statut.
- L'audit existant conserve les anciennes/nouvelles valeurs et l'auteur ; l'ouverture à « Évalué » réutilise ce chemin. Le plan prévoit son contrôle. Les renvois idempotents et sauvegardes sans changement doivent rester sans trace supplémentaire de modification.
- Les verrous événement puis passage sont compatibles entre sauvegarde, `finish` et `cancel`. Les deux ordres sauvegarde/`finish` sont prévus ; `finish` sur « Évalué » ne réécrit pas l'heure de fin.
- Les protections par versions, les couples parent/dépendance, les libellés conservés et les protections des retours de création de recruteur de T-31 peuvent être réutilisés. La modification du mode ne justifie pas de réinitialiser le hook ni de remplacer ses valeurs par une projection GET passive.
- La confirmation de départ doit désormais couvrir aussi le mode « Modifier » ; elle est prévue. Une grille sans écriture en attente peut être quittée normalement puisque les choix sont automatiquement sauvegardés.
- Annulation logique, confirmation, conservation de l'historique et exclusion des comptes restent dans le service existant. T-33 et ADM-10 sont correctement laissés hors périmètre.
- Le nouveau retour sans `finish` devra conserver explicitement la mise à jour/invalidation des caches utiles au retour et le contournement intentionnel du bloqueur après succès ; ces effets étaient jusqu'ici portés par `write`. À vérifier au test de navigation et à la réouverture du passage.

## Questions au responsable technique

1. Confirmer les décisions proposées 6 et 7, avec la matrice de libellés complète du constat 2. Avis de revue favorable aux deux.
2. Préciser le sens du clic « Enregistrer les modifications » lorsque tout était déjà confirmé et qu'aucune requête n'est nécessaire : simple retour après les confirmations connues, ou vérification fraîche du passage avant le message ? `flush()` seul ne relit ni l'état serveur ni l'autorisation temporelle. Ce choix ne doit pas être présenté comme une nouvelle validation serveur si aucune requête n'a lieu ; il n'autorise de toute façon aucune écriture après fermeture.

## Contrôles locaux et limites

`npx vitest run src/companies`, exécuté dans `frontend` : **108 tests réussis, 6 fichiers, 14,88 s, code 0**. Il s'agit du socle T-30/T-31, pas d'une validation d'un code T-32 encore absent.

`git diff --check` : réussi, code 0 ; avertissement LF/CRLF sur CURRENT_TASK. Branche et SHA de base vérifiés. Aucun test backend, lint ou build exécuté pour cette revue documentaire. Les tests backend de concurrence ont été lus, pas lancés. Pas de recette navigateur T-32.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation ni migration de la base `jobdating`. Aucun fichier source modifié, aucun commit ni push. Seul livrable : ce rapport.

## Verdict

**Plan validé après corrections mineures.** Les décisions validées et le changement serveur sont cohérents avec les références. Préciser les sorties d'erreur, compléter les libellés hors jour J et corriger les attentes de concurrence avant de prendre ce plan comme contrat de réalisation. Les décisions 6 et 7 restent à confirmer par le responsable technique.
