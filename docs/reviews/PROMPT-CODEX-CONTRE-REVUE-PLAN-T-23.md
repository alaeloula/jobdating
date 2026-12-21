# Prompt de contre-revue Codex — plan de T-23 (JD-25) : liste des apprenants côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-PLAN-T-23.md` (« Plan validé après corrections mineures » : 4 mineurs, 2 questions). Claude a corrigé le plan : tu fais une **contre-revue limitée du plan**, avant le code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-23-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`.

## 1. Périmètre

- `docs/tasks/PLAN-T-23.md` **v1.1**, `docs/tasks/CURRENT_TASK.md`, et la nouvelle ligne du **30/11** de `docs/DECISIONS.md` ; branche `feature/T-23-apprenants-entreprise` (base `develop`, `51ae72d`), documents non commités.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Réponses du responsable technique (à ne pas remettre en cause)

- **Décision 3 : liste ouverte après le jour J**, tant que l'événement reste courant. Écart avec RG-ENT-01, **enregistré** dans `DECISIONS.md` du 30/11 ; la portée pour la fiche et le CV est renvoyée à T-24. Vérifie seulement que le plan l'applique de façon cohérente et sans l'étendre implicitement à la fiche ou au CV.
- **Décision 8 : référentiels inactifs inclus** dans les filtres, marqués « (inactive) ».
- Décisions 1, 2, 4 à 7 inchangées.

## 3. Ce qu'il faut vérifier

**A. Tes constats** : corrigé / partiel / non corrigé, avec la section du plan.

| # | Correction annoncée | Section |
|---|---|---|
| 1 | `event {id, name, date, location}` et `placement` dans la même réponse que la liste ; en-tête tiré de cette réponse ; anciennes lignes conservées seulement pour le même événement ; page 1 si l'événement change ; aucune ancienne ligne en `not_participating` | § 2.4, § 3 |
| 2 | Chargement groupé explicite `user`, `campus`, `promotion`, `schoolClass.filiere`, `withExists('cv')` ; nombre de requêtes testé sur la réponse sérialisée | § 2.4, § 4 |
| 3 | Options `?inactives=1`, valeurs inactives marquées ; test d'un inscrit rattaché à un référentiel inactif | § 2.5, § 4 |
| 4 | Groupe `auth:sanctum` + `session.valid` ; compte désactivé → 401 ; paramètres parasites ignorés ; statut forcé ; CNIE et téléphone sentinelles ; second `CONCAT` dans le groupe de recherche ; routes CME fermées à l'entreprise ; changement de courant A → B | § 2.1 à 2.3, § 4 |

**B. Remarques de ta revue** : e-mail dans la cellule « Apprenant » du tableau ; accès au profil conservé ; « Mise à jour… » ; libellés des filtres ; compteur annoncé ; recette réelle à 375 px.

**C. Cohérence de la décision 3** : plus d'état `finished` ; tests « terminé mais encore courant → `open` » ; risques notés.

**D.** Signale aussi tout défaut évident du plan v1.1, même hors de cette liste. Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport

Première ligne : `# Contre-revue du plan T-23 — Liste des apprenants côté entreprise`. Puis : en-tête (date, branche, version du plan), tableau des constats rejoués, remarques, cohérence de la décision 3, nouveaux constats éventuels (gravité, section, problème, correction proposée, rare ou non), **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
