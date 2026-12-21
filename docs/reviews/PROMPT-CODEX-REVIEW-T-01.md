# Prompt de revue Codex — code de T-01 (JD-14) : mise en ligne sur le serveur YouCode / 1337

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-01 (phase A : dépôt). **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien, tu ne te connectes à aucun serveur.** Seul livrable : `docs/reviews/REVIEW-T-01-deploiement.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données et secrets :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base `jobdating` (données réelles) ni `jobdating_test` autrement que par les tests, **une seule suite à la fois**. Ne démonte ni ne modifie aucun volume Docker existant (`jobdating_mysql-data`, `jobdating_backend-vendor`, `jobdating-e2e_*`). N'écris aucun mot de passe, jeton ou clé dans ton rapport.

**Délai** : jour J le **25/12/2026** ; nous sommes le 21/12 et la recette de l'équipe CME est prévue le 22/12. **Une seule contre-revue** suivra au plus. Classe chaque constat : **à corriger avant l'installation**, **avant la bascule du 24/12**, ou **après le jour J** (`docs/ERREURS_A_CORRIGER.md`). Les cas E-01 à E-21 sont acceptés.

## 1. Ce qui est à revoir

- Branche `feature/T-01-deploiement`, base `develop` (`a122403`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-*`, `deploy/out/`.
- Référence : `docs/tasks/PLAN-T-01.md` (**v1.2**), `docs/tasks/CURRENT_TASK.md`, tes deux revues du plan, `docs/PROGRESS.md` (entrée T-01, résultats de la qualification), `docs/DEPLOIEMENT.md`.
- Fichiers : `docker-compose.prod.yml`, `docker/prod/php/*`, `docker/prod/web/*`, `backend/.dockerignore`, `.gitattributes`, `deploy/*.sh`, `deploy/pull-backup.ps1`, `deploy/*.example`, `.github/workflows/ci.yml` et `e2e.yml`, `docker-compose.yml` (image MySQL paramétrable) ; commandes `backend/app/Console/Commands/{InstanceInit,HealthCheck,AdminCreate,RecetteSeed,DeployAllowed}.php`, `backend/app/Support/Deployment/Instance.php`, migration `2026_12_19_100000_create_app_instance_table.php`, tests `backend/tests/Feature/Deployment/DeploymentCommandsTest.php`.

## 2. Points à vérifier en priorité

1. **Sécurité** : ports et réseau (`127.0.0.1` seulement), contrat Nginx → PHP (adresse du visiteur, HTTPS, en-têtes supprimés), secrets (droits, affichage, contenu des images et des journaux), `admin:create` et `recette:seed` (aucun compte ni mot de passe prévisible en production), sauvegardes chiffrées.
2. **Scripts exécutés en root** : chaque commande de `install.sh`, `deploy.sh`, `backup.sh`, `restore.sh`, `load.sh` ; reprise après échec ; verrou ; site laissé fermé quand il le faut ; aucune suppression involontaire (volumes, images, sauvegardes) ; comportement si une commande échoue au milieu.
3. **Perte de données** : cohérence base et fichiers, restauration avec la clé de l'instance, garde locale de 3 jours, mode sans interruption du 25/12.
4. **Règle « aucune maintenance le jour d'un événement »** : gardes dans les scripts et le `cron` documenté.
5. **Guide** `docs/DEPLOIEMENT.md` : une personne peu habituée au serveur peut-elle le suivre sans risque ? Commande manquante, ambiguë ou dangereuse ?
6. **CI** : images construites, marqueurs, MySQL 8.4 ; effet sur les environnements existants.
7. **Tests qui passeraient sans la protection qu'ils vérifient.**
8. Signale aussi **tout autre défaut évident**.

## 3. Contrôles

`docker compose run --rm -T php php artisan test tests/Feature/Deployment`, PHPStan (`--memory-limit=1G`), Pint sur les fichiers PHP modifiés ; `bash -n` sur les scripts ; `docker compose -f docker-compose.prod.yml config` avec des variables fictives. Si tu montes la pile, utilise un nom de projet Compose **à toi**, des données fictives, et supprime tes propres conteneurs et volumes à la fin. Ne prétends jamais avoir lancé un contrôle qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-01-deploiement.md`

Première ligne : `# Revue du code T-01 — Mise en ligne`.

En-tête (date, branche, base) ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, **échéance** : avant installation / avant bascule / après le jour J) ; points vérifiés sans remarque ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
