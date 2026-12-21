# Prompt de contre-revue Codex — plan de T-22 (JD-24) : import du CV depuis la plateforme CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-PLAN-T-22.md` (« Plan à revoir » : 4 majeurs, 2 mineurs). Claude a corrigé le plan : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-22-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données et secrets :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`. **N'appelle jamais l'API réelle de la plateforme CME.**

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-22.md` **version 1.1**, `docs/tasks/CURRENT_TASK.md`, `docs/reference/API-CV-PLATEFORME-CME.md` ; branche `feature/T-22-import-cv` (base `develop`, `9991ca6`), documents non commités, aucun code écrit.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Décisions à ne pas remettre en cause

Décisions **1 à 15** du plan v1.1, en particulier, prises le 27/11 par le responsable technique : **interrupteur désactivé** tant que « CV validés uniquement » n'est pas confirmé par écrit (11) ; **pas de reprise**, échec avec rapport partiel (12) ; paquets de **100**, réponse limitée à **300 Mo** (13) ; actions manuelles **permises** pendant un groupe (14). Signale seulement une contradiction ou une conséquence non traitée.

## 3. Ce qu'il faut vérifier

**A. Tes constats** : corrigé / partiel / non corrigé.

| # | Correction annoncée | Section du plan |
|---|---|---|
| 1 | Pas de reprise ; résultat unique (`cv_import_results`, unique import + apprenant) inséré dans la transaction d'adoption avec contrôle du statut de l'import ; prise en charge atomique par numéro de paquet ; `tries = 1`, `timeout = 300` ; `progress_at` et nettoyage à 15 min ; compteurs calculés | § 2.3, § 2.5 |
| 2 | Manifeste validé, réconciliation stricte avec les couples envoyés, ambiguïté → paquet entier en échec avant adoption ; noms rejetés (`/`, `\`, `..`) ; jamais d'identité tirée du nom du PDF | § 2.2 |
| 3 | Interrupteur `CME_CV_IMPORT_ENABLED` désactivé par défaut, 503 `cme_disabled`, boutons masqués | décision 11, § 2.4, § 3 |
| 4 | Redirections désactivées, TLS vérifié ; exceptions internes sans contenu externe ; sentinelles testées | § 2.1 |
| 5 | Réception écrite sur disque et bornée (6 Mo / 300 Mo) ; manifeste lu d'abord ; PDF lus un par un ; entrées chiffrées refusées | § 2.1, § 2.2 |
| 6 | 404 de lot → tous absents, sans nouvel essai | § 2.1 |

**B. Tes précisions** : routes (rôles + permission), comptage serveur, verrou de création sur table vide, `request_key`, auteur ayant perdu ses droits, suppression avant appel et avant adoption, « inchangé » qui garde les métadonnées, `cme_reference` non conservé, états finaux et « non traités » dans le bandeau, nombre maximal d'appels, `Http::preventStrayRequests()`.

**C. Effets de bord** : ordre des verrous avec la ligne `cv_imports` verrouillée dans la transaction d'adoption (compte → fiche → CV → import) face au nettoyage ; arrêt entre l'enregistrement du paquet suivant et sa mise en file ; coût mémoire et disque d'une réponse de 300 Mo ; interrupteur et import unitaire.

**D.** Signale aussi tout défaut évident du plan, même hors de cette liste. Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-22-contre-revue.md`

Première ligne : `# Contre-revue du plan T-22 — Import du CV depuis la plateforme CME`.

En-tête ; périmètre ; tableau des constats rejoués ; précisions ; effets de bord ; nouveaux constats éventuels (Bloquant / Majeur / Mineur / Suggestion, section, scénario, correction minimale, rare ou non) ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
