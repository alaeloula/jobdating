# Prompt de contre-revue Codex — plan de T-01 (JD-14) : mise en ligne sur le serveur YouCode / 1337

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-01, après corrections. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien, tu ne te connectes à aucun serveur.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-01.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données et secrets :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles). N'écris aucun mot de passe, jeton ou clé dans ton rapport.

**Délai** : jour J le 25/12/2026. Concentre-toi sur ce qui empêcherait une mise en ligne sûre ; signale à part ce qui peut attendre.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-01.md` (**v1.1**) et `docs/tasks/CURRENT_TASK.md` ; ta revue : `docs/reviews/REVIEW-PLAN-T-01.md` (« Plan à revoir », 12 constats).
- Mêmes contexte serveur et code de référence que pour ta revue (voir `docs/reviews/PROMPT-CODEX-PLAN-T-01.md`).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-*`.

## 2. Points à vérifier

1. **Les 12 constats** : repris / partiellement repris / non repris, avec preuve (section du plan).
2. **Les choix nouveaux de la v1.1** :
   - MySQL **8.4** sans journal binaire (`--skip-log-bin`) et déclencheurs d'audit créés par le compte applicatif ;
   - confiance au proxy limitée à l'adresse fixe du conteneur `web`, normalisation de `CF-Connecting-IP` et `X-Forwarded-*` par Nginx, `server_name` et serveur par défaut qui refuse ;
   - images construites sur le PC et chargées sur le serveur ; caches Laravel refaits au démarrage de chaque conteneur ;
   - `deploy.sh` (maintenance, arrêt gracieux, sauvegarde, migration par conteneur ponctuel, retour arrière) ; `install.sh` relançable ;
   - `backup.sh` (pause d'environ une minute à 02:30, `gpg --symmetric`, copie hors serveur depuis le PC, garde 3 jours), `restore.sh` en pile séparée avec la clé Laravel de la sauvegarde ;
   - commandes `admin:create` et `recette:seed` (`APP_ENV=staging`, mots de passe générés à l'exécution) ;
   - bascule du 24/12 avec base, volume et secrets neufs ;
   - jalons et éléments reportés.
3. **Réalisme** des jalons et de la liste de vérifications (§ 4).
4. Signale aussi **tout autre défaut évident**, y compris hors des constats.

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-01.md`

Première ligne : `# Contre-revue du plan T-01 — Mise en ligne sur le serveur YouCode / 1337`.

En-tête ; tableau des 12 constats (repris / partiel / non repris, preuve) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section, problème, scénario, correction proposée, rare ou non) ; ce qui peut attendre après le jour J ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
