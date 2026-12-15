# Prompt de 2e contre-revue Codex — plan de T-44 (JD-50) : suivi des passages par l'équipe CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **2e contre-revue du plan** de T-44, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-44-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (données réelles).

## ⚠️ Rappel du point de prudence de l'utilisateur

Le **recruteur** est **facultatif** : un apprenant peut être « Retenu » le jour J puis « **Concluant / CDD** » dans le suivi **sans aucun recruteur** ; seul le **compte entreprise** est connu (décisions 9, 13, 15). Tu l'as jugé correctement pris en compte en v1.1 ; vérifie que la v1.2 n'a rien changé à ce sujet et que les tests renforcés le couvrent dans la liste, les compteurs, le filtre du type, le détail, le CSV et l'Excel.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-44.md` (**version 1.2**) ; branche `feature/T-44-suivi-passages` (base `develop`, `dc20353`), documents non commités.
- Revues précédentes : `docs/reviews/REVIEW-PLAN-T-44.md`, `docs/reviews/CONTRE-REVUE-PLAN-T-44.md` (« Plan à revoir » : 1 majeur, 1 mineur).
- Corrections apportées (accord du 14/12) :
  - constat 1 (annulation non détectée à révision 0) : la lecture renvoie la révision **et** le statut effectif affiché ; l'écriture exige `expected_revision` **et** `expected_status` ; **sans ligne de suivi**, le statut effectif relu sous le même verrou est comparé à `expected_status` (409 sinon) ; dès qu'une ligne existe, seule la révision fait foi ; reprise volontaire possible après relecture (décision 12, § 2.3) ;
  - constat 2 (ancien champ dans les tests) : contrat de test aligné (422 pour un champ absent ou mal formé, 409 pour une révision périmée), aller-retour en trois étapes, annulation après affichage (§ 2.7) ;
  - renforts : chevauchement effectif orchestré et deux créations simultanées depuis l'absence de suivi ; panne d'audit pour ajout, correction et suppression ; texte témoin cherché dans toute la trace d'audit ; recruteur facultatif vérifié dans chaque lecture et les deux formats d'export ; relectures et nouvelle révision vérifiées côté écran ; marquage persistant « traité sans notification » pour T-41 (`notification_outcome`, décision 17).

## 2. Points à vérifier

1. **Tes 2 constats** : corrigé / partiel / non corrigé, avec la raison.
2. **Contrat de concurrence complet** : reste-t-il un chemin où le statut effectif change sans que l'écriture périmée soit refusée (annulation, création concurrente, aller-retour, type seul) ? La reprise volontaire après relecture reste-t-elle possible ?
3. **Le point de prudence** (recruteur facultatif).
4. **Tests** : protègent-ils réellement ces comportements (passeraient-ils sans la protection visée) ?
5. Signale aussi **tout autre défaut évident** du plan.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-44-2.md`

Première ligne : `# 2e contre-revue du plan T-44 — Suivi des passages par l'équipe CME`.

En-tête ; tableau de suivi des constats ; avis sur le point de prudence ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
