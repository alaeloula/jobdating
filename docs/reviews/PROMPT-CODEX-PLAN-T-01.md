# Prompt de revue Codex — plan de T-01 (JD-14) : mise en ligne sur le serveur YouCode / 1337

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-01 (mise en ligne), **avant** l'écriture du code et toute action sur le serveur. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien, tu ne te connectes à aucun serveur.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-01.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données et secrets :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`, ni les captures de `docs/captures/`. N'interroge pas la base locale `jobdating` (données réelles). N'écris dans ton rapport aucun mot de passe, jeton ou clé, même fictif ressemblant à un vrai.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-01.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` (10 points validés le 18/12) ; base `develop` (`a122403`), documents non commités.
- Contexte du serveur (relevé en lecture seule le 18/12) : Ubuntu 24.04, 6 processeurs, 5,8 Go de mémoire, **disque 14 Go dont 5,3 Go libres**, Docker absent, accès par VPN puis SSH (port 4222, compte root), **tunnel Cloudflare** (`cloudflared`) géré par le responsable du serveur depuis le tableau de bord Cloudflare, aucun port web ouvert. Nom de domaine pas encore attribué. Dépôt GitHub **public**.
- Code de référence : `docker-compose.yml`, `docker-compose.e2e.yml`, `docker/php/Dockerfile` (développement), `docker/e2e/`, `.github/workflows/ci.yml` et `e2e.yml`, `backend/bootstrap/app.php` (Sanctum `statefulApi`, middlewares), `backend/config/` (session, sanctum, filesystems, queue, logging, mail), `backend/routes/console.php` (tâches planifiées), `backend/app/Jobs/*` (file d'attente), `backend/.env.example`, `frontend/vite.config.ts` (même origine pour l'API), `backend/database/seeders/DemoAccountsSeeder.php`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`, `docs/captures/`, `frontend/recette-*`.

## 2. Références

1. CDC V2 : exigences de disponibilité, fiabilité et sécurité (EXI-DISP-01, EXI-FIA-02, cookies Sanctum et même origine, CDC 9.5, PC-36), stockage privé des CV.
2. `docs/reference/ARCHITECTURE.md` § 9 (environnements, sauvegardes, aucun déploiement un jour d'événement).
3. `docs/DECISIONS.md` : 12/11 (conteneurs Docker sur le serveur) ; **ARCH-01** (questions encore ouvertes) ; 26/11 (CV de 5 Mo).
4. `docs/BACKLOG.md` : T-01.

## 3. Points à vérifier en priorité

- **Sécurité** : aucun port exposé hors `127.0.0.1:8080` ; aucun secret ni CV réel dans une image, le dépôt ou les journaux ; `.env` sur le serveur seulement ; PHP hors root ; confiance au proxy limitée (en-têtes `X-Forwarded-*` falsifiables ?) ; en-têtes de sécurité ; dépôt public.
- **Session et cookies derrière Cloudflare** : même origine, `SESSION_DOMAIN`, `SANCTUM_STATEFUL_DOMAINS`, `SESSION_SECURE_COOKIE`, CSRF, phase tunnel SSH en HTTP puis phase domaine en HTTPS.
- **Fonctionnement complet** : file d'attente (imports, liens), tâches planifiées, stockage des CV et logos (volume), envoi de mails, migrations, caches Laravel, redémarrage après une panne ou un redémarrage du serveur.
- **Ressources** : disque de 14 Go (images, cache de construction, journaux, sauvegardes), mémoire de 5,8 Go, construction sur le serveur.
- **Sauvegarde et restauration** : cohérence (base et fichiers au même moment), chiffrement et garde de la phrase secrète, restauration réellement testée, copie hors serveur.
- **Déploiement et retour arrière** : `deploy.sh`, règle « aucun déploiement le jour d'un événement », passage de la préproduction à la production (remise à zéro, comptes de démonstration supprimés).
- **Vérifications prévues** : suffisent-elles pour être sûr avant d'agir sur le serveur ?
- **Délai** : jour J le 25/12/2026 ; le plan est-il réaliste, et que faudrait-il couper en priorité ?
- Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-01.md`

Première ligne : `# Revue du plan T-01 — Mise en ligne sur le serveur YouCode / 1337`.

En-tête ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable du serveur ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
