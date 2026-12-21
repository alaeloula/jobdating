# Prompt de contre-revue Codex — plan de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-44, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-44.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (données réelles).

## ⚠️ Point de prudence signalé par l'utilisateur (à vérifier en premier)

Le choix d'un **recruteur** par l'entreprise est **facultatif** (et n'est possible que si elle demande un entretien complémentaire : voir `backend/app/Services/Evaluations/EvaluationService.php`). Un apprenant peut donc être « Retenu » le jour J puis passer « **Concluant / CDD** » dans le suivi **sans qu'aucun recruteur ne soit enregistré** : on ne connaît alors que le **compte de l'entreprise** connecté. Vérifie que **rien** dans le plan ne suppose la présence d'un recruteur : statut et type final, compteurs, filtres, bandeau, volet (« Dernière modification par » / « Recruteur à contacter »), export (colonnes vides sans erreur), tests ; et qu'aucun nom de personne n'est déduit ni inventé (décisions 9, 13 et 15 du plan).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-44.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-44-suivi-passages` (base `develop`, `dc20353`), documents non commités.
- Ta revue : `docs/reviews/REVIEW-PLAN-T-44.md` (« Plan à revoir » : 2 majeurs, 3 mineurs, 3 questions).
- Corrections apportées (accord du 14/12) :
  - constat 1 : **révision** du suivi exigée à l'écriture, vérifiée sous verrou après relecture, incrémentée à chaque changement réel de statut ou de type (décision 12, § 2.1, § 2.3) ;
  - constat 2 : commentaires en **transaction commune avec l'audit**, relecture sous verrou, correction après suppression → 404 sans audit, suppression après correction → version courante, panne d'audit → annulation, texte jamais transmis à l'audit (décision 12, § 2.3) ;
  - constat 3 : « Dernière modification par » (compte `updated_by`) **séparé** du « Recruteur à contacter » (décision 9) ;
  - constat 4 : type actif exigé seulement s'il est **nouvellement affecté** ; non-changement reconnu avant validation (décision 5, § 2.3) ;
  - constat 5 : **relectures** de l'écran après écriture, après 409, ligne sortie du filtre, export (§ 3) ;
  - questions : décisions **16** (bandeau : tous les passages des événements affichés, indépendamment des autres filtres, même expression SQL du statut effectif) et **17** (contrat pour T-41 : `reached_on` théorique, `created_at` réel, seul le jalon le plus récent notifié, jamais une ligne à 0) ;
  - tests renforcés (§ 2.7) : concurrence réelle à deux connexions, recruteur facultatif, jeu étendu, valeurs écrites à la main, export > 50 passages, témoins négatifs ; identifiant du passage dans les deux onglets Excel ; type frontend `suivi_passages`.

## 2. Points à vérifier

1. **Le point de prudence** ci-dessus.
2. **Tes 5 constats et 3 questions** : corrigé / partiel / non corrigé, avec la raison.
3. **Cohérence** des décisions 12 à 17 entre elles et avec les décisions 1 à 11 validées.
4. **Tests** : protègent-ils réellement la concurrence, l'atomicité et le recruteur facultatif (passeraient-ils sans la protection visée) ?
5. Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-44.md`

Première ligne : `# Contre-revue du plan T-44 — Suivi des passages par l'équipe CME`.

En-tête ; avis sur le point de prudence ; tableau de suivi des constats et questions ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
