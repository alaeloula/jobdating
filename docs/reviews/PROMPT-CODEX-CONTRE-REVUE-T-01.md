# Prompt de contre-revue Codex — code de T-01 (JD-14) : mise en ligne

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du code** de T-01, après corrections : **la seule prévue**, vu le délai. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien, tu ne te connectes à aucun serveur.** Seul livrable : `docs/reviews/CONTRE-REVUE-T-01-deploiement.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données et secrets :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests, **une seule suite à la fois**. Ne modifie aucun volume Docker existant. N'écris aucun mot de passe, jeton, clé ni adresse interne du serveur dans ton rapport (dépôt public).

**Délai** : événement le **25/12/2026**. Classe chaque constat : **avant installation**, **avant la bascule du 24/12**, ou **après le jour J** (`docs/ERREURS_A_CORRIGER.md`). Un défaut rare et sans effet sur les données, les droits ou la disponibilité du 25/12 va dans la dernière catégorie. E-01 à E-21 sont acceptés.

## 1. Ce qui est à revoir

- Branche `feature/T-01-deploiement`, base `develop` (`a122403`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-*`, `deploy/out/`.
- Ta revue : `docs/reviews/REVIEW-T-01-deploiement.md` (14 constats). Corrections et essais : `docs/PROGRESS.md`, fin de l'entrée T-01. Plan : `docs/tasks/PLAN-T-01.md` (note v1.3).
- Fichiers changés depuis ta revue : tous les `deploy/*.sh` (nouveaux : `jd.sh`, `reopen.sh`), `deploy/pull-backup.ps1`, `deploy/systemd/*`, `deploy/*.example`, `docker-compose.prod.yml`, `docker/prod/web/jobdating-common.inc`, `docs/DEPLOIEMENT.md`, commandes `RecetteSeed`, `HealthCheck`, `RestoreVerify` (nouvelle) et leurs tests.

## 2. Points à vérifier

1. **Les 14 constats** : corrigé / partiel / non corrigé, avec preuve. Rejoue tes sondes (sauvegarde sur un site déjà fermé, redémarrage refusé, copie hors serveur interrompue).
2. **Restauration active** : l'ancienne paire reste-t-elle intacte dans tous les chemins d'échec ? Le retour vers elle et `reopen.sh` sont-ils sûrs ?
3. **Compte `jobdating_app`** : droits réels, contrôle `health:check` (« non vérifiables avec ce compte ») sans faux succès dans les scripts.
4. **Chemins d'échec** des scripts : pièges de sortie, verrou hérité par `backup.sh`, commandes placées dans un `if` ou un `||` (où `set -e` ne s'applique plus).
5. **Guide** : une personne peu habituée peut-elle le suivre sans se tromper d'installation ? Le constat 8 dépend du responsable du serveur : les contrôles demandés au § 4 suffisent-ils ?
6. Signale **tout autre défaut évident**.

## 3. Contrôles

`docker compose run --rm -T php php artisan test tests/Feature/Deployment`, PHPStan (`--memory-limit=1G`), Pint sur les fichiers PHP modifiés ; `bash -n` sur les scripts ; analyse syntaxique de `pull-backup.ps1`. Si tu montes la pile, utilise un nom de projet **à toi** et supprime tes propres ressources. Ne prétends jamais avoir lancé un contrôle qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue du code T-01 — Mise en ligne`. En-tête ; tableau des 14 constats ; nouveaux constats du plus grave au moins grave (fichier et ligne, problème, scénario, correction, **échéance**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
