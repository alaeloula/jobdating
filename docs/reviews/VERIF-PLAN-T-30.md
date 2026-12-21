# Vérification du plan T-30 — version 1.2

Date : 03/12/2026. Version : **1.2**. Branche : `feature/T-30-entretien`. Base : `develop`, `d48dff77a141dff827f24665e35e2cc86314f599`. Documents non commités.

Vérification courte du plan, du prompt et des deux revues précédentes, selon `AGENTS.md` et `CLAUDE.md`. Les décisions 1 à 10 restent acquises. Aucun code T-30 exécuté ; seul ce rapport est créé.

## Suivi des trois constats

| Constat de la contre-revue | État | Preuve dans la v1.2 |
| --- | --- | --- |
| 1 — Tentative absorbée non conservée | **Corrigé** | §2.1 et §2.2 étapes 5 à 7 : `passage_attempts`, unicité `(user_id, attempt_id)`, plusieurs tentatives vers un passage ; association enregistrée aussi pour le filet des 10 s. Reprise de B après le délai, P annulé, réutilisation de B et reprise de A ajoutées aux tests §4. |
| 2 — Heure et contrôle après attente | **Partiellement corrigé** | §2.2 : `$now` recalculé après interblocage ; `finish` et `cancel` le prennent après le verrou du passage. Dans `start`, l'étape 4 précède toutefois les lectures verrouillantes des étapes 5/6 : réserve ci-dessous. |
| 3 — Contrat 404/409 et issues frontend | **Corrigé** | §2.2 étape 2, matrice §2.4 et tests §4 : entreprise non participante → 404. §3.4 précise conservation de l'identifiant et des paramètres, refus définitifs, relecture, absence de POST automatique et réponse tardive sans navigation mais avec invalidations. |

## Constat résiduel

### 1. Mineur — `start` peut encore attendre après la capture de l'heure

**Section :** §2.2, `docs/tasks/PLAN-T-30.md:54`, puis étapes 5/6 (`:55`, `:59`).

**Contradiction du document :** l'étape 4 annonce « après tous les verrous susceptibles d'attendre », alors que les étapes suivantes exécutent encore des `FOR UPDATE` sur les tentatives et passages. Le verrou entreprise sérialise les démarrages, mais `cancel` et `finish` ne prennent pas ce verrou ; ils peuvent donc détenir le passage recherché.

**Scénario à tester :** un passage récent P est en cours d'annulation dans une autre transaction, qui conserve son verrou jusqu'après minuit. `start` contrôle le jour J à 23:59:59, puis attend P à l'étape 6. Après validation de l'annulation, P est exclu du filet ; l'étape 7 pourrait créer un nouveau passage avec l'ancien `$now`, alors que le jour J est terminé.

**Impact :** démarrage hors période et heure de début antérieure à la fin de l'attente. Il s'agit d'un défaut d'ordonnancement du plan, pas d'un comportement mesuré sur une implémentation.

**Correction minimale :** prévoir un contrôle temporel final, avec une heure fraîche, après les lectures verrouillantes susceptibles d'attendre et avant création/association réussie ; utiliser cette référence finale pour `started_at` et la décision temporelle. Distinguer si nécessaire l'heure provisoire servant à rechercher le candidat du filet et celle de validation finale. Ne pas déplacer uniquement le texte « après les verrous » sans modifier l'ordre effectif. Conserver le recalcul lors d'une reprise de transaction.

**Test complémentaire :** attente sur le **passage**, pas seulement sur `event_companies`, avec annulation validée après minuit → 409 `passage_closed`, aucun nouveau passage, aucun nouvel alias et aucune trace de démarrage. Les cas `finish`/`cancel` après attente sont déjà correctement décrits.

**Fréquence / report :** rare, limité à une course à minuit ; pas de remaniement structurel pour les tâches suivantes. Report techniquement possible si accepté, mais précision locale à corriger dans le plan avant le code.

## Points vérifiés sans remarque

- **Tentatives :** `attempt_id` a quitté le schéma de `passages`. L'association technique ne remplace pas l'auteur du passage ; une tentative B peut viser P créé par A sans modifier A. Une reprise retrouve l'association, vérifie événement/apprenant et refuse le passage annulé. Le nouvel entretien confirmé contourne uniquement le filet ; il reste soumis à la reprise par identifiant. Aucune unicité métier n'est ajoutée.
- **Concurrence :** deux requêtes du même compte sont sérialisées sur sa participation entreprise avant la recherche de tentative. La reprise verrouille désormais `passage_attempts` puis son passage. La phrase générale d'ordre des verrous doit mentionner cette nouvelle table ; les acquisitions de création/alias restent protégées par le même verrou entreprise. Aucun cycle nouveau identifié entre les chemins décrits et `finish`/`cancel`, qui ne verrouillent pas les tentatives. Les attentes/interblocages restent à éprouver à deux connexions.
- **Atomicité et conservation :** passage, association et audit sont dans une seule transaction ; FK restrictive vers le passage, lignes conservées après annulation, aucun alias exposé dans l'API. Lors d'une éventuelle collision d'unicité, la relecture annoncée doit être faite après abandon des écritures de l'essai perdant : aucun passage orphelin ne doit rester validé. C'est un invariant à vérifier au codage, pas un bug établi du plan.
- **Cohérence des règles :** les mentions 409 pour l'entreprise non inscrite et l'unicité sur `(created_by, attempt_id)` dans `passages` ne subsistent plus dans l'algorithme courant. L'absence de courant est en 404 ; les contrôles de périmètre précèdent le contrôle du jour. L'hypothèse « courant mais archivé » renvoie 409 ; ce cas ne doit normalement pas être produit par T-14.
- **Comptage :** décision 9 préservée. Les usages API existants de `EventUsage` sont explicitement qualifiés de comptes de protection ; le comptage de rencontres reste séparé. Les tests prévoient un passage annulé avec `meetings = 0`, `date_locked = true` et `can_remove = false`.
- **Frontend :** mêmes identifiant et paramètres après réseau/5xx/`event_busy` ; aucun renouvellement silencieux après refus ; relecture pour confirmer Terminer/Annuler ; 404 et fermeture ont une sortie définie. Un passage annulé a un numéro `null`, aucun bouton de mutation ni bandeau affirmant qu'il compte encore. Les invalidations après succès tardif sont conservées.
- **Tests prévus :** reprise de l'alias après les 10 s, annulation intermédiaire, réutilisation fautive, même identifiant simultané, rollback sans trace ni alias, conflits Terminer/Annuler et issues frontend sont désormais couverts dans la matrice annoncée. Ajouter le cas précis d'attente sur P décrit ci-dessus.

## Contrôles et limites

Branche/base et état de travail vérifiés ; lecture statique du plan et recherche des appelants de `EventUsage`. `git diff --check` réussit, avec un avertissement LF/CRLF sur `CURRENT_TASK.md`. Aucun test applicatif, aucune requête SQL, aucune simulation de concurrence ou recette navigateur exécutés pour cette vérification documentaire. Les tests annoncés restent à écrire et à exécuter avant approbation du code.

Aucun vrai CV, fichier de Téléchargements, classeur ou `.env` ouvert ; aucune interrogation de la base `jobdating`. Exclusions respectées. Aucun fichier existant modifié, aucun commit ni push.

## Verdict

**Plan validé après corrections mineures.** Le défaut majeur de reprise est résolu et le contrat d'erreur est aligné. Il reste à placer effectivement le contrôle temporel final de `start` après ses dernières attentes de verrou.
