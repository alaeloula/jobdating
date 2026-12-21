# Prompt de contre-revue Codex (2e passage) — plan de T-61 (JD-41) : exports CSV et Excel, journal des exports

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **seconde contre-revue du plan** de T-61, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-61-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx` (jamais). N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-61.md` **version 1.2** ; tes rapports précédents : `docs/reviews/REVIEW-PLAN-T-61.md` puis `docs/reviews/CONTRE-REVUE-PLAN-T-61.md` (« Plan à revoir » : 3 majeurs, 3 mineurs).
- Corrections de la v1.2 : décision 10 (`X-Export-Size`), décision 11 (dossier alloué par `PrivateTemp::allocate()` et transmis au callback, libellé « fichier préparé pour téléchargement »), décision 13 (transaction possédée par Laravel, `SET TRANSACTION … REPEATABLE READ, READ ONLY` au niveau 0, aucune commande SQL brute sous une transaction externe), décision 14 (validation du nom final, unicité sans casse), tableau 2.4 (CSV Détail : + `stats.learners`), § 2.5 (fixture complétée pour D et F, envoi différé, test de concurrence avec `DatabaseMigrations`), § 3, § 5 (recette TRA-01 / TRA-02).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Suivi des 6 constats de la contre-revue** : traité / partiel / non traité, avec justification ; et des points « partiels » restants de ta première revue.
2. **Décision 13** : `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY` suivi de `DB::transaction()` avec le PDO du projet (une seule connexion pour toutes les lectures, émulation des requêtes préparées, reconnexion) ; comportement documenté sous une transaction externe ; test réaliste.
3. **Décision 11** : durée de vie du dossier jusqu'à la fin du callback, nettoyage sur toutes les sorties, plus aucun chemin où des données sortent sans ligne validée.
4. **Décision 10** : `X-Export-Size` lisible par `fetch` (même origine), cas de l'en-tête absent.
5. Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-61-2.md`

Première ligne : `# Contre-revue du plan T-61 (2e passage) — Exports CSV et Excel, journal des exports`.

En-tête ; tableau de suivi des constats précédents ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
