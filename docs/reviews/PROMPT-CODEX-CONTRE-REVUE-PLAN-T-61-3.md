# Prompt de contre-revue Codex (3e passage) — plan de T-61 (JD-41) : exports CSV et Excel, journal des exports

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **troisième contre-revue du plan** de T-61, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-61-3.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx` (jamais). N'interroge pas la base locale `jobdating` (données réelles). Comme au passage précédent, une base MySQL **jetable et synthétique** est acceptable pour tes sondes ; supprime-la ensuite.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-61.md` **version 1.3** ; ton rapport précédent : `docs/reviews/CONTRE-REVUE-PLAN-T-61-2.md` (« Plan à revoir » : 1 majeur, 3 mineurs).
- Corrections de la v1.3 : décision 11 (garde d'entrée : niveau transactionnel zéro exigé pour le téléchargement, refus sans toucher à la transaction de l'appelant ; HEAD refusé en 405 avant toute préparation), décision 13 (téléchargement refusé sous transaction externe, préparation seule possible en test ; PDO retenu puis vérifié au début de la closure, sans reprise automatique), décision 10 (trois cas : taille vérifiée / lecture interrompue / taille indisponible → refus), § 2.1 étape 0, § 2.5 (durabilité du journal vue depuis une seconde connexion avant le premier octet, reconnexion simulée, HEAD), § 3.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Suivi des 4 constats** du 2e passage : traité / partiel / non traité, avec justification.
2. Reste-t-il **un seul chemin** où des données sortent sans ligne de journal validée et durable ?
3. Faisabilité des tests prévus (seconde connexion avant le premier octet, reconnexion simulée, HEAD) avec Laravel 12 et PHPUnit.
4. Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-61-3.md`

Première ligne : `# Contre-revue du plan T-61 (3e passage) — Exports CSV et Excel, journal des exports`.

En-tête ; tableau de suivi des 4 constats ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
