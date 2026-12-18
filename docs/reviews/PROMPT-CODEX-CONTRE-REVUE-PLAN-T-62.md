# Prompt de contre-revue Codex — plan de T-62 (JD-42) : espace Direction et actualisation automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-62, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-62.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-62.md` **v1.1** (corrigé après ta revue `docs/reviews/REVIEW-PLAN-T-62.md`, « Plan à revoir ») et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-62-direction` (base `develop`, `e309979`), documents non commités.
- Réponses de l'utilisateur à tes questions (17/12), notées en décisions 8 et 9 du plan : **dernier événement** = date la plus récente, **archives comprises** ; fiche Direction avec **tout le carnet des recruteurs** (nom, fonction, téléphone, e-mail).
- Correspondance des constats : 1 → § 3.1 ; 2 → § 3.6 ; 3 → § 3.2 ; 4 → § 3.5 ; 5 → § 3.4 ; 6 → §§ 2.2, 2.3, 3.2, 3.4 ; 7 → § 3.2.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`.

## 2. Points à vérifier

1. **Les 7 constats** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Purge à la connexion** (§ 3.1) : couvre-t-elle tous les chemins de changement d'identité (expiration puis reconnexion, déconnexion, activation), sans casser une page qui se recharge après une reconnexion du même compte ?
3. **Contrôle unique de l'actualisation** (§ 3.2) : échéance, retour sur l'onglet, report pendant une saisie, lecture en vol, arrêt sur 401 / 403 — reste-t-il un chemin qui relit pendant une saisie ou qui boucle ?
4. **Annulation d'une relecture en vol** (§ 3.6) : effet de `cancelQueries` sur la donnée affichée, sur les relectures demandées (après enregistrement, après 409) et sur l'encadré du brouillon d'un commentaire disparu.
5. **Tableau de bord** (§ 3.4) : repli, bascule et cohérence libellé / chiffres / heure / lien.
6. **Tests qui passeraient sans la protection qu'ils vérifient.**
7. Signale aussi **tout autre défaut évident**, y compris hors des constats.

Indique pour chaque nouveau constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-62.md`

Première ligne : `# Contre-revue du plan T-62 — Espace Direction et actualisation automatique`.

En-tête ; tableau des 7 constats (corrigé / partiel / non corrigé, section) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
