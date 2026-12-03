# Prompt de vérification Codex — plan de T-30 (JD-27), version 1.2

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais une **vérification courte** du plan de T-30 (version 1.2), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/VERIF-PLAN-T-30.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-30.md` (**version 1.2**) ; branche `feature/T-30-entretien` (base `develop`, `d48dff7`), documents non commités.
- Revues précédentes : `docs/reviews/REVIEW-PLAN-T-30.md` et `docs/reviews/CONTRE-REVUE-PLAN-T-30.md` (verdict « Plan à revoir » : 1 constat majeur, 2 mineurs).
- Décisions 1 à 10 **confirmées** par le responsable technique : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 3 constats de la contre-revue** : corrigé / partiel / non corrigé, avec la section du plan.
   - Constat 1 : table technique `passage_attempts` (§2.1), étapes 5 à 7 de `start` (§2.2) ; plusieurs tentatives vers un même passage ; reprise après le filet des 10 s ; passage annulé entre-temps ; identifiant réutilisé ; deux requêtes simultanées avec le même identifiant ; aucune unicité métier.
   - Constat 2 : heure de référence prise après les verrous et contrôle du jour J avec elle, pour `start`, `finish` et `cancel` ; recalcul après interblocage.
   - Constat 3 : entreprise non inscrite en 404 partout (algorithme, matrice, tests) ; ordre 404 → 409 ; tableau des issues du démarrage (§3.4).
2. **Cohérence interne de la v1.2** : aucune phrase restée de la v1.1 qui contredirait les corrections (par exemple `attempt_id` sur la table `passages`, 409 pour l'entreprise non inscrite).
3. **Nouveaux défauts introduits par les corrections** : verrous et ordre de `passage_attempts`, clés étrangères, conservation des lignes, interblocages, audit.
4. Signale aussi **tout autre défaut évident**, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/VERIF-PLAN-T-30.md`

Première ligne : `# Vérification du plan T-30 — version 1.2`.

En-tête (date, version, branche, base) ; tableau de suivi des 3 constats de la contre-revue ; nouveaux constats éventuels numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
