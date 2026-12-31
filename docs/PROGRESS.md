# Avancement

## 2026-11-12 — Initialisation technique

- Markdown initiaux analysés : README.md, CLAUDE.md et AGENTS.md.
- Absents au départ : docs/, CDC V2, présentation, tâche courante, décisions et suivi.
- Structure documentaire créée, sans inventer les références métier.
- Squelettes backend/ (Laravel 12) et frontend/ (React 19, TypeScript, Vite, Tailwind, React Router).
- Résolution Composer ciblée PHP 8.4 ; runtime local disponible : PHP 8.5.12.
- MySQL configuré, mode strict Laravel conservé ; aucune migration exécutée.
- Session/cache fichiers et queue synchrone pour démarrer sans base disponible.
- Préfixe API /api/v1 préparé, sans endpoint métier.
- Aucune authentification ni règle métier implémentée. Sanctum, Spatie et Reverb différés.

## Validation

Contrôles exécutés localement le 2026-11-12 :

- `composer validate --strict` : réussi.
- `php artisan test --no-ansi` : 2 tests du squelette réussis, 2 assertions. Ces tests ne couvrent aucune règle métier.
- `php vendor/bin/pint --test` : réussi.
- `php artisan route:list --except-vendor --no-ansi` : seule route applicative listée, page Laravel `/`. Fichier API vide, préfixe configuré.
- Configuration MySQL : `strict => true` vérifié.
- `npm.cmd run lint` : réussi.
- `npm.cmd run build` : vérification TypeScript et compilation Vite réussies.
- Installations Composer/npm : aucune vulnérabilité signalée par les audits automatiques lors de l'installation.

Versions installées : Laravel 12.72.0, React 19.3.1, Vite 8.3.8, Tailwind 4.3.5, React Router 7.18.5. Fichiers de verrouillage générés.

MySQL 8 et PHP 8.4 exact ne sont pas encore validés. Aucun test de connexion MySQL, de migration ou d'interface dans un navigateur n'a été effectué. La résolution Composer cible PHP 8.4.0, mais les tests PHP ont tourné sous PHP 8.5.12 et Node 24.21.0.

Le dossier initial n'est pas un dépôt Git : aucune comparaison git diff ni revue indépendante n'est possible à ce stade.

## 2026-11-12 — Revue du socle et corrections

Revue du socle par rapport au CDC V2 et à l'architecture, puis corrections sans fonctionnalité métier.

- Références déposées dans `docs/reference/` (CDC V2, présentation, architecture).
- Backend : fuseau `Africa/Casablanca` ; locale `fr` ; sessions en base, 720 min ; file d'attente et cache en base ; tests sur MySQL `jobdating_test` ; `composer.json` renommé ; `phpstan.neon` (Larastan niveau 6) ajouté.
- Backend en API seule : suppression de la page welcome, de `resources/js`, `resources/css`, `package.json` et `vite.config.js` ; le test d'exemple vérifie `/up`.
- Frontend : TypeScript en mode strict ; redirection Vite de `/api`, `/sanctum`, `/up` vers Laravel ; suppression des images par défaut.
- Nettoyage : dossier `Microsoft/` supprimé ; recommandations VS Code remplacées.
- Documentation : `DECISIONS.md` réécrit, `BACKLOG.md` créé, `CURRENT_TASK.md` = T-00, pipeline CI fourni dans `docs/ci.yml`.
- `.env` local aligné sur `.env.example` pour ces mêmes clés (fuseau, locale, sessions, file, cache).

Non exécuté : aucun contrôle n'a été relancé après ces corrections (PHP et réseau indisponibles dans l'environnement de revue). À faire avec T-00 : `composer update --lock`, installation des paquets, puis tous les contrôles. Points d'attention : la vérification TypeScript stricte peut faire apparaître des erreurs ; `php artisan test` exige désormais la base `jobdating_test`.

## 2026-11-12 — Dépôt GitHub et Docker de développement

- Dépôt `alaeloula/jobdating` : branches `main` et `develop` protégées (pull request obligatoire, discussions résolues, approbations annulées si nouveau commit, pas de push direct, de force push ni de suppression, administrateurs inclus). Branche par défaut : `develop`. La règle « CI verte obligatoire » sera ajoutée après la première exécution de la CI.
- Branche locale `feature/T-00-socle` créée.
- `docker-compose.yml` : MySQL 8.0 (port 3307, bases `jobdating` et `jobdating_test`) et Mailpit (SMTP 1025, interface 8025). `.env.example`, `.env` local et `phpunit.xml` alignés. Dans la CI, les variables du job (MySQL sur 3306, utilisateur root) restent prioritaires.
- Non exécuté : `docker compose up` et les contrôles restent à lancer sur le poste (T-00).

## 2026-11-12 — T-03 (JD-10) : rôles et permissions

- 5 rôles (`App\Enums\Role`) et 25 permissions (`App\Enums\Permission`), une par ligne de la matrice CDC 3.2.
- Administrateur : chaque permission attribuée explicitement, sans règle « peut tout », pour que ses propres restrictions (CDC 3.1) restent applicables. Validé par le responsable technique.
- Un seul rôle par compte (RG-ACC-06) : `User::setRole()` remplace le rôle ; `assignRole()` refuse un second rôle.
- `RolesAndPermissionsSeeder` idempotent, utilisable en production ; `DatabaseSeeder` ne crée plus de compte de test (EXI-SEC-11).
- Alias de middlewares `role` et `permission`.
- Tests : 125 cellules de la matrice (copie indépendante du CDC), cohérence matrice / code, rôle unique, seeder relancé.

Hors périmètre, à traiter dans les tâches concernées :
- droits limités au périmètre (🔸) : policies écrites avec chaque ressource (T-21, T-23, T-30…) ;
- APP-02 (l'apprenant consulte ses passages) : pas de ligne dans la matrice ; règle « ses propres passages, sans évaluation ni commentaire » dans la policy de T-40 (PC-04, PC-12). Validé par le responsable technique.

Vérification : syntaxe PHP contrôlée localement ; tests, Pint et Larastan exécutés par la CI de la pull request.

### Corrections après la revue indépendante (Codex, PR #3)

Trois constats majeurs confirmés, tous corrigés :
1. Plusieurs rôles attribuables à un compte non enregistré (Spatie diffère l'insertion) : attribution refusée tant que le compte n'est pas enregistré.
2. Contrôle du rôle unique non atomique : contrainte d'unicité `(model_id, model_type)` sur `model_has_roles` (garantie en base, y compris en concurrence) ; contrôles applicatifs dans une transaction avec verrou sur la ligne utilisateur.
3. `syncRoles()` refusé supprimait le rôle actuel : nombre de rôles vérifié avant tout retrait, remplacement dans une transaction.

Tests de régression ajoutés pour chacun des trois cas.

Remarques facultatives de la contre-revue Codex, non traitées :
- le test de la concurrence sur le verrou (deux connexions MySQL simultanées) n'est pas couvert ; la contrainte d'unicité en base reste la garantie ;
- règle pour les factories : créer le compte, puis attribuer le rôle (`afterCreating`, jamais `afterMaking`). Appliquée dans `UserFactory::withRole()` (T-04).

## 2026-11-14 — T-04 (JD-11) : connexion

Décisions du responsable technique (détail dans `DECISIONS.md`) :
- première connexion de l'apprenant non bloquante (écart avec RG-AUTH-13) ; mot de passe généré affiché une fois et envoyé par e-mail ; réinitialisation par l'administrateur pour tous les comptes ; fichier Excel des mots de passe d'import supprimé manuellement ; aucun e-mail aux entreprises. Le CDC sera mis à jour après validation ;
- frontend : TanStack Query, React Hook Form, Zod et `@hookform/resolvers` (validation partielle d'ARCH-02) ;
- accueil de la Direction : tableau de bord de pilotage, lecture seule.

Réalisé :
- migration `users` : `first_name`, `last_name`, `username` (unique), `email` facultatif, `phone`, `activated_at`, `last_login_at`, `deactivated_at`, suppression logique ; `name` et `email_verified_at` retirés ;
- `POST /api/v1/login`, `POST /api/v1/logout`, `GET /api/v1/me` ; Sanctum en mode session (`statefulApi`) ; erreurs JSON en français (401, 403, 404, 419, 422, 429) ;
- refus : identifiants faux (message générique, 422), compte supprimé (traité comme inexistant), désactivé, non activé, sans rôle (403, motif donné seulement après un mot de passe correct) ;
- limiteur `login` (RG-AUTH-01) ; middleware `session.valid` : compte désactivé déconnecté immédiatement, session limitée à 12 h depuis la connexion (RG-AUTH-02) ;
- `Role::homePath()` ; `DemoAccountsSeeder` (APP_ENV=local seulement, non appelé par `DatabaseSeeder`) ;
- `SANCTUM_STATEFUL_DOMAINS` ajouté (`.env.example`) pour le serveur Vite `localhost:5173` ;
- frontend : client API (cookie, CSRF, rejeu après 419, événements 401 / 403), gardes de route par rôle, mise en page avec déconnexion, écran « Connexion », accueils vides par rôle ; configuration Vitest (jsdom).

Hypothèses à confirmer :
- les comptes entreprise et apprenant devront être créés avec `activated_at` renseigné (T-11, T-12, T-13), sinon leur connexion est refusée comme « non activé » ;
- compte sans rôle : connexion refusée (« Votre compte n'a pas de rôle. Contactez l'administration. »), texte non prévu par le CDC ;
- les sous-titres de la maquette (« [Nom du JobDating] ») et le lien « Mot de passe oublié ? » arriveront avec l'événement courant (T-14) et T-05.

Points d'attention :
- les tests backend tournent sous PHP 8.5.12 (Herd n'a pas PHP 8.4) : ENV-01 reste ouvert ;
- tests lents (environ 5 s par test sur MySQL Docker) : piste à étudier séparément ;
- la table `personal_access_tokens` (jetons Sanctum) existe mais n'est pas utilisée (CDC 9.5 : pas de jetons) ;
- `php artisan serve` échoue sur le poste (« Unable to start curl module », PHP 8.5 de Herd) ; contournement par `php -S` depuis `backend/public` (voir `CURRENT_TASK.md`).

Vérification dans le navigateur (14/11, Laravel + Vite en local, compte de démonstration entreprise) : `/pilotage` sans session → connexion ; mauvais mot de passe → « Identifiants incorrects. » ; bon mot de passe → tableau de bord entreprise ; session conservée après rechargement ; `/login` connecté → accueil ; `/pilotage` → accueil entreprise + « Vous n'avez pas accès à cette page. » ; affichage mobile 375 px ; déconnexion → retour à la connexion.

Ajout validé après test fonctionnel (14/11) : photo du campus YouCode (reprise de l'ancienne application) à gauche de l'écran de connexion, à partir de 1024 px seulement. Droit d'utilisation de la photo à confirmer auprès de YouCode.

### Corrections après la revue indépendante (Codex, `docs/reviews/REVIEW-T-04-connexion.md`, 16/11)

Verdict de la revue : « À corriger avant fusion ». Les 7 constats ont été analysés avec le responsable technique (aucun ne contredit les décisions du 14/11), puis corrigés :
1. Limiteur contournable par une variante accentuée (`société` = `societe` pour MySQL) : compteur sur l'id du compte quand il existe, sinon sur l'identifiant normalisé sans accents (`User::findForLogin()` partagé avec la connexion).
2. Déconnexion échouée présentée comme réussie : l'état local n'est effacé qu'après confirmation du serveur (204, ou 401 = session déjà fermée) ; sinon message « La déconnexion a échoué… » et l'utilisateur reste sur la page.
3. Annulation de la migration `users` laissant la table à moitié modifiée : `down()` refuse avant toute modification s'il existe des comptes sans e-mail. Base de développement jetable (aucune donnée réelle, confirmé le 16/11) : l'ancien `name` n'est pas repris, hypothèse documentée dans la migration.
4. Paramètres de la page demandée perdus après connexion : un seul chemin de navigation (`GuestOnly`), chemins internes uniquement ; après une déconnexion volontaire, pas de « page demandée » pour le compte suivant.
5. Identifiant non textuel → erreur 500 : le limiteur ignore les valeurs non textuelles, la validation renvoie 422.
6. Erreur CSRF non traduite hors tests : rendu JSON français sur l'exception HTTP 419 (Laravel convertit `TokenMismatchException` avant les callbacks).
7. Durée de réponse révélant l'existence d'un compte : vérification d'un hash factice (même coût, mis en cache) pour un identifiant inconnu.

Question 2 de la revue : une session sans heure de connexion est désormais refusée ; `Tests\TestCase::actingAs()` renseigne cette heure (`be()` pour simuler l'absence).

Tests de régression ajoutés pour chaque point (backend `tests/Feature/Auth`, frontend `src/auth/auth.test.tsx`), plus un cycle complet connexion → `/me` → déconnexion sans `actingAs`.

### Contre-revue Codex (`docs/reviews/REVIEW-T-04-contre-revue.md`, 16/11)

Verdict : « À fusionner après corrections mineures ». Les 7 constats sont confirmés corrigés (178 tests backend, 461 assertions, et 14 tests frontend confirmés par l'exécution indépendante).

Nouveau constat corrigé : le cache des mutations TanStack conservait l'identifiant, le mot de passe saisi et l'identité renvoyée (le remplacement de `clear()` par `removeQueries()` ne purgeait plus les mutations). Correctif : envois de connexion et de déconnexion non conservés une fois l'écran fermé (`gcTime: 0`) ; après une déconnexion confirmée, mutations terminées supprimées. Tests ajoutés (cas 204 et 401) : 16 tests frontend.

Sessions parallèles d'un compte entreprise (PC-05) : règle confirmée par le responsable technique le 16/11 (voir `DECISIONS.md`). Le test `tests/Feature/Auth/CompanyConcurrentSessionsTest.php` (deux navigateurs, cookies séparés, sessions en base) la vérifie. Il est apparu dans le dossier pendant la revue, sans avoir été écrit par Claude ; contenu relu et conservé.

Reportés, à traiter dans les tâches concernées :
- T-01 (mise en ligne) : proxies de confiance et en-têtes transmis, pour que `$request->ip()` (limiteur) désigne bien le client ; HTTPS, cookies `Secure`, `SANCTUM_STATEFUL_DOMAINS` de production ;
- T-10, T-12 (désactivation par l'administrateur) : supprimer toutes les sessions du compte (table `sessions`), pour qu'une session restée inactive pendant la désactivation ne revienne pas après une réactivation.

## 2026-11-16 — T-06 (JD-13) : journal d'audit

Choix du responsable technique (détail dans `DECISIONS.md`) : écran de consultation inclus (export reporté à T-61) ; connexions journalisées, réussies et refusées ; protection dans le code et dans MySQL ; purge limitée au journal d'audit.

Réalisé :
- migration `audit_logs` (sans clé étrangère vers `users`, pour qu'une suppression de compte ne modifie jamais le journal ; libellés de l'auteur et de l'élément recopiés) et deux déclencheurs MySQL (aucune modification ; suppression seulement au-delà d'un an, tolérance d'un jour pour le fuseau) ;
- `AuditAction`, `AuditCategory`, modèle `AuditLog` (création seule), service `AuditLogger` (secrets exclus, CNIE masquée) ;
- branchements : observateur `UserAuditObserver` (création, modification, désactivation, réactivation, suppression, restauration ; la date de dernière connexion n'est pas journalisée comme modification ; un changement de mot de passe est noté « modifié » sans valeur), `User::syncRoles()` / `assignRole()` (changement de rôle, dans la même transaction), connexion (réussite, refus avec motif), blocage 429 (une fois par blocage), déconnexion ;
- commande `audit:purge`, planifiée chaque jour à 3 h ;
- API `GET /api/v1/audit-logs` (filtres catégorie, auteur, période, élément ; pagination bornée) et `GET /api/v1/audit-logs/filters`, permission `audit.view` ;
- frontend : écran « Journal d'audit » (catégories, auteur, période, tableau, détail avant / après, pagination), lien « Journal d'audit » dans l'en-tête pour l'administrateur ;
- `docker-compose.yml` : option `--log-bin-trust-function-creators=1` (sinon erreur 1419 à la création des déclencheurs, l'utilisateur `jobdating` n'ayant pas le droit SUPER et la journalisation binaire étant active). Conteneur relancé le 16/11, données conservées.

Points d'attention :
- production (T-01) : même option MySQL, ou création des déclencheurs par un compte administrateur ; planificateur Laravel à lancer (`schedule:run` chaque minute) pour la purge ;
- chaque création de compte et attribution de rôle écrit désormais dans le journal, y compris dans les tests et les seeders (auteur « système » = vide).

### Corrections après la revue indépendante (Codex, `docs/reviews/REVIEW-T-06-journal-audit.md`, 16/11)

Verdict : « À corriger avant fusion ». Constats analysés avec le responsable technique :
1. Variantes de noms de mot de passe non filtrées : filtre étendu (`pwd`, `passwd`, `mot de passe`, `mdp`, `pass`, `api key`, `secret`, `token`, `credential`), nom de clé normalisé (casse, accents, séparateurs), à toute profondeur ; la mention de changement de mot de passe devient une note (`note : Mot de passe modifié`). Corrigé.
2. CNIE non textuelle non masquée : **non corrigé, par décision du responsable technique** (masquage conservé pour le texte seulement).
3. Blocage global par IP journalisé une fois par identifiant : chaque limite a sa clé de déduplication (compte + IP, ou IP seule) ; champ `limite` ajouté. Corrigé.
4. Tolérance d'un jour du déclencheur : seuil exact d'un an ; la purge applicative attend un an et un jour. Corrigé (base de développement : migration du journal rejouée le 16/11).

Décisions prises à cette occasion : refus de connexion journalisés seulement pour un compte existant ; auteur « Système » hors requête web (pas d'adresse IP dans ce cas).

Tests de régression ajoutés : variantes de mot de passe, seuil exact et purge, blocage global avec plusieurs identifiants, identifiant inconnu non journalisé, auteur « Système ».

Points notés pour la suite :
- T-01 : compte MySQL de l'application distinct du compte des migrations, sans droit DROP (TRUNCATE contourne les déclencheurs) ; ne jamais annuler la migration du journal en production (`down()` supprime le journal) ;
- T-10 à T-13 et suivantes : les écritures silencieuses (`saveQuietly`) et les mises à jour de masse (`query()->update()`) ne passent pas par l'observateur ; les journaliser explicitement avec `AuditLogger`.

## 2026-11-16 — T-02 (JD-9) : référentiels

Préparation : plan rédigé à partir du CDC (ADM-09), revu deux fois par Codex (`docs/reviews/REVIEW-PLAN-T-02.md`, `REVIEW-PLAN-T-02-contre-revue.md`), version 3 validée par le responsable technique (option : derniers points intégrés sans troisième revue du plan, vérifiés par la revue du code). Décisions du 16/11 dans `DECISIONS.md` : compétences, secteurs, aucune suppression, filière d'une classe corrigible avec confirmation, type d'étiquette, code de filière définitif, journalisation, listes officielles saisies à l'écran.

Réalisé :
- migration des 8 tables (unicités, `active`, `position`, `seed_key`, clé classe → filière) ; modèles `App\Models\Referentials\*` ; énumérations `ReferentialType`, `EvaluationTagType` ;
- `ReferentialService` : chaque écriture et sa ligne d'audit dans une transaction ; ligne verrouillée (`FOR UPDATE`) et contrôles d'utilisation refaits sous ce verrou ; points d'extension `ClassUsage` et `TagUsage` (implémentations provisoires : 0 apprenant, étiquette non utilisée) ;
- `ReferentialController` et routes : `GET/POST /api/v1/referentials/{type}`, `PATCH /{type}/{id}`, `PUT /{type}/order` (`referentials.manage`), `GET /{type}/options` (tout connecté) ; aucune suppression ;
- confirmation de filière : `confirmer_changement_filiere` strictement booléen (sinon 422) ; 409 `class_in_use` avec le nombre recalculé par le serveur ; aucun champ modifié ni journal en cas de refus ;
- journal : catégorie « Référentiels » (7 catégories), actions explicites, libellé de la valeur (`HasAuditLabel`) ;
- `ReferentialsSeeder` (appelé par `DatabaseSeeder`) : clés fixes, rattachement technique des homonymes sans clé, créations journalisées « Système », relance sans effet ;
- frontend : écran « Référentiels » (8 onglets, ajout, modification, désactivation, ordre, étiquettes par type, code de filière en lecture seule, confirmation « N apprenants changeront de filière »), lien d'en-tête pour `referentials.manage` ; `ApiError.payload` pour lire `learners_count`.

Points d'attention :
- T-12 / T-13 / T-31 : brancher `ClassUsage` et `TagUsage` et prendre le même verrou de ligne lors des affectations ; écrire alors les tests de simultanéité sur MySQL ;
- tests : le point d'extension est résolu à chaque contrôle (pas d'injection dans le constructeur), car Laravel réutilise le contrôleur entre les requêtes d'un même test.

Revue du code par Codex (`docs/reviews/REVIEW-T-02-referentiels.md`, verdict « À fusionner après corrections mineures »), corrections :
- constat 1 : une modification partielle d'étiquette (type seul) vers un libellé déjà présent dans l'autre groupe donnait une erreur 500 ; l'unicité porte maintenant sur le couple type + libellé **effectif** (le champ absent reprend sa valeur actuelle), d'où un 422 avec un message clair ;
- constat 2 : `PUT /order` acceptait un objet JSON ; règle `list` sur `ids` (422) et positions comptées par le service, jamais tirées des clés reçues ;
- tests ajoutés : régression des deux constats, échec du journal qui annule la modification et le réordonnancement, déplacement d'une valeur dans l'écran (↑ / ↓).

## 2026-11-17 — T-05 (JD-12) : activation, oubli et changement du mot de passe

Préparation : plan rédigé à partir du CDC (AUTH-02, AUTH-03), revu par Codex (`docs/reviews/REVIEW-PLAN-T-05.md`, « Plan à revoir »), version 2, contre-revue (`REVIEW-PLAN-T-05-contre-revue.md`, 3 points), version 3 validée par le responsable technique sans troisième revue du plan (les 3 points sont à vérifier dans la revue du code). Décisions du 17/11 dans `DECISIONS.md` (« Mots de passe (T-05) »).

Réalisé :
- règle `App\Rules\StrongPassword` (10 à 64 caractères, au plus 72 octets à cause de bcrypt, refus des 10 000 mots de passe courants) ; liste `backend/resources/security/common-passwords.txt` : SecLists, `Passwords/Common-Credentials/10k-most-common.txt`, commit `913b327`, licence MIT ; liste absente → erreur (jamais de validation silencieuse) ;
- table `password_tokens` et `PasswordTokenService` : SHA-256 seul, unicité `(user_id, type)`, verrou du compte puis du lien, relecture sous verrou, tout ou rien, expiré si `now >= expires_at` (horloge PHP), commande planifiée `password-tokens:purge` (03:15) ;
- demandes publiques `POST /password/forgot` et `POST /activation/resend` : validation, limites (1 / min par adresse, clé calculée par MySQL avec `WEIGHT_STRING` sans lire `users` ; 10 / min par IP ; budget commun), une tâche chiffrée `SendPasswordLink`, 202 identique ; la tâche cherche le compte, décide, crée le jeton et envoie aussitôt (`sendNow`) ; reprise avec nouveau jeton seulement en cas d'échec de remise ; journal « lien remis » par la tâche séparée `RecordLinkSent` (jamais de second envoi) ; `account.link_email_failed` après 3 échecs de remise ;
- activation `POST /activation/check` et `POST /activation` (connexion automatique par `SessionOpener`, désormais partagé avec `LoginController`) ; réinitialisation `POST /password/reset/check` et `POST /password/reset` (toutes les sessions fermées, pas de connexion automatique) ; jeton toujours dans le corps, jamais dans une adresse ; `Cache-Control: no-store` ; 10 / min par IP ; un autre compte connecté est déconnecté par le serveur ;
- changement `PUT /me/password` (5 rôles, mot de passe actuel exigé, nouveau différent de l'actuel, 5 / min par compte, autres sessions fermées, identifiant de session renouvelé, heure de connexion conservée, liens de réinitialisation annulés) ;
- journal : 6 actions (« Comptes »), `AuditLogger::record(..., visitor: true)` pour « Visiteur non connecté », observateur neutralisé pendant ces opérations (`User::withoutAccountAudit`) ;
- e-mails en français (`PasswordLinkNotification`, `lang/fr.json` pour le pied de page), lien `{FRONTEND_URL}/activation#jeton` ou `/reinitialiser#jeton` (nouvelle variable `FRONTEND_URL`) ;
- frontend : lien « Mot de passe oublié ? », lien « Recevoir un nouveau lien d'activation » après `account_not_activated`, pages `/activation`, `/mot-de-passe-oublie`, `/reinitialiser`, `/profil` ; jeton lu dans le fragment, retiré de l'adresse, gardé seulement dans l'état du composant (conservé après 422 / 429 / réseau) ; aucun jeton ni mot de passe dans le cache TanStack ; bandeau « Vous êtes connecté en tant que … » ; purge des données client au changement d'identité (`auth/session.ts`, aussi utilisé par la déconnexion).

Vérification navigateur (17/11, comptes fictifs `recette.apprenant@` et `recette.cme@jobdating.test` créés dans la base de développement) : oubli → e-mail en français dans Mailpit → lien → mot de passe courant refusé puis accepté avec le même lien → connexion avec le nouveau mot de passe ; « Mon profil » à 375 px, changement du mot de passe, session conservée ; activation du compte CME alors que l'apprenant était connecté (bandeau, déconnexion, accueil CME) ; journal vérifié en base.

Points d'attention :
- en local, `php artisan queue:work` doit tourner pour envoyer les e-mails ; la première remise à Mailpit a pris 26 s sur ce poste (connexion SMTP lente de PHP 8.5 sous Windows, comme `php artisan serve`, ENV-01) ;
- tests de simultanéité réelle (deux connexions MySQL en parallèle) non écrits : les tests couvrent les verrous et l'unicité de façon séquentielle ; à faire si un banc multi-processus est mis en place ;
- contrats pour T-10 à T-12 : voir `CURRENT_TASK.md`.

Contrôles (17/11) : Pint et PHPStan sans erreur ; suite backend complète **304 tests réussis, 1272 assertions** (code de sortie 0) ; frontend : lint, 43 tests et build réussis. Une première exécution complète s'était arrêtée sur une erreur fatale (faux journal du test T-02 sans le nouveau paramètre `visitor` de `AuditLogger::record`) : signature du test corrigée, suite relancée en entier.

Revue du code par Codex (`docs/reviews/REVIEW-T-05-mot-de-passe.md`, verdict « À corriger avant fusion », 5 constats). Décision du responsable technique (17/11) : corriger tout de suite ce qui a un impact sur les développements suivants, reporter les cas rares sans impact dans `docs/ERREURS_A_CORRIGER.md` (tâche T-49, avant la recette).
- constat 1 (Majeur), **corrigé** : le changement depuis le profil vérifiait le mot de passe actuel sur l'objet chargé en début de requête ; toutes les vérifications portent maintenant sur la ligne relue sous verrou, dans la transaction ; le modèle du garde reçoit les valeurs enregistrées (empreinte de session) ; test d'une réinitialisation intercalée ;
- constat 3 (Majeur), **corrigé** : activation et ouverture de session (avec son journal) dans la même transaction ; en cas d'échec, tout est annulé, la session commencée est refermée et le lien reste utilisable ; test d'échec du seul journal de connexion ;
- constats 2, 4 et 5 : reportés (E-01, E-02, E-03 de `ERREURS_A_CORRIGER.md`).

Décision du 17/11 « Compte entreprise : changement du mot de passe sans déconnexion des autres recruteurs » (`DECISIONS.md`) : `SessionRevoker::afterPasswordChange()` ferme les autres sessions (RG-AUTH-12) sauf pour un compte entreprise, dont les autres sessions sont conservées avec l'empreinte du nouveau mot de passe (clé `password_hash_web` mise à jour dans leur contenu, sinon le middleware `AuthenticateSession` de Sanctum les déconnecterait) ; journal « Autres sessions conservées (compte entreprise) » ; la réinitialisation (`closeAll`) ferme toujours tout, entreprise comprise. Écran « Mon profil » : message adapté pour l'entreprise. Tests : un rôle non entreprise (autre session fermée), entreprise (autres recruteurs toujours connectés, nouveau mot de passe seul valable), fermeture complète toujours valable pour une entreprise. Limite : une requête d'un autre recruteur en cours au même instant peut réécrire sa session avec l'ancienne empreinte et le déconnecter (rare, il se reconnecte).

Contrôles après les corrections de la revue et la décision entreprise (17/11) : Pint et PHPStan sans erreur ; suite backend complète **308 tests réussis, 1302 assertions** (code de sortie 0) ; frontend : lint, 43 tests et build réussis. Durée locale de la suite ≈ 29 min contre ≈ 2 min pour tout le pipeline en CI : lenteur propre au poste (Windows, PHP 8.5, MySQL dans Docker), à mesurer avec ENV-01.

Contre-revue Codex (`docs/reviews/REVIEW-T-05-contre-revue.md`, « À corriger avant fusion ») : constats 1 et 3 confirmés corrigés ; E-01 à E-03 jugés fidèles et leur report accepté ; **nouveau constat 6 (Majeur), corrigé** : la conservation des sessions entreprise mettait à jour l'empreinte de toutes les autres sessions, y compris une session révoquée par une réinitialisation puis réécrite tardivement, qui redevenait valable. `SessionRevoker` ne met plus à jour que les sessions dont l'empreinte correspond au mot de passe en vigueur juste avant le changement (formats HMAC et brut de Sanctum, comparaison `hash_equals`) ; les sessions périmées ou illisibles sont supprimées ; l'ancien hachage reste en mémoire, jamais journalisé. Test : réinitialisation → réécriture tardive → changement par un recruteur → l'ancien client reste refusé, le collègue reste connecté.

Mesure de la lenteur des tests locaux (17/11) : chaque requête SQL prend ≈ 44 ms en test contre 0,5 ms attendu ; cause confirmée : requêtes préparées réelles (réglage Laravel, 2 échanges par requête) entre PHP sous Windows et MySQL dans Docker (délai réseau d'environ 40 ms sur le second échange) ; mêmes requêtes en mode « émulé » (1 échange) : 0,5 ms. Le seeder des rôles et permissions (105 requêtes) coûte à lui seul ≈ 4,7 s par test. Piste : faire tourner PHP dans WSL ou Docker à côté de MySQL (ENV-01), plutôt que changer le mode des requêtes (comportement des types différent de la CI).

Contrôles après la correction du constat 6 (17/11) : Pint et PHPStan sans erreur ; suite backend complète **309 tests réussis, 1312 assertions** (code de sortie 0).

## 2026-11-18 — ENV-01 : tests du backend dans Docker (PHP 8.4)

Cause mesurée le 17/11 : chaque requête des tests vers MySQL dans Docker prenait ≈ 45 ms depuis PHP sous Windows (requêtes préparées en deux échanges, délai réseau ≈ 40 ms) ; suite complète ≈ 29 min.

Réalisé (branche `chore/ENV-01-php-docker`) :
- `docker/php/Dockerfile` : image `php:8.4-cli`, extensions de la CI (`pdo_mysql`, `mbstring`, `intl`, `zip`), Composer, OPcache en ligne de commande sans revérification des fichiers (chaque `docker compose run` est un nouveau processus) ;
- `docker-compose.yml` : service `php` (profil « outils », ne démarre pas avec `up`), dossier `backend/` partagé, MySQL joint par le réseau Docker (`mysql:3306`, prioritaire sur `.env` et `phpunit.xml`).

Mesures dans Docker : requête préparée ≈ 1 ms (au lieu de 45) ; test courant ≈ 0,4 s (au lieu de 5,7) ; premier test ≈ 28 s (création de la base de test, une seule fois) ; **suite complète 309 tests réussis, 1312 assertions, en 308 s (≈ 5 min, 6 min avec le démarrage du conteneur) au lieu de 29 min** ; Pint réussi ; PHPStan sans erreur (≈ 4 min dans le conteneur, à cause du dossier partagé avec Windows : il peut rester lancé sous Windows).

Commandes :
- `docker compose run --rm php php artisan test`
- `docker compose run --rm php vendor/bin/pint --test`

ENV-01 : réglé pour les tests (PHP 8.4, comme la CI) ; reste ouvert pour le site local, encore en PHP 8.5 sous Windows.

CI (18/11) : audit npm séparé en deux étapes (production bloquant, outils de développement informatif), à cause de la faille GHSA-fc5q-39xc-vjpf de `picomatch` sans correctif (décision technique du 18/11 dans `DECISIONS.md`).

## 2026-11-18 — T-10 (JD-15) : gestion des comptes de l'équipe

Mode de revue choisi par le responsable technique : pas de revue du plan, une revue du code par Codex. Réponses du 18/11 : écran limité aux comptes CME, Direction et administrateur (entreprises T-11, apprenants T-12) ; suppression et restauration incluses (absentes de la maquette) ; on ne peut ni supprimer, ni désactiver, ni changer le rôle de son propre compte, et il reste toujours au moins un administrateur actif ; réinitialisation par l'administrateur (mot de passe généré affiché une fois, avec « Copier », et envoyé par e-mail) ; photo hors périmètre.

Réalisé :
- `StaffAccountService` : création (compte non activé, mot de passe inutilisable, lien d'activation après validation de la transaction), modification (rôle unique), désactivation / réactivation, suppression logique / restauration, renvoi du lien, réinitialisation ; ligne du compte relue sous verrou ; protections (propre compte, dernier administrateur actif, administrateurs verrouillés pendant le contrôle) ; désactivation et suppression : sessions fermées et liens annulés (RG-ACC-05) ;
- `PasswordGenerator` : 16 caractères sans caractères ambigus, conformes à `StrongPassword` (réutilisable par T-11 / T-12) ; `GeneratedPasswordNotification` mise en file chiffrée, après validation ;
- API `/api/v1/users` (permission `users.manage`, administrateur seul) : liste paginée (25) avec recherche, filtres rôle et statut (« Supprimés » à part), création, modification, désactivation, réactivation, suppression, restauration, renvoi du lien, réinitialisation (`Cache-Control: no-store`) ; un compte entreprise ou apprenant est traité comme inexistant (404) ;
- journal : actions existantes (création, modification, rôle, désactivation, réactivation, suppression, restauration) ; réinitialisation : `account.password_reset` avec l'administrateur comme auteur, note « Réinitialisé par l'administrateur », jamais le mot de passe ;
- écran « Comptes CME et Direction » (`/comptes`, maquette admin-10) et lien « Comptes » pour `users.manage` ; mot de passe réinitialisé gardé hors du cache TanStack.

Contrôles (18/11) : tests T-10 20 réussis (Docker) ; frontend lint, 50 tests et build réussis ; navigateur avec le compte administrateur de démonstration : liste, création d'un compte fictif `recette.direction@jobdating.test` (e-mail d'activation dans Mailpit), réinitialisation du compte fictif `recette.cme@` (mot de passe affiché une fois, e-mail reçu).
Suite backend complète dans Docker : **329 tests réussis, 1503 assertions**, ≈ 4 min ; Pint et PHPStan sans erreur.

Revue du code par Codex (`docs/reviews/REVIEW-T-10-utilisateurs.md`, « À corriger avant fusion »), toutes corrigées (choix du responsable technique : pas de contre-revue) :
- constat 1 (Majeur) : une invitation d'administrateur non activée comptait comme administrateur actif ; seuls les administrateurs activés, non désactivés, non supprimés comptent ; retirer une invitation n'est plus bloqué ; test ;
- constat 2 (Mineur) : interblocage MySQL quand deux administrateurs agissent l'un sur l'autre ; transactions rejouées jusqu'à 3 fois (`DB::transaction(…, 3)`), règle réévaluée sur l'état relu ; non testé en parallèle réel (deux processus) ;
- constat 3 (Mineur) : un échec de chargement affichait « Aucun compte. » ; message « La liste des comptes n'a pas pu être chargée » et bouton « Réessayer » ; test ;
- constat 4 (Mineur) : la recherche « 0 » était ignorée (`empty()`) ; test.

Contrôles : tests T-10 22 réussis ; suite complète dans Docker **331 tests réussis, 1508 assertions** (≈ 4 min) ; Pint, PHPStan, lint, 51 tests frontend et build réussis.

## 2026-11-19 — T-11 (JD-16) : entreprises

Préparation : plan (`docs/tasks/PLAN-T-11.md`) revu par Codex (`docs/reviews/REVIEW-PLAN-T-11.md`, « Plan à revoir » : version des fiches, atomicité du logo, propositions d'identifiant, valeurs inactives, identité du compte), version 2 validée par le responsable technique sans contre-revue du plan. Décisions du 19/11 : événement et emplacement reportés à T-14 (emplacement facultatif) ; CME : profils recherchés (et emplacements dans T-14) ; logo inclus ; import → T-13, export → T-61 ; désactivation sans suppression ; présentation modifiable par l'entreprise ; RG-ENTR-08 remplace PC-14 (`DECISIONS.md`) ; « Fiche imprimée » = confirmation par l'administrateur.

Réalisé :
- tables `companies`, `company_filiere`, `company_competence`, `company_recruiters` ; modèles `Company`, `CompanyRecruiter` ;
- permissions `companies.manage` (administrateur) et `companies.profiles.manage` (administrateur, CME) ; matrice mise à jour ;
- `UsernameSuggester` (RG-ENTR-04 : nom simplifié, chiffre en cas de doublon, comptes supprimés compris, toujours 3 à 50 caractères) ; `CompanyService` : création (compte entreprise activé, mot de passe généré renvoyé une fois avec la version de la fiche, aucun e-mail), modification (secteur inactif conservé, nouveau secteur actif exigé), logo (validé avant tout effet, stocké avant la transaction, supprimé si elle échoue, ancien supprimé après validation ; stockage **privé** servi par `GET /companies/{id}/logo` aux utilisateurs autorisés, au lieu d'un stockage public : aucun lien symbolique à créer), désactivation / réactivation (sessions fermées), réinitialisation (toutes les sessions fermées, nouvelle version, aucun e-mail), confirmation d'impression liée à la version courante (409 pour une ancienne fiche, idempotente), profils recherchés (nouvelle valeur active exigée, association devenue inactive conservée) ;
- API `/api/v1/companies` (liste, fiche, proposition d'identifiant, création multipart, modification, logo, désactivation, réactivation, réinitialisation, confirmation d'impression, profils) et `/api/v1/me/company` (présentation de l'entreprise connectée) ;
- journal : catégorie « Entreprises » (8 catégories) et actions `company.created`, `company.updated`, `company.profiles_updated`, `company.credentials_printed` ; réinitialisation journalisée sur le compte avec l'administrateur comme auteur ;
- frontend : écran « Entreprises » (`/entreprises`, administrateur et CME), formulaire (maquette admin-04 sans événement), fiche de connexion imprimable (admin-05, feuille d'impression limitée à la fiche), profils recherchés avec le bandeau et recruteurs en consultation, « Présentation » dans « Mon profil » de l'entreprise ; `apiRequest` accepte un `FormData` ;
- `DemoAccountsSeeder` : fiche « Entreprise Démo » pour le compte `entreprise-demo`.

Passage de relais à T-14 : les entreprises créées par T-11 (dont la démonstration) n'ont aucune participation ; T-14 doit permettre leur première participation et garder l'emplacement facultatif. Le critère ADM-02 « apparaît parmi les participants » est différé.

Contrôles (19/11) : tests T-11 23 réussis (Docker) ; frontend lint, 56 tests et build réussis ; navigateur (administrateur de démonstration) : création d'une entreprise fictive « Recette Société Fictive » (identifiant `recette-societe-fictive` proposé), fiche affichée, impression confirmée (« Imprimée »).
Suite backend complète dans Docker : **364 tests réussis, 1719 assertions** (≈ 5 min) ; Pint et PHPStan sans erreur.

Revue du code par Codex (`docs/reviews/REVIEW-T-11-entreprises.md`, 3 constats). Décisions du responsable technique (19/11) :
- constat 1 (nettoyage des logos et transaction englobante) : corrigé ; l'ancien logo est supprimé après le commit final (`DB::afterCommit`), le nouveau est supprimé si la transaction englobante est annulée (`DB::afterRollBack` enregistré avant la transaction interne) ; utile pour T-13 (import dans une transaction) ;
- constat 2 (état « impression confirmée » réutilisé par la fiche suivante) : corrigé, la fiche est remontée pour chaque version ;
- constat 3 (profils ignorés à la création), option (a) : profils refusés à la création (422), saisis ensuite par « Profils recherchés » ; plan mis à jour.
Après la recette du responsable technique : logo rond de 48 px (ou initiales) et profils recherchés en badges dans la liste.
Contrôles après corrections (19/11) : Pint et PHPStan sans erreur ; frontend lint, 58 tests et build réussis ; suite backend complète dans Docker : 366 tests : 365 réussis, 1 échec (`test_profils_refuses_a_la_creation` : la règle `prohibited` accepte une liste vide) ; correction par la règle `missing` (champ refusé dès qu'il est envoyé, même vide), puis `tests/Feature/Companies` relancé : **25 tests réussis** (suite complète non relancée après ce changement limité à la validation de `store`). Contre-revue Codex : `docs/reviews/PROMPT-CODEX-CONTRE-REVUE-T-11.md`.

Contre-revue Codex (`docs/reviews/REVIEW-T-11-contre-revue.md`, « À fusionner après corrections mineures ») : constats 2 et 3 corrigés, constat 1 partiellement corrigé. Décisions du responsable technique (19/11) :
- constat 4 (fichier orphelin avec deux niveaux de transaction englobante), option (a) : la double suppression après un échec interne est corrigée (suppression du nouveau fichier exécutée une seule fois, partagée entre le `catch` et le rappel d'annulation) ; le cas « niveau intermédiaire validé puis niveau supérieur annulé » est un **passage de relais à T-13** (ci-dessous) ;
- constat 5 : initiales affichées si le logo ne se charge pas ;
- constat 6 : contraste renforcé de « Aucun profil recherché » et des badges inactifs (`slate-600`) ;
- défaut trouvé pendant la recette du responsable technique (non signalé par les revues) : le message d'erreur du logo restait affiché après le choix d'un autre fichier ; il disparaît désormais dès qu'un nouveau fichier est choisi.

Passage de relais à T-13 (import des entreprises) : si l'import appelle `CompanyService::create()` ou `replaceLogo()` sous **deux** niveaux de transaction englobante, et que le niveau intermédiaire est validé puis le niveau supérieur annulé, le nouveau logo reste orphelin sur le disque privé (données et ancien logo corrects). T-13 doit soit appeler le service sous un seul niveau englobant, soit étendre le nettoyage, et ajouter un test de ce scénario (contre-revue Codex T-11, constat 4).

Contrôles après la contre-revue (19/11) : Pint et PHPStan sans erreur ; frontend lint, **60 tests** et build réussis (les 2 nouveaux tests échouent sans les corrections) ; suite backend complète dans Docker : **367 tests réussis, 1741 assertions** (≈ 4 min 30).

## 2026-11-19 — Navigation de l'interface (branche `chore/ui-navigation`, hors backlog)

Demande du responsable technique après la recette de T-11 : rendre la navigation plus lisible. Décisions du 19/11 : suivre les maquettes plutôt que des menus groupés (admin-01, entreprise-01, entreprise-ordi-01, apprenant-01) ; seuls les écrans déjà développés apparaissent (chaque tâche ajoutera son lien) ; icônes dessinées en SVG, **sans nouvelle dépendance** ; libellés des maquettes (« Entreprises participantes », « Comptes CME et Direction », « Profil entreprise »).

Réalisé (frontend seulement, aucun changement de droits ni d'API) :
- administrateur, CME, Direction : barre latérale (« JobDating » ramène à l'accueil ; nom, rôle, « Mon profil » et « Se déconnecter » en bas) ; sur mobile, ouverture par le bouton ☰, fermeture par un lien, « Fermer le menu », Échap ou un clic à côté ;
- entreprise : barre latérale avec icônes sur ordinateur, onglets en bas sur mobile (même navigation) ; déconnexion en haut sur mobile, en bas de la barre sur ordinateur ;
- apprenant : onglets en bas sur toutes les tailles (aucune maquette sur ordinateur : hypothèse validée par le responsable technique) ; « Mon profil » et déconnexion dans le menu du compte (initiales en haut à droite), car les maquettes ne les montrent pas ;
- « Entreprises » : la colonne de droite n'apparaît que lorsqu'un formulaire ou une fiche est ouvert.

Hypothèses : sous-titres « Espace CME » et « Espace Direction » (seul « Administration » figure sur la maquette admin-01) ; le titre de la page reste « Entreprises » alors que le lien s'appelle « Entreprises participantes » (la notion de participation arrive avec T-14). Hors périmètre : encadré de l'événement et compteur de « Mes passages » (entreprise-ordi-01), en attente de T-14 et des passages.

Contrôles (19/11) : frontend lint, **70 tests** (dont 10 de navigation : liens par rôle, lien actif, menu mobile, menu du compte) et build réussis ; navigateur (administrateur de démonstration) : barre latérale à 1 280 px, menu ☰ à 766 px. Espaces entreprise et apprenant non vérifiés dans le navigateur (couverts par les tests).

Revue du code par Codex (`docs/reviews/REVIEW-UI-NAVIGATION.md`, « À fusionner après corrections mineures »). Décisions du responsable technique (19/11) :
- constat 1 (menu ouvert qui cache le message d'échec de déconnexion) : corrigé, le menu ☰ ou le menu du compte se referme en cas d'échec et le focus revient à son bouton ;
- constat 2 (menu du compte de l'apprenant rouvert après un aller-retour entre pages) : corrigé, les menus sont réellement refermés à chaque changement de page ;
- débordement horizontal de « Entreprises » à 375 px (défaut antérieur, signalé par Codex) : reporté dans `docs/ERREURS_A_CORRIGER.md` (E-04, T-49).

Contrôles après corrections (19/11) : frontend lint, **72 tests** (dont 12 de navigation ; les nouveaux scénarios échouent sans les corrections) et build réussis.

## 2026-11-19 — T-12 (JD-17) : apprenants

Préparation : plan (`docs/tasks/PLAN-T-12.md`) revu par Codex (`docs/reviews/REVIEW-PLAN-T-12.md`, « Plan à revoir » : raccord `ClassUsage`, CNIE dans les filtres journalisés, liens après changement d'e-mail, contrat des actions en masse) ; version 2 contre-revue (`docs/reviews/REVIEW-PLAN-T-12-contre-revue.md`, « Plan validé après corrections mineures ») ; version 2.1 (ancrage de la règle CNIE, action fixée par la route, cas 0 / 0) appliquée sans nouvelle contre-revue. Décisions du 19/11 dans `DECISIONS.md` (« Apprenants (T-12) », COMP-01 tranché).

Réalisé :
- tables `learners` (CNIE unique, campus, promotion, classe, identifiant CME unique facultatif) et `learner_competence` (sans niveau) ; modèle `Learner` ; règle `App\Support\Cnie` (espaces retirés, majuscules, `\A[A-Z0-9]{5,30}\z`) ;
- `LearnerClassUsage` branché à la place de `NoClassUsage` (supprimé) : le changement de filière d'une classe compte toutes les fiches (actives, désactivées, supprimées) ;
- permission `learners.competences.manage` (administrateur, CME) ; routes `/learners` limitées aux **rôles** administrateur, CME et Direction (l'entreprise, qui a `learners.view` pour T-23, reçoit 403) ;
- `LearnerService` : création (compte activé, mot de passe affiché une fois et envoyé par e-mail de **création** après la validation finale), modification (référentiel inactif conservé, nouveau actif exigé ; liens annulés si l'e-mail change), réinitialisation (sessions fermées, e-mail de réinitialisation), désactivation / réactivation, suppression logique / restauration (sessions et liens coupés, désactivation conservée), compétences ; **ordre de verrouillage classes → compte → fiche**, opération recommencée si la classe a changé pendant l'attente ;
- actions en masse : sélection par identifiants **ou** filtres, comptage `{ selected, eligible }`, exécution avec le nombre confirmé, 409 sans écriture ni journal, 0 / 0 sans effet, limite 2 000, action fixée par la route ; journal par compte et synthèse sans recherche libre ;
- recherche par `POST /learners/search` (CNIE hors des adresses) ; **CNIE complète pour l'administrateur, la CME et la Direction** (liste, fiche, recherche), **jamais pour une entreprise** (décision du 19/11 prise pendant la revue du code, qui remplace le masquage et la journalisation de chaque consultation : permission `learners.view_cnie` donnée à la CME et à la Direction) ; téléphone et identifiant CME : administrateur seulement ;
- journal : catégorie **« Apprenants »** (9 catégories) ; actions `learner.created`, `learner.updated`, `learner.competences_updated`, `learner.bulk_deactivated`, `learner.bulk_competence_added` ; CNIE toujours masquée dans le journal ;
- `GeneratedPasswordNotification` à deux motifs (création, réinitialisation) ;
- frontend : écran « Apprenants » (`/apprenants`, lien après « Entreprises participantes ») : filtres (options historiques), sélection « tout le filtre » vidée à chaque changement, confirmation « N sélectionné(s), dont M concerné(s) », nouvelle confirmation après 409, formulaire (valeur inactive conservée, filière déduite), mot de passe affiché une fois hors cache, compétences ; CME : compétences seulement ; Direction : lecture seule ;
- `DemoAccountsSeeder` : fiche de `apprenant.demo@jobdating.test` (CNIE fictive) si un campus, une promotion et une classe actifs existent, sinon ignorée avec un message.

Limites et points à signaler :
- la concurrence sur MySQL est vérifiée par l'**ordre des requêtes de verrouillage** (classe verrouillée avant le compte, par identifiant croissant), pas par un vrai test à deux connexions simultanées ;
- **mesure H2** faite par Codex pendant la revue : désactivation de 2 000 comptes (sessions, liens, journal) en **12,7 s** en local, hors trajet HTTP ;
- le faux de `Notification` ne tient pas compte de `afterCommit` : le test « aucune notification après annulation » utilise la vraie file `database`.

Passages de relais : T-13 (même règle CNIE, même ordre de verrouillage — toutes les classes de l'import par identifiant croissant —, liens annulés si l'e-mail change, e-mails à la validation finale) ; T-14 (inscription des apprenants à l'événement) ; T-20 (état du CV dans la fiche) ; T-23 / T-24 (routes entreprise distinctes, sans CNIE ni téléphone) ; T-40 (compétences actives seulement).

Contrôles (19/11) : Pint et PHPStan sans erreur ; tests T-12 réussis (Docker) : 33 dans `LearnerTest` et 1 pour les données de démonstration ; suite backend complète dans Docker : **406 tests réussis, 2040 assertions** (≈ 4 min 20, code de sortie 0) ; frontend lint, **78 tests** et build réussis ; navigateur (administrateur de démonstration, avant la décision sur la CNIE) : liste et fiche affichées.

Revue du code par Codex (`docs/reviews/REVIEW-T-12-apprenants.md`, « À corriger avant fusion », faite sur la version où la CNIE était encore masquée). Décisions du responsable technique (19/11) : tout corriger.
- constat 1 (requête sans `ids` ni `filters` traitée comme « tous les apprenants ») : refusée (422) pour le comptage et les deux actions, sans écriture ni journal ; `filters: {}` reste la demande explicite de tous les apprenants visibles ; la synthèse indique le mode (« apprenants cochés » ou « filtre ») ;
- constat 2 (ajout de compétence en masse sans verrou des comptes) : comptes verrouillés d'abord, par identifiant croissant, puis fiches ; éligibilité relue sous ces verrous (compte supprimé entre-temps → 409) ; verrou **partagé** sur la compétence ;
- constat 3 (réponse de comptage tardive qui rouvrait la confirmation) : toute réponse arrivée après une annulation, un changement de sélection ou une nouvelle demande est ignorée ;
- constat 4 (recherche en erreur affichée comme une liste vide) : message d'erreur et bouton « Réessayer » ;
- constat 5 (retour à la ligne ou tabulation retirés de la CNIE par `TrimStrings`), option (a) : le champ `cnie` est exclu de `TrimStrings` (`bootstrap/app.php`) ; seuls les espaces sont retirés, tout autre caractère est refusé par l'API (décision 9).

Contrôles après la décision CNIE et les corrections (19/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **410 tests réussis, 2073 assertions** (≈ 3 min 45, code de sortie 0), dont 37 dans `LearnerTest` ; frontend lint, **80 tests** et build réussis.

Contre-revue Codex (`docs/reviews/REVIEW-T-12-contre-revue.md`, « À fusionner après corrections mineures ») : les 5 constats et la décision CNIE sont validés. Deux nouveaux constats mineurs, corrigés (décision du responsable technique du 19/11) :
- constat 6 (ajout individuel de la même compétence pendant un ajout en masse : erreur 500 au lieu de 409) : associations relues en lecture verrouillée avant le recomptage ; test sur la même connexion (le scénario à deux connexions a été rejoué par Codex) ;
- constat 7 (anciennes lignes `learner.cnie_viewed` qui rendaient le journal illisible) : action gardée comme valeur **historique** (« CNIE consultée (ancienne version) »), plus jamais écrite ; test avec une ancienne ligne.

Contrôles finaux (19/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **412 tests réussis, 2084 assertions** (≈ 5 min, code de sortie 0) ; frontend : **80 tests** réussis.

## 2026-11-20 — T-13 (JD-18) : import des apprenants (fichier YouCode School Admin)

Préparation : plan (`docs/tasks/PLAN-T-13.md`) revu par Codex (`docs/reviews/REVIEW-PLAN-T-13.md`, « Plan à revoir », 6 constats majeurs) ; version 2 contre-revue (`docs/reviews/REVIEW-PLAN-T-13-contre-revue.md`, « Plan à revoir », 3 points majeurs et 1 mineur) ; version 2.1 appliquée sans nouvelle contre-revue (décision du 20/11). Format du fichier réel observé sur un export fourni par le responsable technique (données réelles jamais copiées ni utilisées). Décisions du 20/11 dans `DECISIONS.md` (« Import des apprenants (T-13) », classe choisie avant l'import).

Réalisé :
- dépendance **OpenSpout 5.15.3** (accord du responsable technique) ; extension **`pcntl`** ajoutée à l'image Docker PHP (délai des tâches de file) ;
- lecture CSV (virgule ou point-virgule, BOM) et XLSX, en-têtes en ligne 1 ou 2 ; colonnes ignorées jamais copiées ; cellules non texte et formules refusées (« Valeur non admise ») ; limites 1 000 lignes, 5 Mo, 50 Mo décompressés, 50 000 chaînes partagées ; fichiers intermédiaires d'OpenSpout dans un dossier privé supprimé aussitôt (`App\Support\PrivateTemp`) ;
- aperçu (`LearnerImportPlanner`) : campus et promotion choisis, **classe lue sur chaque ligne** (v2.2, ci-dessous) ; motifs de rejet sans CNIE ni e-mail ; à créer, à mettre à jour, inchangés, rejetés ; **empreinte** par ligne ;
- confirmation (fichier relu, 409 si l'aperçu a changé, **clé de confirmation** idempotente, autre empreinte avec la même clé refusée), mise en file **après** la validation, message de file = identifiant seul ;
- traitement (`LearnerImportRunner`, tâche `ProcessLearnerImport` sur la connexion `database-imports`, `retry_after` 900 s, délai 600 s, une tentative) : prise en charge conditionnelle, mots de passe préparés et hachés hors transaction pour tous les nouveaux comptes, verrous classes → comptes → fiches, revalidation de toutes les lignes avant la première écriture, reprise complète (3 fois) après déplacement de classe ou interblocage, finalisation et effacement du `payload` dans la même transaction, erreurs expurgées, **états terminaux protégés** ;
- `LearnerService` : écritures partagées (`insert`, `apply`) et méthodes d'import (`importCreate` avec hachage préparé, compte inactif sans e-mail ; `importUpdate` avec désactivation et réactivation) ; création et modification à la main inchangées ;
- fichier des mots de passe : Excel en clair généré depuis la copie chiffrée, plusieurs téléchargements journalisés, suppression journalisée, valeurs neutralisées ;
- commande `imports:cleanup` toutes les 5 minutes (imports abandonnés, dossiers temporaires de plus de 55 minutes) ;
- permission **`learners.import`** ; journal « Imports et exports » (`learner_import.*`) ;
- frontend : écran « Import des apprenants » (`/apprenants/import`) : choix, aperçu, confirmation, suivi du traitement, rapport, mots de passe, historique ; aperçu effacé à chaque changement, réponse tardive ignorée, même clé renvoyée après une erreur réseau, 409 → nouvel aperçu ;
- fichier de test **fictif** : `C:\Users\Youcode\Desktop\jobdating\fichiers-de-test\import-apprenants-fictif.csv`.

Limites et points à signaler :
- **classe écrite avec un autre alphabet** dans l'export réel (`J Λ I W Λ R`) : la comparaison ignore la casse et les espaces, pas les lettres ; le nom de la classe dans les référentiels doit donc être **écrit comme dans le fichier**, sinon toutes ses lignes sont rejetées ;
- une valeur CSV commençant par `=` est lue comme une formule par OpenSpout et la ligne est rejetée (« Valeur non admise ») ;
- tests de **concurrence à deux connexions MySQL** non écrits dans la suite ; Codex a rejoué **trois scénarios bloquants à deux connexions** (terminés correctement) et la **relivraison à travers le vrai worker** (succès conservé ; échec avant succès → `echec`, `payload` effacé) ; cela ne prouve pas toutes les formes d'interblocage ;
- **mesure de Codex** : 1 000 comptes actifs (bcrypt coût 12) traités en **≈ 302 s** (admission ≈ 2,5 s), pic mémoire PHP 26 Mio, 1 000 notifications mises en file ; la durée reste sous le délai de 600 s ;
- en local, le worker des imports doit tourner **dans Docker** : `docker compose run --rm php php artisan queue:work database-imports --queue=imports --timeout=660` (le PHP Windows n'a pas `pcntl`).

Passages de relais : **import des entreprises** (tâche séparée) ; **T-14** : inscription des apprenants actifs importés à l'événement courant (RG-IMP-07) ; production : worker `database-imports` supervisé sur le serveur Linux avec `pcntl`, planificateur actif (`imports:cleanup`).

Revue du code par Codex (`docs/reviews/REVIEW-T-13-import.md`, « À corriger avant fusion », 4 constats majeurs et 5 mineurs), tous corrigés (accord du 20/11) :
- constat 1 (doublon avec une autre erreur) : les doublons de CNIE et d'e-mail sont cherchés sur **toutes** les lignes ayant une clé admissible, même déjà rejetées pour un autre motif ; toutes les occurrences sont rejetées (le premier motif est conservé) ;
- constat 2 (50 000 chaînes partagées) : comptage réel des éléments `<si>` de `xl/sharedStrings.xml` (lecture en flux, arrêt au-delà de la limite), sans se fier au compteur déclaré ;
- constat 3 (bouton bloqué) : tout changement de choix, « Recommencer » ou l'ouverture d'un rapport libèrent le bouton ; la réponse abandonnée reste ignorée ;
- constat 4 (historique) : bouton « Voir le rapport » par import (état, compteurs, **lignes rejetées**, erreur, mots de passe ; le suivi reprend si l'import est encore en attente ou en cours) ; lignes rejetées affichées dans le rapport ; historique **paginé** (20 par page, « Précédent » / « Suivant ») ;
- constat 5 (point-virgule avec titre) : le séparateur est choisi sur les **deux premières lignes** (celui qui apparaît le plus) ;
- constat 6 (purge) : la mise à jour atomique de `markFailed()` reprend la **même condition d'ancienneté** que la sélection ; un import pris en charge entre les deux n'est plus annulé ;
- constat 7 (lignes inchangées) : elles sont transmises au traitement, **verrouillées et revalidées** avec les autres (aucune écriture) ; une ligne inchangée devenue invalide fait échouer l'import ;
- constat 8 (alerte de suivi) : erreur de suivi séparée des autres, effacée à la première réponse valide ;
- constat 9 (lignes vides) : lecture avec conservation des lignes vides ; numéros de ligne du rapport = numéros réels du fichier.
Tests ajoutés : 5 backend (un par constat 1, 2, 5 + 9, 6 avec prise en charge simulée entre la sélection et l'annulation, 7) et 3 frontend (constats 3, 4, 8).
Changement de règle pendant la contre-revue (plan **v2.2**, décision du 20/11) : l'export réel « Étudiants » filtré par campus et promotion contient **plusieurs classes** ; la classe n'est plus choisie avant l'import :
- la classe de chaque apprenant vient de la colonne `Classe` de sa ligne, comparée sans casse ni espaces aux classes **actives** des référentiels ; motifs « Classe manquante », « Classe inconnue ou désactivée : vérifiez les référentiels », « Classe ambiguë dans les référentiels » ; aucune classe ajoutée depuis l'import ;
- empreinte : classe retenue par ligne ; traitement : verrou sur toutes les classes des lignes (et classes actuelles des apprenants connus), classe désactivée depuis l'aperçu → échec propre ; fichier des mots de passe : classe de chaque apprenant ;
- `learner_imports.class_id` remplacé par `class_counts` (comptes prévus par classe) dans la migration (non encore fusionnée) ; API : plus de `class_id` ; aperçu et rapport : `classes` (comptes par classe) ;
- écran : choix de la classe retiré, tableau « Par classe » dans l'aperçu et le rapport ;
- tests : 4 backend (fichier à 3 classes avec inconnue, désactivée et vide ; classe ambiguë ; apprenant connu changé de classe ; classe désactivée avant la confirmation puis avant le traitement), tests existants adaptés ; tests frontend adaptés (aucun `class_id` envoyé, tableau par classe).
- base de développement : la migration modifiée doit être rejouée (`migrate:rollback --step=1` puis `migrate`, table des imports vide).

Contrôles après correction (20/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **438 tests réussis, 2249 assertions** (≈ 5 min, code de sortie 0), dont 21 pour l'import ; frontend lint, **88 tests** (dont 8 pour l'import) et build réussis. Après le changement v2.2 : Pint et PHPStan sans erreur ; suite backend complète : **442 tests réussis, 2278 assertions** (≈ 6 min, code de sortie 0), dont 25 pour l'import ; frontend lint, **88 tests** et build réussis ; essai manuel par le responsable technique sur l'export réel (3 classes, 25 lignes) : aperçu correct.

Contre-revue du code par Codex (`docs/reviews/REVIEW-T-13-contre-revue.md`, 23/11, « À corriger avant fusion ») : changement v2.2 confirmé, 8 constats sur 9 corrigés et constat 5 partiel ; 1 nouveau constat majeur et 4 mineurs. Décision du 23/11 :
- N1 (réponse tardive d'un rapport, suppression visant le mauvais import) : corrigé ; chaque lecture du rapport, du suivi et de la confirmation est liée à une génération d'affichage, les réponses périmées sont ignorées, l'ancien rapport disparaît pendant le chargement du suivant ;
- N3 (XML de chaînes partagées mal formé → erreur 500) : corrigé ; refus du fichier (422) sans détail XML ;
- N5 (ancienne erreur de suppression restée affichée) : corrigé ;
- N2 (séparateur CSV et valeurs entre guillemets) et N4 (historique sans retour après une page en erreur) : cas rares sans impact, reportés en **E-05** et **E-06** (`ERREURS_A_CORRIGER.md`, T-49).
Tests ajoutés : 1 backend (N3) et 4 frontend (N1 : réponses B puis A avec cible de suppression, ancienne réponse après « Nouvel import », suivi tardif ; N5).
Contrôles (23/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **443 tests réussis, 2281 assertions** (≈ 6 min, code de sortie 0), dont 26 pour l'import ; frontend lint, **92 tests** et build réussis. Essai fonctionnel de l'import jusqu'à la confirmation réalisé par le responsable technique (23/11).

Contrôles (20/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **433 tests réussis, 2230 assertions** (≈ 5 min 30, code de sortie 0), puis deux corrections d'annotations de type demandées par PHPStan (sans effet sur le comportement) et `tests/Feature/Learners` relancé : **55 tests réussis** (dont 16 pour l'import) ; frontend lint, **85 tests** et build réussis.

## 2026-11-23 — T-14 (JD-19) : événements, participants et emplacements

Préparation : plan (`docs/tasks/PLAN-T-14.md`) revu par Codex (`docs/reviews/REVIEW-PLAN-T-14.md`, « Plan à revoir », 3 constats majeurs) ; version 1.3 contre-revue (`docs/reviews/REVIEW-PLAN-T-14-contre-revue.md`, « Plan validé après corrections mineures ») ; version 1.4 avec le résidu R1. Décisions du 23/11 dans `DECISIONS.md` (« Événements et participants (T-14) », « Année des événements et vue entreprise (T-14) »).

Réalisé (non commité, branche `feature/T-14-evenements`) :
- tables `events`, `event_companies`, `event_learners`, `event_locks` ; un seul événement courant (colonne générée et index unique) ; **un seul événement par année scolaire** (index unique, archivés compris) ;
- événements : création, modification, nom terminé automatiquement par l'année scolaire (septembre à août), statut calculé à l'heure du Maroc, désignation avec rapport, retrait du statut, archivage, désarchivage, suppression ;
- inscription automatique des apprenants actifs à la désignation, à la création, à l'import, à la réactivation et à la restauration ; un apprenant **retiré reste retiré** jusqu'à « Réinscrire » ;
- entreprises : événement obligatoire à la création dans une seule transaction (logo nettoyé en cas d'échec), ajout en masse avec rapport, retrait, emplacements par l'administrateur et la CME ;
- fiche de connexion avec événement et emplacement, y compris après réinitialisation ;
- affichage : accueil entreprise (**événement courant uniquement**, sans sélecteur) et « Ma journée » (événement et entreprises présentes, sans contact ni identifiant) ;
- écrans : « Événement et programme » (sans le programme), « Entreprises participantes », « Emplacements des entreprises », état et actions dans « Apprenants » ;
- journal : catégorie « Événements et participants », une seule ligne pour une inscription en masse ;
- aucune nouvelle dépendance ni permission.

Limites et points à signaler :
- `EventUsage` répond **0** jusqu'à T-30 : retraits, suppressions et changements de date ne sont réellement protégés par les passages qu'après T-30 ;
- les tests de concurrence utilisent `pcntl` et `posix` : présents dans l'image Docker, **non déclarés dans la CI** ; à vérifier au premier passage de la CI ;
- le bouton d'ajout s'appelle « Ajouter des entreprises existantes » (accord du responsable technique, 23/11), car il sert à toute entreprise existante ;
- actions non rejouées par Claude dans le navigateur (seulement l'ouverture des pages) ; essais fonctionnels en cours par le responsable technique.

Passages de relais :
- **T-64 (JD-44)** : import des entreprises par fichier, à faire après T-14 ;
- **T-30** : remplacer `NoEventUsage`. Dans une seule transaction : verrou partagé sur la ligne de l'événement, relecture ENSUITE de l'événement (non archivé) et des deux participations (entreprise inscrite ; apprenant non retiré, compte actif), puis création du passage ; tester « retrait contre création de passage » à deux connexions ;
- **T-23, T-30, T-33 et exports** : tous les écrans et exports de l'entreprise se limitent à l'événement courant, côté serveur ; réutiliser `Learner::participatingIn` ;
- **T-16** : écrire les éditions passées directement, avec un rapport ; deux événements sur une même année scolaire bloqueraient la reprise et devront être tranchés.

Contrôles (23/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **515 tests réussis, 2672 assertions** (≈ 7 min 40, code de sortie 0), dont 39 dans `EventTest` et 10 de concurrence à deux connexions MySQL ; frontend lint, **110 tests** et build réussis. Mesure : désignation avec **2 000 apprenants actifs en ≈ 410 ms**, pic mémoire 16 Mio.

Revue du code par Codex (`docs/reviews/REVIEW-T-14-evenements.md`, « À corriger avant fusion », 2 constats majeurs, 3 mineurs et 1 suggestion), tous corrigés (accord du 23/11) :
- constat 1 (données d'un événement enregistrées dans un autre) : anciennes lignes gardées seulement à événement identique, état du panneau remis à zéro à tout changement d'événement, événement dans la clé du formulaire d'emplacement, réponse d'un formulaire fermé ignorée ;
- constat 2 (archive supprimable) : suppression refusée sous verrou, bouton retiré ; il faut d'abord désarchiver ;
- constat 3 (coordonnée isolée) : latitude et longitude contrôlées ensemble sur la valeur obtenue après la modification ;
- constat 4 (journal) : état « avant » capturé avant le changement d'année ; ancien et nouveau nom complet enregistrés ;
- constat 5 (succès tardif) : il ne ferme plus le panneau du nouvel événement ;
- constat 6 (preuve des tests) : blocage réel de l'autre connexion constaté avant de libérer le verrou, attentes bornées, `posix` déclaré ; matrice des droits avec le statut exact de chaque route.
Tests ajoutés : 2 méthodes backend et 4 frontend ; tests d'archivage, de concurrence et matrice renforcés.

Contrôles après correction (23/11) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **517 tests réussis, 2696 assertions** (durée indiquée 751,68 s, code de sortie 0) ; frontend lint, **114 tests** et build réussis. Le passage a paru bien plus long en temps réel que la durée indiquée ; la cause n'est pas établie.

Contre-revue du code par Codex (`docs/reviews/REVIEW-T-14-contre-revue.md`, 25/11, « À fusionner après corrections mineures ») : constats 1 à 5 corrigés, constat 6 partiel ; reliquat **R1** (le détecteur de blocage acceptait une requête lente ou une autre connexion). Corrigé (accord du 25/11) :
- l'enfant transmet son numéro de connexion MySQL ; seule cette connexion est surveillée ;
- preuve par InnoDB (`performance_schema.data_lock_waits`) : la connexion de l'enfant attend un verrou détenu par celle du parent ;
- deux contrôles négatifs : requête lente sans verrou refusée ; autre connexion réellement bloquée non confondue avec l'enfant ;
- droit de **lecture seule** sur `performance_schema.data_lock_waits` et `performance_schema.threads` accordé à l'utilisateur MySQL local `jobdating` (accord du 25/11) : script `docker/mysql/init/02-lecture-des-verrous.sql` pour un nouveau volume, appliqué une fois en root sur le volume existant. La CI se connecte en root et n'en a pas besoin.

Contrôles (25/11) : Pint et PHPStan sans erreur ; tests de concurrence : **12 réussis** ; suite backend complète dans Docker : **519 tests réussis, 2708 assertions** (durée indiquée 630,70 s, code de sortie 0) ; frontend inchangé depuis le 23/11 (lint, 114 tests et build réussis).

## 2026-11-25 — T-16 abandonnée ; T-64 (JD-44) : import des entreprises par fichier

**T-16 abandonnée** (décision du 25/11) : les entreprises de l'ancienne application ne sont pas reprises ; JD-21 fermée avec un commentaire ; T-63 (passages historiques) reste à trancher.

Préparation de T-64 : plan (`docs/tasks/PLAN-T-64.md`) revu par Codex (`REVIEW-PLAN-T-64.md`, « Plan à revoir ») puis contre-revu (`REVIEW-PLAN-T-64-contre-revue.md`, « Plan à revoir » : longueur de la clé de nom, ordre des verrous, variantes XML) ; version 1.3 avec ces corrections, développement autorisé par le responsable technique sans nouvelle contre-revue. Décisions du 25/11 dans `DECISIONS.md` (« Import des entreprises (T-64) », « Import des entreprises : fiches après l'import (T-64) »).

Réalisé (non commité, branche `feature/T-64-import-entreprises`) :
- **lecteur sélectif dédié** (`CompanyWorkbookReader`, sans OpenSpout) : ne décode que les noms des feuilles, la ligne 1 de « Entreprises Invitées » et les colonnes « Entreprises » et « Confirmation par mail » ; chaînes partagées décodées à la demande (en-têtes d'abord), texte riche et chaînes en ligne ; formules et valeurs non texte refusées ; relations externes et chemins hors de `xl/` refusés ; limites de taille ;
- **clé de nom** `companies.name_key` = SHA-256 du nom simplifié (lettres et chiffres), indexée non unique, remplie pour les entreprises existantes, mise à jour à la création et au renommage ;
- **verrou commun des noms** (`company_name_locks`) pris en premier par l'import, la création et le renommage ; renommage : noms → entreprise → compte ;
- aperçu (à créer, déjà existantes, doublons, rejetées, non confirmées ; noms d'utilisateur réservés dans le lot), confirmation idempotente, traitement en file (`ProcessCompanyImport`, même worker que T-13), comptes et participations dans une seule transaction, nettoyage des imports abandonnés ;
- **fiches** : identifiants chiffrés avec le hachage d'origine ; fiche exclue si mot de passe changé ou réinitialisé, ou compte désactivé ; entreprise retirée ou événement supprimé signalés ; emplacement actuel ; « J'ai imprimé les fiches » sous verrous entreprise → compte ; suppression des mots de passe ;
- écran « Import des entreprises » (`/entreprises/import`) et bouton « Importer (fichier) » ; impression d'une fiche par page ;
- tests : `CompanyImportTest` (24, classeurs fictifs construits par `tests/Support/FakeWorkbook.php`, sentinelles jamais décodées), `CompanyImportConcurrencyTest` (5 à deux connexions MySQL avec preuve d'attente) ; outils de concurrence de T-14 regroupés dans le trait `tests/Concerns/ForksDatabaseConnections.php` ; 4 tests frontend ;
- fichier de test **fictif** : `C:\Users\Youcode\Desktop\jobdating\fichiers-de-test\import-entreprises-fictif.xlsx`.

Limites et points à signaler :
- **mesure** (1 000 entreprises fictives, bcrypt coût 12) : aperçu 0,7 s ; traitement ≈ 278 s, sous le délai de 600 s ; **verrou des noms tenu ≈ 22 s** (une création ou un renommage à la main attend pendant ce temps) ; pic mémoire 22 Mio ;
- la création à la main n'interdit pas les homonymes ; seul l'import les signale ;
- un rehachage automatique du mot de passe à la connexion (non utilisé aujourd'hui) rendrait les fiches de l'import caduques ;
- les classeurs de test fictifs sont construits pièce par pièce ; le classeur réel n'a jamais été utilisé dans les tests.

Contrôles (25/11) : Pint et PHPStan sans erreur ; tests de l'import 24 réussis ; tests de concurrence (T-14 et T-64) 17 réussis ; suite backend complète : 547 réussis et 1 échec (`validite des fiches`), dû au classeur de test réécrit entre l'aperçu et la confirmation (horodatage du zip) ; corrigé en construisant le classeur une seule fois, puis `CompanyImportTest` 24 réussis ; frontend lint, **118 tests** et build réussis.

Revue du code T-64 par Codex (`docs/reviews/REVIEW-T-64-import-entreprises.md`, « À corriger avant fusion », 2 constats majeurs, 2 mineurs, 1 suggestion), tous corrigés (accord du 25/11) :
- constat 1 (mots de passe réaffichés par une réponse tardive) : chaque affichage des fiches a son numéro, invalidé au masquage, à la suppression et au changement d'import ; bouton bloqué pendant le chargement ; fiches affichées seulement si le rapport annonce des identifiants ;
- constat 2 (« Oui ? » accepté) : confirmation comparée sans casse ni espaces seulement (`CompanyImportPlanner::confirmed`), la ponctuation n'est plus retirée ;
- constat 3 (historique « créées » pour un échec) : « à créer », « prévues, aucune créée » ou « créées » selon l'état ;
- constat 4 (422 au lieu de 409) : même clé avec un autre aperçu → 409 `confirmation_key_reused` ;
- constat 5 (ordre des verrous non prouvé) : l'autre connexion est libérée quand le renommage tient son premier verrou ; elle échoue si une de ses transactions est annulée puis rejouée ; **vérifié en inversant temporairement l'ordre dans `CompanyService::update`** : les deux tests échouent, puis code d'origine rétabli.
Tests renforcés : contenu déchiffré du `payload` et des identifiants, comptes et journal après un échec, 7 cas de confirmation, 2 scénarios frontend (masquage et suppression avec réponse tardive) et l'historique.

Incident de mesure : deux suites de tests lancées en même temps sur `jobdating_test` (Codex et Claude) se sont détruit mutuellement leurs tables (28 échecs, non liés au code) ; une suite complète lancée seule ensuite : 548 réussis. **Ne jamais lancer deux suites backend en parallèle.**

Contrôles après correction (26/11, suite lancée seule) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **555 tests réussis, 2922 assertions** (≈ 11 min 40, code de sortie 0) ; frontend lint, **120 tests** et build réussis.

Contre-revue du code T-64 par Codex (`docs/reviews/REVIEW-T-64-contre-revue.md`, « À corriger avant fusion ») : constats 2 à 5 validés, constat 1 partiel ; deux nouveaux constats corrigés (accord du 26/11) dans `CompanyImportPage.tsx` :
- N1 (majeur, mots de passe réaffichés si le même import est rouvert pendant la suppression) : la suppression en cours est suivie par import et non par vue ; tant qu'elle dure, les fiches de cet import ne peuvent pas être chargées et toute réponse de fiches est ignorée ; à la fin, les fiches sont effacées et l'import affiché est relu, même si la vue a changé ;
- N2 (mineur, double clic sur « Supprimer les mots de passe ») : second déclenchement ignoré, bouton désactivé (« Suppression des mots de passe… »).
Test frontend ajouté (double clic, réouverture pendant la suppression) ; vérifié rouge sans le correctif, puis correctif rétabli.
Contrôles (26/11) : frontend lint, **121 tests** et build réussis ; backend non modifié depuis la suite complète (555 tests).

Vérification Codex de N1 et N2 (`docs/reviews/REVIEW-T-64-verification.md`, « À fusionner après corrections mineures ») : N1 et N2 corrigés ; nouveau constat V1 (mineur) corrigé (accord du 26/11) : après une suppression réussie, l'import affiché est marqué tout de suite « mots de passe supprimés », sans attendre la relecture ; si celle-ci échoue, les actions des fiches ne restent plus proposées. Test ajouté (suppression 204 puis relecture 503), vérifié rouge sans le correctif.
Contrôles (26/11) : frontend lint, **122 tests** et build réussis ; backend non modifié.

CI de la PR #16 (26/11) : `composer audit` en échec à cause de 5 failles Symfony publiées le 25/11 (http-kernel, mailer, routing), sans lien avec T-64. Mise à jour corrective de 8 paquets déjà présents (`composer update symfony/http-kernel symfony/mailer symfony/routing -W`, toutes en 7.4.24 ou correctif équivalent, aucun paquet ajouté) ; `composer audit` sans faille ; suite backend complète lancée seule : **555 tests réussis, 2922 assertions**.

## 2026-11-26 — T-20 (JD-22) : téléversement, remplacement et retrait du CV

T-15 (programme) reportée : en attente du programme partagé par l'équipe (BACKLOG). Plan `docs/tasks/PLAN-T-20.md` v1.2 (revue et contre-revue Codex traitées ; décisions 1 à 11, DECISIONS 26/11 « Retrait d'un CV », 5 Mo).

Livré (branche `feature/T-20-cv`, non commitée) :
- tables `cv_documents` (un CV par apprenant) et `cv_history` (historique des ajouts, donnée métier ; remplace `cv_import_logs` d'ARCHITECTURE, mis à jour) ;
- `PdfInspector` (sans dépendance) : signature, fin de fichier, `startxref`, table ou flux de références, objets, page exigée seulement hors objets compressés ; refus des noms actifs (`/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile(s)`, `/RichMedia`, `/XFA`, noms échappés compris) hors chaînes, commentaires et flux ; limite assumée : contenu des flux compressés non analysé ;
- `CvStorage` : disque privé, nom aléatoire, contenu chiffré (`Crypt`), écritures et suppressions vérifiées, nettoyage des fichiers non référencés de plus d'une heure (dans `imports:cleanup`) ;
- `CvService` : verrous compte → fiche → CV, une seule tentative (interblocage → 409 `retry`), fichier préparé vérifié avant l'adoption, ancien fichier supprimé après validation, refus dans une transaction ouverte (contrat T-22 ; réglage `cv.transaction_base` réservé aux tests) ;
- API `POST|DELETE /learners/{id}/cv` (`cv.upload`), `GET /learners/{id}/cv/history` (`cv.history`) ; apprenant supprimé : 404 CME/Direction, 409 administrateur ; état `cv` dans la fiche (`cv.view`) ; filtre `cv` et compteur `counts.without_cv` dans la recherche ; message du CV pour les dépassements de taille sur cette route seulement ; audit `cv.uploaded|replaced|removed` (catégorie renommée « CV : ajouts, retraits et consultations ») ;
- `docker/php/Dockerfile` : `upload_max_filesize=6M`, `post_max_size=8M` (**image à reconstruire** ; à reporter dans Herd en local et sur le serveur, ARCH-01) ;
- frontend : écran « CV des apprenants » (`/cv`, maquette cme-01, sans l'import CME), colonne « CV » et panneau « CV » dans « Apprenants », historique, une opération à la fois par apprenant, messages rangés par apprenant.

Tests : `tests/Feature/Cv/CvUploadTest.php`, `CvConcurrencyTest.php` (deux connexions MySQL), `tests/Support/FakePdf.php` (PDF fictifs : classique, objets compressés, linéarisé, 5 Mo exacts) ; `src/cv/cv.test.tsx`. Le test des exports fictifs (Word, LibreOffice, Canva, navigateur) est **sauté** tant que `backend/tests/Fixtures/cv/` est vide.

Contrôles T-20 (27/11, suite lancée seule ; un premier lancement du 26/11, bloqué pendant une mise en veille du PC, a été arrêté) : Pint et PHPStan sans erreur ; suite backend complète dans Docker : **591 tests réussis, 1 sauté (exports fictifs absents), 3119 assertions** (≈ 14 min 24, code de sortie 0) ; frontend lint, **128 tests** et build réussis.

Revue du code T-20 par Codex (`docs/reviews/REVIEW-T-20-cv.md`, « À corriger avant fusion », 2 majeurs, 2 mineurs), tous corrigés (accord du 27/11) :
- constat 1 (image piégée : `endstream` dans les pixels masquait un JavaScript en clair) : chaque flux est sauté selon sa longueur `/Length` (directe ou indirecte, lue en clair) puis `endstream` est exigé ; flux impossible à délimiter, chaîne littérale ou hexadécimale jamais fermée → refus ;
- constat 2 (nettoyage entre le contrôle d'existence et l'adoption) : verrou MySQL nommé par fichier (`get_lock`), pris avant l'écriture et tenu jusqu'à la fin de l'envoi ; le nettoyage prend ce verrou sans attendre, ignore une préparation active et relit l'absence de référence sous le verrou ; libéré par MySQL si le processus s'arrête ;
- constat 3 (panneau « CV » figé quand l'apprenant sort de la liste) : le panneau se ferme au changement de recherche, de filtre ou de page ;
- constat 4 (409 au lieu de 404 pour la CME, suppression pendant l'envoi) : `learner_deleted` traduit en 404 pour la CME et la Direction, 409 pour l'administrateur ;
- PDF linéarisé de test avec un `/L` égal à sa taille réelle ; PDF à longueur indirecte ajouté.
Tests ajoutés : image piégée et image ordinaire suivies d'un JavaScript, longueur de flux fausse, chaîne jamais fermée, longueur indirecte, suppression pendant l'envoi selon le rôle, nettoyage face à une préparation active (deux connexions), panneau CV (vérifié rouge sans la correction).
Contrôles après correction (27/11, suite lancée seule) : Pint et PHPStan sans erreur ; tests du CV : 45 réussis, 1 sauté ; suite backend complète dans Docker : **600 tests réussis, 1 sauté, 3157 assertions** (≈ 12 min 50, code de sortie 0) ; frontend lint, **129 tests** et build réussis.

Contre-revue du code T-20 par Codex (`docs/reviews/REVIEW-T-20-contre-revue.md`, « À corriger avant fusion ») : constats 3 et 4 corrigés ; 1 et 2 partiels ; nouveaux N1 à N4. Traitement (accord du 27/11) :
- **décision 9 révisée par le responsable technique** (plan v1.3) : `PdfInspector` ne fait plus que le **contrôle de structure** ; la recherche du contenu actif est retirée (elle restait contournable, N1, et refusait des PDF valides à longueurs compressées ou révisées, N2). Les CV ne sont déposés que par l'administrateur et l'équipe CME ; **T-21 devra servir le PDF isolé** (pièce jointe ou `Content-Security-Policy: sandbox`, `nosniff`) ; qpdf reste possible plus tard. Les mentions du refus des noms actifs plus haut dans cette entrée sont remplacées par ce choix ;
- N3 (reconnexion entre préparation et adoption) : avant l'adoption, la connexion doit encore détenir le verrou du fichier (`is_used_lock = connection_id`), sinon abandon (`cv_not_saved`) ;
- N4 (verrou conservé après une erreur de préparation) : toute erreur après la prise du verrou dans `CvStorage::store` efface le fichier partiel et libère le verrou.
Tests : motifs de structure, PDF avec JavaScript désormais accepté (choix documenté), reconnexion avant l'adoption (vérifié rouge sans la correction), erreur de chiffrement après la prise du verrou.
Contrôles après ces corrections (27/11, suite lancée seule) : Pint et PHPStan sans erreur ; tests du CV : 42 réussis, 1 sauté ; suite backend complète : **597 tests réussis, 1 sauté, 3135 assertions** (≈ 12 min 40, code de sortie 0 ; moins de tests qu'avant car les cas de refus du contenu actif sont retirés) ; frontend inchangé (lint, 129 tests et build réussis au passage précédent).

Vérification Codex (`docs/reviews/REVIEW-T-20-verification.md`, « À fusionner après corrections mineures ») : N3, N4 et le contrôle de structure validés ; une première tentative bloquée par le filtre de cybersécurité de Codex (prompt réécrit sans scénario de PDF piégé). Deux points mineurs corrigés (accord du 27/11) :
- V1 (verrou conservé si le disque ne peut pas être ouvert) : disque ouvert AVANT la prise du verrou ; test « disque indisponible », vérifié rouge sans la correction ;
- V2 (PDF de test « linéarisé » sans vraie linéarisation) : trois PDF fictifs validés par qpdf ajoutés dans `backend/tests/Fixtures/cv/` (vrai PDF linéarisé, longueur dans un flux d'objets compressé, mise à jour incrémentale), chacun envoyé par l'API ; l'ancien cas renommé « marqueur de linéarisation ». Plus aucun test sauté.
Contrôles (27/11, suite lancée seule) : Pint et PHPStan sans erreur ; tests du CV : 44 réussis ; suite backend complète : **599 tests réussis, 3144 assertions** (≈ 13 min 50, code de sortie 0) ; frontend inchangé (lint, 129 tests et build réussis).
Piste notée pour après T-20 : réduire la durée de la suite (image de la base `schema:dump`, groupe « lent » pour les tests à deux connexions).

## 2026-11-27 — T-21 (JD-23) : consultation du CV par lien temporaire, journalisée

Plan `docs/tasks/PLAN-T-21.md` v1.2 (revue et contre-revue Codex traitées ; décisions 1 à 10 : affichage dans le site par **pdf.js**, dépendance `pdfjs-dist` **6.5.438** acceptée le 27/11 ; entreprise en T-24 ; journal d'audit ; lien de 15 minutes ; numéro de version ; apprenant désactivé lisible par les trois rôles).

Livré (branche `feature/T-21-consultation-cv`, non commitée) :
- migration `add_version_to_cv_documents` (nullable → un UUID par ligne → NOT NULL + unique) ; version renouvelée à chaque ajout ou remplacement effectif, exposée dans l'état du CV (non un droit d'accès) ;
- `CvAccess` (règle unique, à l'émission du lien et au service) ; `POST /learners/{id}/cv/link`, `GET /me/cv`, `POST /me/cv/link`, `GET /cv-files/{cv}` (lien RELATIF signé 15 min, lié au compte et à la version, `download` seul hors signature ; 403 `invalid_link`, 410 `link_expired`, 404 `cv_outdated` / `not_found`, 503 `cv_unavailable`) ; PDF toujours en `attachment`, `sandbox`, `nosniff`, `no-store` ; journal d'audit `cv.viewed` / `cv.downloaded` (version, IP), aucun sur échec ;
- frontend : `CvViewer` (pdf.js chargé à la demande, worker local, sans scripts ni formulaires, une page à la fois, couche de texte, page / zoom / plein écran dans le site au clavier, Échap, erreurs de pdf.js, lien expiré renouvelé une fois, téléchargement avec nom explicite et libération différée) ; « Voir » dans « CV des apprenants », panneau CV et « Voir le CV » (Direction) dans « Apprenants », écran « Mon CV » (`/mon-cv`, onglet apprenant).
Écart signalé : journal d'audit au lieu de la table `cv_access_logs` (CDC 8). Limite : un CV scanné (image seule) n'a pas de texte pour les lecteurs d'écran.
Tests : `tests/Feature/Cv/CvConsultationTest.php` (11), `CvVersionMigrationTest.php` ; `src/cv/viewer.test.tsx` (10, pdf.js simulé). Frontend : lint, **139 tests** et build réussis ; pdf.js dans un fichier séparé (≈ 444 Ko + worker 1,27 Mo), absent du chargement initial. **Recette navigateur réelle (pdf.js, iOS, lecteur d'écran) non faite à ce stade.**
Recette locale (27/11, navigateur intégré, CV FICTIF `cv-fictif-valide.pdf` ajouté à l'apprenant de démonstration ; migration de version appliquée à la base locale) : rendu pdf.js réel correct, couche de texte présente (17 éléments, texte lisible), plein écran dans le site, Échap rend le focus au bouton ; corrigé : « Page n sur N » illisible en plein écran (texte sombre sur fond sombre). **Remarque** : en développement, le mode strict de React lance l'effet deux fois → deux liens et deux lignes « CV consulté » par ouverture ; une seule en production. Recette iOS, Android, Safari et lecteur d'écran non faite.

**Incident du 27/11 (défaut de T-20, corrigé dans T-21)** : des fichiers de CV de la base locale ont disparu (« CV momentanément inaccessible »). Cause : trois tests de l'import des apprenants lancent `imports:cleanup`, qui depuis T-20 supprime les fichiers de `storage/app/private/cvs` non référencés et vieux de plus d'une heure ; dans Docker, la base est `jobdating_test` (sans CV) mais le dossier `storage/` est celui du poste → les vrais fichiers locaux étaient supprimés à chaque suite. Aucune donnée réelle perdue (CV fictifs de recette) ; sans effet en production (base et disque cohérents). Correction : `tests/TestCase.php` isole **toujours** le disque `local` (`Storage::fake('local')`) pour tous les tests. À faire par le responsable technique : re-téléverser les CV fictifs perdus en local.
Contrôles T-21 (27/11, suites lancées seules) : Pint et PHPStan sans erreur ; suite backend complète : **610 réussis, 1 échec** (test de concurrence T-20 qui créait un CV sans le nouveau numéro de version ; test corrigé) ; dossier `tests/Feature/Cv` relancé ensuite : **56 réussis, 344 assertions** ; les fichiers du dossier local `storage/app/private/cvs` sont restés intacts pendant la suite (isolation vérifiée). Frontend : lint, 139 tests et build réussis.

Revue du code T-21 par Codex (`docs/reviews/REVIEW-T-21-consultation-cv.md`, « À fusionner après corrections mineures », 4 mineurs, 1 suggestion), tous traités (accord du 27/11) :
- constat 1 (téléchargement déclenché après fermeture) : requête annulée (`AbortController`) et résolution ignorée si la visionneuse est fermée ou remplacée : ni fichier ni lien créé ; plus de mise à jour d'état après démontage ; les fichiers déjà enregistrés restent libérés après 60 s ;
- constat 2 (plein écran non modal) : plein écran rendu dans `<body>`, reste de la page **inerte**, Tab / Maj+Tab bouclent dans la fenêtre, Échap fermé quel que soit le focus ; vérifié dans le navigateur intégré (focus resté dedans après 6 tabulations, Échap puis retour au bouton) ;
- constat 3 (panne du worker présentée comme PDF illisible) : seules les erreurs de document de pdf.js (`InvalidPDFException`, `PasswordException`…) donnent « Téléchargez-le » ; les autres (worker) donnent « La visionneuse n'a pas pu se charger » + Réessayer, tâche détruite ;
- constat 4 (« Mon CV » contradictoire après `no_cv`) : `no_cv` et `cv_outdated` (aperçu ou téléchargement) relisent l'état une fois ;
- suggestion 5 : tests ajoutés (téléchargement abandonné, expiration puis succès sur téléchargement, libération après délai, Tab / Échap après tabulations, worker, `no_cv` ; backend : permission retirée sans changement de rôle, lecteur désactivé (401) ou supprimé (404) après émission, chemin modifié, signature fausse sur lien expiré (403, jamais 410) ; migration : doublon, `NULL`, retour arrière sur lignes remplies). Chaque test frontend des constats vérifié rouge sans sa correction.
Contrôles intermédiaires : tests du CV backend ciblés 14 réussis ; Pint et PHPStan sans erreur ; frontend lint, **144 tests** et build réussis. Suite backend complète (27/11, lancée seule) : **613 tests réussis, 3288 assertions** (≈ 15 min, code de sortie 0) ; fichiers de CV locaux intacts.

Contre-revue du code T-21 par Codex (`docs/reviews/REVIEW-T-21-contre-revue.md`, « À fusionner après corrections mineures ») : constats 1, 2 et 4 corrigés, suggestion 5 prise en compte, suite complète verte reconnue ; constat 3 partiel → **N1** (mineur, rare) corrigé (accord du 27/11) : après une vraie panne du worker, pdf.js garde l'échec pour toute la page ; la visionneuse propose désormais **« Recharger la page »** (message « Rechargez la page pour réessayer ») au lieu de « Réessayer », le téléchargement restant possible ; « Réessayer » reste pour les pannes passagères (fichier inaccessible, lien expiré). Remarques de Codex sans correction demandée : la demande de lien déjà partie n'est pas annulée (sans effet : le fichier n'est plus enregistré) ; un futur écran ouvert par-dessus le plein écran ne serait pas rendu inerte automatiquement.
Contrôles (27/11) : frontend lint, **144 tests** et build réussis ; aperçu normal revérifié dans le navigateur intégré ; backend non modifié depuis la suite complète verte (613 tests).

## 2026-11-27 — T-22 (JD-24) : import des CV depuis la plateforme CME

Plan `docs/tasks/PLAN-T-22.md` v1.2 (revue et contre-revue Codex du plan traitées ; décisions 1 à 15 : sélection ou filtre, import unitaire immédiat, bandeau, CV conservé si absent, CNIE + e-mail, paquets de 100 et une tâche par paquet, 2000 apprenants au plus, un seul import de groupe actif, apprenants supprimés exclus, audit par CV et synthèse, **interrupteur `CME_CV_IMPORT_ENABLED` désactivé** jusqu'à la confirmation écrite « CV validés uniquement » du responsable de la plateforme, pas de reprise, réponse de 300 Mo au plus, actions manuelles permises pendant un import). Contrat de l'API traduit sans secret : `docs/reference/API-CV-PLATEFORME-CME.md`.

Livré (branche `feature/T-22-import-cv`, non commitée) :
- configuration `services.cme_cv` (interrupteur, URL HTTPS, jeton, délai 30 s, 300 Mo) ; `.env.example` sans jeton ; migration `cv_imports`, `cv_import_results`, `cv_history.cv_import_id` ;
- client `HttpCmeCvClient` : interrupteur, jeton et HTTPS contrôlés à chaque envoi, redirections refusées, TLS vérifié, corps écrit sur disque et borné pendant la réception, 404 = absent, un seul nouvel essai après 2 s (réseau, 429, 502, 503, 504), erreurs internes sans contenu externe ; `CmeZipReader` (correspondance stricte avec le manifeste, noms sûrs, tailles bornées, chiffrement refusé) ;
- `CvImportService` (comptage et création idempotente par `request_key`, verrou nommé de création, 409 si un import est actif), `CvImportRunner` (réservation exclusive du paquet, auteur relu, un résultat unique par apprenant sous la garde, avancement ou fin écrits une fois, échec avec rapport partiel, abandon après 15 min sans progression par `imports:cleanup`) ; `CvService` : `import` et `recordImportFailure` (historique `importe` / `inchange` / `echec` avec motif, audit `cv.imported`, `cv_import.completed`, `cv_import.failed`) ;
- routes `POST /learners/{id}/cv/import`, `POST /cv-imports/count`, `POST /cv-imports`, `GET /cv-imports/latest`, `GET /cv-imports/{id}` (administrateur et CME) ; interrupteur coupé → 503 `cme_disabled` sur les lancements, rapports lisibles avec `enabled: false` ;
- frontend : « Importer (CME) » par ligne et dans le panneau CV de « Apprenants » (même verrou par apprenant que l'envoi et le retrait) ; cases à cocher, « Importer depuis la plateforme CME (n sélectionnés) » et « Importer tout le filtre (N) » avec comptage serveur, `request_key` réutilisée après une réponse perdue, 409 / 422 sans perte de la sélection ; bandeau « Dernier import » relu toutes les 3 s pendant l'import, réponse tardive d'un import précédent ignorée, liste relue à l'état final, rapport des échecs paginé ; mention « Import depuis la plateforme CME non activé » si l'interrupteur est coupé.

Tests : `tests/Feature/Cv/CvImportTest.php` (24), `CvConcurrencyTest::test_creation_d_import_verrouillee_sur_table_vide` (deux connexions MySQL) ; `src/cv/import.test.tsx` (10). Vérifiés rouges sans leur protection : redirection (transport Guzzle simulé, sans `allow_redirects=false`), réservation exclusive (sans le filtre `batch_state`), réponse tardive d'un import précédent (frontend). API toujours simulée : **aucun appel à l'API réelle**.
Contrôles (27/11) : Pint et PHPStan sans erreur ; frontend lint, **154 tests** et build réussis ; suite backend complète (lancée seule, interrompue par une mise en veille du poste puis reprise) : **638 tests réussis, 3440 assertions**, code de sortie 0.
Recette locale (30/11) : migration T-22 appliquée à la base locale `jobdating` (accord du 30/11). Défaut constaté par le responsable technique : sans la migration, la lecture du dernier import échouait et la page restait muette (ni boutons, ni mention). Corrigé : message « L'état de l'import depuis la plateforme CME n'a pas pu être chargé » + Réessayer ; test ajouté ; `cv.test.tsx` répond désormais au dernier import (désactivé). Frontend : lint, **155 tests** et build réussis.
Suite de la recette (30/11) :
- import de groupe en échec « Import depuis la plateforme CME non activé » alors que l'import unitaire marchait : le worker avait été démarré AVANT l'activation dans `.env` et gardait l'ancienne configuration (comportement prévu, décision 15). Il faut `php artisan queue:restart` puis relancer le worker après chaque modification de `.env` ;
- jeton placé par erreur dans `backend/.env.example` (fichier suivi) puis copié dans `.env` par le responsable technique ; `.env.example` remis à `CME_CV_IMPORT_ENABLED=false` et jeton vide sans lecture du jeton ; aucun commit ne l'a contenu ;
- bandeau jugé trompeur (l'échec du dernier import de groupe restait affiché après des imports unitaires réussis). Corrigé (accord du 30/11) : titre « Dernier import de groupe · date · auteur » ; bouton « Masquer » à l'état final (mémorisé dans le navigateur, le bandeau revient au prochain import) ; message « Import lancé » effacé dès que l'import n'est plus en cours. 3 tests ajoutés (le test du message vérifié rouge sans la correction). Frontend : lint, **158 tests** et build réussis.

À faire par le responsable technique : obtenir la confirmation écrite « CV validés uniquement » et les limites d'appels ; pour un essai local, placer soi-même `CME_CV_API_TOKEN` et `CME_CV_IMPORT_ENABLED=true` dans `backend/.env`, puis `php artisan config:clear` et `php artisan queue:restart`.

Revue du code T-22 par Codex (`docs/reviews/REVIEW-T-22-import-cv.md`, « À corriger avant fusion », 1 majeur, 4 mineurs), tous corrigés (accord du 30/11) :
- constat 1 (majeur, décision 13 non respectée) : une réponse trop volumineuse détectée PENDANT la réception (`Content-Length` ou flux) arrêtait tout l'import ; elle met désormais chaque apprenant du paquet en échec « Réponse trop volumineuse », puis l'import continue ; les autres indisponibilités arrêtent toujours l'import avec rapport partiel ;
- constat 2 : le résultat unitaire `invalid` affichait un message vide → « Fichier reçu invalide : le CV actuel est conservé. » en erreur ;
- constat 3 : la réponse d'une création abandonnée pouvait remplacer un import plus récent dans le bandeau → relecture du dernier import seulement, et jamais d'écriture vers un import plus ancien ;
- constat 4 : interrupteur, jeton et HTTPS relus juste avant CHAQUE envoi (y compris le nouvel essai) ;
- constat 5 : une coupure pendant la lecture du flux bénéficie de l'unique nouvel essai (fichier partiel effacé) ; trop volumineux et erreur d'écriture locale restent sans nouvel essai.
Tests ajoutés : backend 5 (trop volumineux avec et sans `Content-Length` sur 2 paquets ; configuration changée entre deux essais : interrupteur, jeton ; coupure puis succès, deux coupures) ; frontend 2 (fichier invalide, réponse de création abandonnée). **Chaque test vérifié rouge sans sa correction.**
Contrôles (30/11) : Pint et PHPStan sans erreur ; frontend lint, **160 tests** et build réussis ; suite backend complète (lancée seule) : **643 tests réussis, 3468 assertions** (≈ 14 min 30, code de sortie 0).

Contre-revue du code T-22 par Codex (`docs/reviews/REVIEW-T-22-contre-revue.md`) : **« À fusionner »** ; les 5 constats rejoués et corrigés, effets de bord vérifiés (garde après l'attente, écriture partielle, flux rompu, trop volumineux au second essai, chemin unitaire, création abandonnée et interrogation), aucun nouveau défaut.

Ajout demandé par le responsable technique après la contre-revue (accord du 30/11) : dans « CV des apprenants », le bouton « Sans CV (n) » est remplacé par une **liste « CV »** (« CV : tous », « Avec CV (n) », « Sans CV (n) »), cohérente avec les autres filtres. **Écart léger avec la maquette cme-01** (bouton « Sans CV »), validé le 30/11. Le serveur renvoie aussi `counts.with_cv` (mêmes filtres et droits, sans le filtre CV). Tests : backend `test_filtre_cv_et_compteurs_avec_et_sans_cv` (compteurs avec et sans CV, recherche appliquée aux deux) ; frontend « liste CV » et anciens tests adaptés.
Contrôles (30/11) : Pint et PHPStan sans erreur ; frontend lint, **161 tests** et build réussis ; suite backend complète (lancée seule) : **643 tests réussis, 3472 assertions** (≈ 19 min, code de sortie 0). Liste vérifiée par le responsable technique dans son navigateur.

## 2026-11-30 — Accélération des tests backend (outillage local)

Mesures (30/11) : suite complète ≈ 19 min 20 ; Laravel démarrait en 12 à 23 s dans Docker (dossier partagé `./backend:/app` très lent à lire depuis Windows) contre ≈ 1 s avec Herd ; 35 tests sur 643 faisaient 56 % du temps (tests de concurrence à `DatabaseMigrations`, base recréée à chaque test).

Retenu avec l'accord du responsable technique (pistes 1, 2 et 4) :
- `vendor/` dans le volume Docker `backend-vendor` du service `php` (le `vendor/` de Windows reste celui de Herd et de PHPStan ; après un changement de `composer.lock` : `docker compose run --rm php composer install`) ;
- MySQL local : `innodb_flush_log_at_trx_commit=2`, `sync_binlog=0` (dev et test uniquement ; risque limité à la dernière seconde d'écritures en cas de plantage du poste) ;
- `#[Group('lent')]` sur les 4 fichiers à base recréée (`CompanyImportConcurrencyTest`, `CvConcurrencyTest`, `CvVersionMigrationTest`, `EventConcurrencyTest`).
Écartés : paratest (nouvelle dépendance, verrous MySQL nommés partagés entre processus) ; image de la base (`schema:dump`) à revoir si besoin.

Commandes : pendant le développement `docker compose run --rm -T php php artisan test --exclude-group=lent` ; **suite complète, seule, avant chaque PR** (la CI lance toujours tout).
Résultats (30/11, suites lancées seules) : suite rapide **617 tests en 4 min 54** ; groupe « lent » 26 tests en 6 min 03 ; suite complète **643 tests réussis, 3472 assertions, 12 min 21** (contre ≈ 19 min 20, − 36 %). Une première suite complète s'est bloquée après une mise en veille du poste (connexions MySQL coupées pendant un test de concurrence) : ne pas mettre le poste en veille pendant une suite.

## 2026-11-30 — T-23 (JD-25) : liste des apprenants côté entreprise

Plan `docs/tasks/PLAN-T-23.md` **v1.1** (revue Codex « validé après corrections mineures », 4 mineurs traités ; contre-revue « Plan validé »). Décisions : « Rencontré × n » avec T-30 ; liste visible avant le jour J ; **liste ouverte après le jour J tant que l'événement reste courant** (écart avec RG-ENT-01, `DECISIONS.md` du 30/11 ; fiche et CV après le jour J tranchés avec T-24) ; désactivés masqués ; initiales ; rien de cliquable avant T-24 ; tri nom, prénom ; référentiels inactifs inclus dans les filtres.

Livré (branche `feature/T-23-apprenants-entreprise`, non commitée) :
- `GET /me/event-learners` (groupe `auth:sanctum` + `session.valid`, `role:entreprise`, `learners.view`) : entreprise et événement courant déduits du compte, paramètres validés seulement (tout autre paramètre ignoré), statut actif imposé ; réponse `state` (`open` / `not_participating`), `event` et `placement` dans la même réponse, `CompanyLearnerResource` en liste blanche (jamais CNIE, téléphone, statut, version ni chemin du CV), 50 par page, chargement groupé (nombre de requêtes constant) ;
- recherche commune (`LearnerFilters`) : ordre « nom prénom » ajouté, dans le même groupe de conditions (profite aussi à la liste CME) ;
- frontend : menu entreprise « Apprenants » (onglet en bas sur mobile), page `/entreprise/apprenants` : recherche pendant la frappe (300 ms), filtres filière, campus, classe, promotion (inactifs marqués) et « CV disponible », compteur annoncé, cartes sur mobile et tableau sur ordinateur (e-mail sous le nom), « Mise à jour… », erreur + Réessayer, aucun résultat, non participante ; jamais de lignes d'un autre événement (retour en page 1 si l'événement courant change).
Hors périmètre : fiche et CV (T-24), « Rencontré × n » et passages (T-30), « Mes passages » (T-33).

Tests : backend `tests/Feature/Companies/CompanyLearnersTest.php` (22 : droits, compte désactivé après une réponse, routes CME fermées, non participante, avant / jour J / terminé mais courant, inscrits actifs seulement, changement de courant A → B, paramètres parasites, recherche accents / majuscules / ordre / e-mail, CNIE et téléphone introuvables, `%` et `_`, filtres et référentiels inactifs, validation, pagination, liste blanche, nombre de requêtes) ; frontend `src/companies/learners.test.tsx` (9) et navigation. Vérifiés rouges sans leur protection : chargement groupé, recherche « nom prénom », changement d'événement (défaut trouvé et corrigé : une page encore en mémoire de l'ancien événement faisait revenir à la page 2).
Recette locale (30/11, navigateur intégré, compte entreprise de démonstration, base locale) : 375 px sans débordement, cartes, recherche « nom prénom » en majuscules, tableau sur ordinateur ; requêtes 200.
Outillage : le volume `backend-vendor` a été recréé par Docker Compose (il avait été créé à la main, avertissement à chaque lancement), contenu conservé.
Contrôles (30/11) : Pint et PHPStan sans erreur ; frontend lint, **170 tests** et build réussis ; suite backend complète (lancée seule) : **665 tests réussis, 3575 assertions** (≈ 10 min 24, code de sortie 0).

Revue du code T-23 par Codex (`docs/reviews/REVIEW-T-23-apprenants-entreprise.md`, « À fusionner après corrections mineures », 3 mineurs, tous dans `CompanyLearnersPage.tsx`), tous corrigés (accord du 30/11) :
- constat 1 (après un changement d'événement, l'échec de la page 1 faisait revenir le cache de l'ancien événement et relançait la page 2 en boucle) : l'événement connu ne change qu'à partir d'une réponse **réussie et à jour** (jamais le cache gardé après une erreur) ; retour en page 1 rendu durable ; « Réessayer » relit seulement la page 1 ;
- constat 2 (page devenue hors limites après des retraits : page vide, « Aucun résultat » et plus de « Précédent ») : retour automatique à la dernière page valide ; « Aucun résultat » seulement si le total est nul ; navigation affichée dès que la page courante dépasse 1 ;
- constat 3 (« Mise à jour… » absent lors de la relecture de la même liste) : affiché pour toute relecture d'une liste déjà visible.
Tests ajoutés : 3 (frontend), **chacun vérifié rouge sans sa correction**. Contrôles (30/11) : frontend lint, **173 tests** et build réussis ; page revérifiée dans le navigateur intégré ; backend non modifié depuis la suite complète verte (665 tests).

Contre-revue du code T-23 par Codex (`docs/reviews/REVIEW-T-23-contre-revue.md`) : **« À fusionner »** ; les 3 constats rejoués et corrigés, effets de bord vérifiés sous StrictMode (changement d'événement et page hors limites dans la même réponse, total nul en page 2, échec de la relecture puis Réessayer), aucun nouveau défaut.

## 2026-11-30 — T-24 (JD-26) : fiche apprenant côté entreprise

Plan `docs/tasks/PLAN-T-24.md` **v1.1** (revue Codex « Plan à revoir » : 1 majeur — coordination des couches modales —, 3 mineurs, traités ; contre-revue « Plan validé »). Décisions : fiche et CV ouverts après le jour J comme la liste (**DECISIONS du 30/11**, écart RG-ENT-01) ; fenêtre modale sur ordinateur (écart de maquette : panneau de `entreprise-ordi-02`) et page sur mobile ; « Démarrer l'entretien » visible et désactivé jusqu'à T-30 ; **compétences actives affichées** (DECISIONS du 30/11, écart PC-15 / ENT-03) ; même 404 pour un apprenant inexistant ou hors périmètre ; entreprise dans la ligne du journal (RG-CV-02).

Livré (branche `feature/T-24-fiche-apprenant-entreprise`, non commitée) :
- `CompanyLearnerScope` : périmètre UNIQUE de l'entreprise (liste T-23, fiche, CV) ; `CvAccess` étendu à l'entreprise (relu à l'émission du lien et au service du fichier) ;
- `GET /me/event-learners/{id}` (fiche, `CompanyLearnerSheetResource` distincte de la liste : champs de la liste sans `has_cv`, compétences actives triées, `cv {version, added_at, source}`) ; `POST /me/event-learners/{id}/cv/link` (périmètre d'abord, même 404, puis `no_cv`, lien signé T-21, aucune ligne de journal) ; journal `cv.viewed` / `cv.downloaded` d'une entreprise complété par `entreprise_id` et `entreprise` ;
- frontend : pile de couches modales (`src/lib/modalLayers.ts`) — seule la couche du dessus traite Échap ; `CvViewer` inscrit son plein écran dans la pile ; fenêtre de fiche (`CompanyLearnerDialog` : arrière-plan inerte, piège de Tab, focus rendu à la ligne, nettoyage au démontage) ; page mobile `/entreprise/apprenants/:id` (Retour qui rend la liste ; arrivée directe → liste) ; état de la liste (recherche, filtres, page) dans l'adresse ; chaque ligne devient un bouton « Voir la fiche de … » ; `owner` primitif `event:<id>` et clé `id:version` pour la visionneuse ; 404 → « Cet apprenant n'est plus disponible » et liste relue.

Tests : backend `tests/Feature/Companies/CompanyLearnerSheetTest.php` (droits, contenu et liste blanche, même 404 pour 7 cas hors périmètre, avant / jour J / terminé mais courant, matrice lien 404 / `no_cv`, aperçu et téléchargement journalisés avec l'entreprise, périmètre perdu après le lien pour 6 causes sans ligne de journal, compte désactivé ou autre compte, version remplacée, fichier illisible, panne du journal, personnel inchangé) ; frontend `src/companies/sheet.test.tsx` (9, avec la **vraie** visionneuse, pdf.js simulé : fenêtre au clavier, 1er Échap ferme le plein écran puis 2e la fenêtre, Tab, démontage pendant le plein écran, mobile avec retour qui garde recherche / filtre / page 2, arrivée directe, CV absent, relecture sans nouveau chargement puis version remplacée, 404 à la relecture, erreur + Réessayer). Vérifiés rouges sans leur protection : entreprise dans le journal ; contrôle de la pile dans la fenêtre ; état dans l'adresse ; identité de la visionneuse.
Recette locale (30/11, navigateur intégré, compte entreprise de démonstration, CV FICTIF de l'apprenant de démonstration) : fenêtre sur ordinateur avec rendu pdf.js réel ; plein écran puis Échap (focus sur « Ouvrir en plein écran ») puis Échap (focus sur la ligne), aucun élément inerte restant ; page mobile à 375 px sans débordement (mesuré), Retour vers la liste.
Contrôles (30/11) : Pint et PHPStan sans erreur ; tests ciblés backend (Companies, consultation des CV) 116 réussis ; frontend lint et build réussis, **183 tests** réussis (dernier passage complet) ; suite backend complète (lancée seule) : **684 tests réussis, 3682 assertions** (≈ 16 min 50, code de sortie 0). Note : le test T-20 « envoi réussi » (`src/cv/cv.test.tsx`) a échoué deux fois sur un passage complet chargé (attente d'une seconde dépassée) puis réussi seul et au passage suivant : test fragile existant, sans lien avec T-24.
Retours des tests fonctionnels du responsable technique (30/11) et refonte de l'interface (accord du 30/11) : seul le nom ouvrait la fiche, sans curseur de clic, et l'interface était jugée trop sommaire. Corrigé : **toute la ligne** du tableau (curseur main, survol, flèche) et toute la carte sur mobile ouvrent la fiche ; liste refaite (en-tête avec événement et emplacement, recherche avec loupe et effacement, filtres en pastilles avec état actif et « Réinitialiser les filtres », tableau aéré à en-tête fixe, badges, lignes de chargement animées, états vides et d'erreur illustrés) ; fiche refaite (fenêtre large en deux colonnes — identité avec bandeau, grand avatar, informations avec icônes, copie de l'e-mail, compétences ; CV à droite —, barre d'action fixe, croix de fermeture, clic sur le fond, fondu ; page mobile avec action fixée en bas). Icônes SVG dessinées à la main (`src/companies/ui.tsx`), animations désactivées si l'utilisateur demande moins d'animations ; aucune dépendance. Test ajouté : clic sur une cellule de la ligne. Recette navigateur : ordinateur et 375 px (aucun débordement), curseur `pointer` mesuré.
Seconds retours (30/11) : **bascule « Tableau / Cartes »** sur ordinateur (choix mémorisé dans le navigateur ; vue en cartes inspirée de l'exemple fourni : avatar carré, badge « CV disponible », nom, filière · campus, e-mail, classe et promotion, bouton « Voir la fiche → », toute la carte cliquable ; sur mobile, cartes comme avant) ; **chargement du CV plus clair** dans la visionneuse partagée (bloc à la taille de l'aperçu, icône qui tourne, message). Tests frontend : attente maximale des `findBy` / `waitFor` portée de 1 à 3 s (`src/test/setup.ts`) — des tests réussis seuls échouaient dans la suite complète chargée (« envoi réussi », T-20) ; test ajouté pour la bascule. Frontend : lint, **184 tests** (deux passages complets consécutifs) et build réussis ; vue en cartes et ouverture depuis une carte vérifiées dans le navigateur.
Troisièmes retours (30/11) : lignes de la vue Tableau **espacées** (une carte par ligne, `border-spacing`) ; fenêtre de fiche **sans défilement horizontal** (colonne du CV bornée `minmax(0, 1fr)`, `min-w-0`, `overflow-x-hidden` ; seul l'aperçu du CV défile s'il est zoomé).

Revue du code T-24 par Codex (`docs/reviews/REVIEW-T-24-fiche-apprenant.md`, 01/12, refonte incluse, « À fusionner après corrections mineures », 4 mineurs, tous côté écran), tous corrigés (accord du 01/12) :
- constat 1 (retour mobile après un changement d'événement : l'ancienne page 2 restait) : le dernier événement connu voyage avec l'état de la liste (paramètre d'adresse `evt`, **jamais envoyé au serveur**) ; au retour, un autre événement remet la page 1 ;
- constat 2 (saisie perdue si la fiche est ouverte avant la fin du délai de recherche) : l'adresse de la liste est enregistrée avec la saisie courante juste avant d'ouvrir la fiche (page 1 si la recherche n'était pas encore lancée) ;
- constat 3 (fenêtre restée ouverte sur un 404, contraire au plan § 3.6) : la fiche signale l'indisponibilité ; sur ordinateur la fenêtre se ferme et un message « Cet apprenant n'est plus disponible » apparaît au-dessus de la liste et reçoit le focus ; la page mobile garde son message ;
- constat 4 (débordement de la page à 768 px avec le tableau) : tableau seulement à partir de 1 024 px (cartes en dessous), défilement limité au tableau. Mesuré dans le navigateur : 768 px → cartes, page 753 px ; 1 024 px → tableau qui défile dans son cadre (711 / 657 px), page 1 009 px ; 1 280 px → page 1 265 px.
Tests ajoutés ou adaptés : 4 (retour après changement d'événement, saisie avant le délai, 404 sur ordinateur, 404 sur mobile), **chacun des trois premiers vérifié rouge avec l'ancien comportement**. Frontend : lint, **187 tests** et build réussis ; backend non modifié depuis la suite complète verte (684 tests).

Contre-revue du code T-24 par Codex (`docs/reviews/REVIEW-T-24-contre-revue.md`, 01/12) : **« À fusionner »** ; les 4 constats rejoués et corrigés ; effets de bord vérifiés sous StrictMode (`evt` faux, absent ou d'un autre événement : jamais envoyé au serveur, au pire page 1 ; historique du navigateur ; 404 avec ligne d'origine disparue) et en navigateur isolé (768 / 1 024 / 1 280 px sans débordement, couches modales) ; aucun nouveau défaut.

## 2026-12-01 — T-45 (JD-45) : suggestions d'entreprises aux apprenants (« Suggérée pour vous »)

Ticket créé le 30/11 dans le sprint S3 (la suggestion de la décision du 16/11 n'apparaissait pas dans Jira). Plan `docs/tasks/PLAN-T-45.md` **v1.1** (revue Codex « Plan validé après corrections mineures » : départage du tri, matrice des désactivations, budget de requêtes ; code démarré sans contre-revue du plan, accord du 01/12). **Signalé** : les règles « V2 » RG-ENTR-08, RG-APP-01 et RG-APP-02 sont citées mais absentes du CDC du dépôt ; règle appliquée : DECISIONS du 16/11. Décisions : badge dans « Ma journée » (page « Entreprises » en T-40) ; suggérées en premier avec badge rouge et raison ; **filière désactivée** ne compte plus, comme une compétence (**DECISIONS du 01/12**) ; seule l'intersection est montrée.

Livré (branche `feature/T-45-suggestions-entreprises`, non commitée) :
- `CompanySuggestions` : filière active de la classe actuelle OU compétences actives de l'apprenant, croisées avec les profils recherchés des seules entreprises de « Ma journée » ; raisons = intersection (libellés) ; chaque critère désactivé disparaît seul ; quatre requêtes au plus ;
- `GET /me/learner-event` : chaque entreprise porte `suggested` et `reasons {filiere, competences}` (vides si non suggérée) ; ordre : suggérées puis nom sans accents ni majuscules puis identifiant ; périmètre et champs existants inchangés ;
- « Ma journée » : compteur « dont X suggérée(s) pour vous », carte bordée de rouge, badge rouge « Suggérée pour vous » et raison (« Votre filière : … · Vos compétences : … »).

Tests : backend `tests/Feature/Events/LearnerSuggestionsTest.php` (8 : filière / compétence / les deux / aucune / sans profil ; désactivations croisées où l'autre critère reste ; compétence désactivée avec filière active ; filière de la classe actuelle ; compétences d'un autre apprenant ; ordre sans accents et départage ; périmètre et sentinelles sur tout le JSON ; nombre de requêtes constant) et `EventTest` adapté ; frontend `src/events/suggestions.test.tsx` (3). Vérifiés rouges sans leur protection : filtre « filière active », tri sans accents.
Recette locale (01/12, navigateur intégré, comptes de démonstration ; l'entreprise de démonstration recherche déjà « .NET », compétence de l'apprenant de démonstration — aucune donnée modifiée) : « Entreprise Démo » en tête, badge rouge, « Votre compétence : .NET », « dont 1 suggérée pour vous » ; 375 px sans débordement.
Contrôles (01/12) : Pint et PHPStan sans erreur ; frontend lint, **190 tests** et build réussis ; suite backend complète (lancée seule) : **692 tests réussis, 3712 assertions** (≈ 15 min 20, code de sortie 0).

Revue du code T-45 par Codex (`docs/reviews/REVIEW-T-45-suggestions.md`, « À fusionner après corrections mineures », 2 mineurs, 1 suggestion), tous traités (accord du 01/12) :
- constat 1 (après une actualisation en erreur, anciennes suggestions affichées sans avertissement ; défaut antérieur hérité) : les dernières informations restent visibles (utiles le jour J) avec l'avertissement « Actualisation impossible : vous voyez les dernières informations connues, qui peuvent avoir changé » et « Réessayer » ; le message d'erreur complet reste pour un premier chargement en échec ;
- constat 2 (débordement à 375 px avec un nom sans espace ou un emplacement long autorisés) : nom, emplacement et raison bornés à la carte (`min-w-0`, `max-w-full`, coupure des mots longs) ; mesuré dans le navigateur avec textes injectés (nom de 150 caractères, emplacement long) : page 375 px, pastille terminée à 342 px ;
- suggestion 3 : test du plafond de **quatre requêtes** pour le calcul des suggestions (quatre branches exercées, 20 entreprises) ; mention « deux requêtes » corrigée dans le plan.
Tests : frontend « revue constat 1 » (succès → erreur → Réessayer en erreur → succès avec une autre liste), vérifié rouge sans la correction ; backend 9 tests de suggestions. Contrôles (01/12) : Pint et PHPStan sans erreur ; frontend lint, **191 tests** (deux passages complets consécutifs) et build réussis ; un test T-24 (fenêtre de fiche, 5 s) a échoué une fois dans un passage chargé puis réussi aux deux suivants (instabilité sous charge, à surveiller) ; backend non modifié hors tests depuis la suite complète verte (692 tests).

Contre-revue du code T-45 par Codex (`docs/reviews/REVIEW-T-45-contre-revue.md`, « À fusionner après corrections mineures ») : débordement mobile corrigé (8 cas mesurés à 375 px), plafond de requêtes traité ; constat 1 partiel → **résiduel corrigé** (accord du 01/12) : après « aucun événement » (`null`) puis une actualisation en erreur, deux alertes et deux « Réessayer » s'affichaient ; l'avertissement « dernières informations connues » ne s'affiche plus que si un événement est affiché (`data != null`), exclusif de l'erreur complète. Test ajouté (`null` → erreur → Réessayer en erreur → `null` : une seule alerte et un seul bouton à chaque étape), vérifié rouge avec l'ancienne condition. Frontend : lint, **192 tests** et build réussis ; backend non modifié depuis le passage de la contre-revue (`tests/Feature/Events`, 84 tests réussis, communiqué par Codex) et la suite complète verte (692 tests, avant l'ajout du test de plafond).

## 2026-12-01 — T-15 (JD-20) : programme de l'événement

Plan `docs/tasks/PLAN-T-15.md` **v1.1** (revue Codex « Plan validé après corrections mineures » : contrôle de rôle des lectures, mutations sous verrou, transitions frontend, contenu du journal ; code démarré sans contre-revue du plan, accord du 01/12). Décisions (**DECISIONS du 01/12**, deux lignes) : salle et intervenants facultatifs ; « Veille de l'événement » hors programme ; programme **indicatif** ; heures sans date ; ordre par heure de début (réordonner = modifier les horaires) ; créneaux contigus permis ; archivé en lecture seule ; page « Programme » (événement courant) pour la CME (gestion) et la Direction (lecture), « Événement et programme » pour l'administrateur.

Livré (branche `feature/T-15-programme`, non commitée) :
- table `event_program_items` (heures `TIME`, libellé ≤ 150, description ≤ 1 000, salle ≤ 150, intervenants ≤ 255 ; suppression en cascade avec l'événement) ; `ProgramService` : verrou de l'événement en premier pour ajout, modification et suppression, archivé → 409, créneau relu après le verrou (autre événement → 404), RG-PRG-02 sur la paire obtenue, RG-PRG-01 strict (contigus permis) avec message « Ce créneau chevauche « … » (HH:MM – HH:MM) », journal dans la même transaction (`program.item_created / item_updated / item_deleted`, champs changés seulement, lisible après suppression) ;
- routes `GET /events/{id}/program`, `GET /events/current/program` (rôles administrateur, CME, Direction **et** `program.view`), `POST/PATCH/DELETE /events/{id}/program[/{item}]` (rôles administrateur, CME **et** `program.manage`) ; `program` ajouté à `/me/learner-event` et `/me/company-event` (courant seulement, après les vérifications ; contexte de la fiche de connexion inchangé) ;
- frontend : bloc « Programme de la journée » (liste, ajout, modification, suppression confirmée, erreurs sur le formulaire, saisie conservée, double clic bloqué, remise à zéro au changement d'événement) dans « Événement et programme » et dans la nouvelle page « Programme » (menu CME et Direction, selon le rôle) ; lecture seule dans « Ma journée » et l'accueil entreprise (« Le programme sera bientôt publié » si vide) ; l'accueil entreprise signale désormais les « dernières informations connues » au lieu de l'erreur complète quand des données existent.

Tests : backend `ProgramTest` (45 : ajout, modification partielle, suppression, 404 inter-événements, `event_id` ignoré, RG-PRG-02, 11 validations, bornes, 7 chevauchements, contigus, réordonnancement, archivé sur les 3 écritures, terminé modifiable, cascade, journal, aucune trace sur refus, échec du journal → rien écrit, courant ou null, « Ma journée », accueil entreprise, matrice 5 rôles × 5 routes) et `ProgramConcurrencyTest` (4, groupe « lent », deux connexions MySQL : deux ajouts qui se chevauchent, deux modifications partielles, ajout et suppression pendant un archivage) ; frontend `src/events/program.test.tsx` (14) et menus mis à jour. Vérifiés rouges sans leur protection : contrôle de rôle des lectures (matrice : lectures par événement et du courant), verrou de l'événement (concurrence : l'enfant n'attend plus), remise à zéro par événement (frontend).
Recette locale (01/12, navigateur intégré, compte CME de démonstration) : ajout 12:30–12:45, chevauchement 12:40 refusé avec le libellé et saisie conservée, 12:45–14:15 accepté, intervenants longs sans espace à 375 px sans défilement horizontal, suppressions confirmées ; créneaux de recette supprimés ensuite (programme local vide). « Ma journée » (apprenant de démonstration) : « Le programme sera bientôt publié ». Remarque : sur mobile, la confirmation de suppression apparaît sous la liste.
Hors programme, dans la même branche (accord du 01/12, **DECISIONS du 01/12**) : latitude et longitude retirées du formulaire « Événement et programme » (aucun écran ne les utilisait) ; elles ne sont plus envoyées, les valeurs existantes ne sont pas effacées ; colonnes et règles serveur inchangées. Test frontend ajouté (champs absents, corps sans coordonnées).
Contrôles (01/12) : Pint et PHPStan sans erreur ; frontend lint, **207 tests** et build réussis (après le retrait des coordonnées) ; suite backend rapide (`--exclude-group=lent`) : **712 tests réussis, 3799 assertions** ; `ProgramConcurrencyTest` (4) réussi à part. Suite complète (avec le groupe « lent ») : à lancer seule avant la PR.

Revue du code T-15 par Codex (`docs/reviews/REVIEW-T-15-programme.md`, « À fusionner après corrections mineures », 2 mineurs, aucun défaut serveur ; Codex : `tests/Feature/Events` 133 tests réussis), les deux traités (accord du 01/12) :
- constat 1 (l'écran administrateur restait modifiable après un 409 « archivé » par un autre, la liste des événements n'étant pas relue) : le bloc suit l'état `archived` renvoyé avec le programme (mention « Événement archivé : le programme est en lecture seule », commandes retirées, message du refus conservé) ; une écriture relit aussi les événements ;
- constat 2 (formulaire et confirmation ouverts en bas de liste, focus non déplacé) : blocs rendus sous la ligne concernée, focus dans le bloc ouvert, rendu au bouton d'origine (annulation, enregistrement) ou à « Ajouter un créneau » (suppression) ; message d'une suppression refusée affiché dans la confirmation.
Tests frontend ajoutés (« constat 1 » : liste non archivée et programme relu archivé ; « constat 2 » : assertions de focus pour Modifier, Enregistrer, Supprimer, Annuler, Ajouter), chacun vérifié rouge sans sa correction. Recette (navigateur intégré, compte CME de démonstration, 375 px, sans rien modifier) : confirmation ouverte sous la ligne (574–748 px, écran de 812 px), focalisée, focus rendu à « Supprimer » à l'annulation ; aucun défilement horizontal. Frontend : lint, **209 tests** et build réussis ; backend non modifié depuis la revue.

Contre-revue du code T-15 par Codex (`docs/reviews/REVIEW-T-15-contre-revue.md`, « À fusionner après corrections mineures ») : constat 1 corrigé ; constat 2 partiel → **résiduel corrigé** (accord du 01/12) : après un enregistrement ou une suppression, le retour du curseur était tenté pendant la relecture, sur un bouton encore grisé, puis abandonné. La demande reste désormais en attente tant que la cible est absente ou grisée, et elle est abandonnée si l'utilisateur a placé le curseur ailleurs. Test ajouté (relecture retardée après modification puis suppression : curseur sur « Modifier », puis sur « Ajouter un créneau », dès la fin de la relecture), vérifié rouge sans la correction. Frontend : lint, **210 tests** et build réussis. Suite backend complète (lancée seule, groupe « lent » compris) : **742 tests réussis, 3936 assertions** (≈ 14 min, code de sortie 0) ; backend inchangé depuis.

## 2026-12-01 — T-40 (JD-32) : espace apprenant — « Ma journée », entreprises présentes, état du CV

Ticket déplacé du sprint S5 au sprint S3 (accord du 01/12) ; « Mes passages » (APP-02) séparé dans **JD-46** (T-40b, sprint S5, après T-30). Plan `docs/tasks/PLAN-T-40.md` **v1.1** (revue Codex « Plan validé après corrections mineures » : valeurs manquantes et normalisation des filtres, filtres inconnus dans l'adresse, deux requêtes indépendantes dans « Ma journée » ; code démarré sans contre-revue du plan, accord du 01/12). Décisions (**DECISIONS du 01/12**, T-40) : seulement les informations disponibles (nom, secteur s'il est renseigné, emplacement, suggestion) — **écart avec APP-01** (ni description ni site web, non fournis par l'import) ; recherche par nom, filtres secteur et étage ; 3 premières entreprises dans « Ma journée » ; « Rencontrée » avec JD-46.

Livré (branche `feature/T-40-espace-apprenant`, non commitée ; **frontend seulement**, aucune route, migration ni permission nouvelle) :
- page « Entreprises » (`/ma-journee/entreprises`, onglet du menu apprenant) : même réponse et même cache que « Ma journée » ; suggérées d'abord (badge, raison) ; recherche sans accents, majuscules ni espaces en trop ; filtres « Secteur » (+ « Secteur non renseigné ») et « Étage » (+ « Étage non renseigné », table seule comprise), options tirées de la liste complète, valeurs techniques sans collision (`s:` / `f:` / `aucun`) ; état dans l'adresse, conservé au retour ; valeur inconnue retirée seulement après une lecture réussie avec un événement (recherche et filtres valides gardés) ; « Effacer les filtres », « Aucune entreprise ne correspond » ; page ouverte en haut (elle gardait le défilement de « Ma journée », vu en recette) ;
- « Ma journée » : ordre de la maquette (événement, **état du CV**, programme, entreprises) ; état du CV indépendant de l'événement (même cache que « Mon CV ») : « CV disponible pour les entreprises · ajouté le … » ou « CV manquant : contactez l'équipe CME » (APP-00) seulement sur réponse réussie `null` ; en erreur, l'erreur du bloc remplace l'ancien état, avec sa propre reprise ; 3 premières entreprises et « Tout voir (N) » ;
- composants partagés `src/learner/` (carte entreprise, filtres, état du CV).
Signalé : « Mon CV » garde « Aucun CV validé pour l'instant » (libellé d'APP-00 appliqué dans « Ma journée » seulement).

Tests : frontend `src/learner/learnerSpace.test.tsx` (14 : normalisation ; options avec variantes, valeur manquante, libellé ressemblant à l'option spéciale ; résumé de 3 et « Tout voir » ; moins de 3, aucune ; CV disponible / manquant ; sans événement ; deux requêtes indépendantes et reprises ciblées ; CV disponible → erreur → manquant → erreur → disponible ; réponse retardée ; onglet actif ; recherche et filtres ; lien direct retardé avec valeur inconnue ; adresse inchangée en erreur ; `null` → erreur (une alerte) ; dernières informations) ; tests T-45, T-15 et menus adaptés. Vérifiés rouges sans leur protection : contrôle « lecture réussie » avant de nettoyer l'adresse (4 fois sur 4 après stabilisation du contrôle négatif), erreur du CV qui remplace l'ancien état, limite de 3 entreprises.
Recette locale (01/12, navigateur intégré, apprenant de démonstration, 375 px, sans rien modifier) : « Ma journée » (CV disponible au 27/11/2026, programme, 3 entreprises, « Tout voir (7) ») ; « Entreprises » ouverte en haut, filtre secteur « ERP » → 1 entreprise, conservé après un aller-retour vers « Mon CV » ; aucun défilement horizontal.
Contrôles (01/12) : frontend lint, **224 tests** et build réussis (le test T-24 « fenêtre au clavier » a échoué une fois sous charge puis réussi, instabilité déjà notée) ; backend non modifié (dernière suite complète : 742 tests, T-15).

Revue du code T-40 par Codex (`docs/reviews/REVIEW-T-40-espace-apprenant.md`, « À fusionner après corrections mineures », 1 mineur ; lint, 91 tests ciblés et build réussis chez Codex) traitée (accord du 01/12) :
- constat 1 (une liste déjà en cache reste « réussie » pendant sa relecture : des filtres valides pour la nouvelle liste étaient retirés d'après l'ancienne, sans retour) : l'adresse n'est nettoyée qu'à la **fin** d'une lecture réussie (`isFetching` faux), jamais pendant une relecture ni après un échec.
Tests ajoutés (ancienne liste en cache + relecture retardée qui rend les filtres valides : adresse et menus gardés, une seule entreprise affichée ; ancienne liste en cache + relecture en échec : adresse inchangée), tous deux rouges avec l'ancienne condition (3 fois sur 3). Frontend : lint, **226 tests** et build réussis ; backend non modifié.

Contre-revue du code T-40 par Codex (`docs/reviews/REVIEW-T-40-contre-revue.md`, « À fusionner après corrections mineures ») : constat 1 partiel → **résiduel corrigé** (accord du 01/12) : hors connexion, une relecture « suspendue » n'est pas « en cours » ; l'adresse était encore nettoyée d'après l'ancienne liste. Le nettoyage attend désormais une lecture à l'arrêt (`fetchStatus` « idle »). Test ajouté (ancienne liste en cache, réseau coupé : aucun appel et adresse inchangée ; retour du réseau : filtres gardés, une seule entreprise), rouge avec l'ancienne condition (3 fois sur 3). Frontend : lint, **227 tests** et build réussis ; backend non modifié (dernière suite complète : 742 tests).

## 2026-12-01 — T-46 (JD-47) : page de connexion animée « monde IT »

Demande du responsable technique (01/12, amélioration du front-end avant T-30) ; trois tickets créés dans le sprint S3 : JD-47 (T-46), JD-48 (T-47), JD-49 (T-48). Aperçus présentés : animation **D + E combinés** retenue ; bandeau animé sur mobile ; photo du campus supprimée ; code démarré sans revue du plan (accord du 01/12). Plan `docs/tasks/PLAN-T-46.md` v1.1. Remplace le choix du 14/11 (photo du campus sur grand écran, noté dans le code seulement).

Livré (branche `feature/T-46-connexion-animee`, non commitée ; **frontend seulement**, aucune dépendance) :
- `src/auth/LoginShowcase.tsx` : panneau gauche (grand écran) et bandeau (mobile, ≈ 206 px) — fond indigo avec grille de points et halos, **symboles du métier** (`</>`, `{ }`, `git`, `SQL`, `npm`…) qui montent, **éditeur** `rencontre.ts` qui tape 5 lignes de code fictif puis affiche « Entretien commencé », cycle de 12 s ; accroche « Là où les talents du code rencontrent les entreprises. » et trois pastilles ;
- animations CSS dans `src/auth/showcaseStyles.ts` (injectées par le composant) : seulement si l'appareil ne demande pas « moins d'animations », sinon état final immobile ; uniquement `transform`, `opacity` et largeur en `steps()` ;
- panneau décoratif (`aria-hidden`, rien de focalisable) ; titre « JobDating » gardé pour les lecteurs d'écran ; formulaire, messages et connexion inchangés ; `src/assets/campus-youcode.jpg` supprimée.

Tests : `src/auth/loginShowcase.test.tsx` (4 : panneaux décoratifs et sans élément focalisable ; formulaire et titre inchangés, plus de photo ; largeur de frappe = longueur de chaque ligne ; aucune animation hors du bloc « no-preference »), ce dernier vérifié rouge avec une animation hors du bloc. Recette (navigateur intégré, 1280 × 760 et 375 px) : tout tient sur un écran, frappe et badge observés (largeur de la ligne 5 : 0 → 177 px puis remise à zéro), symboles visibles, aucun défilement horizontal ; mode « moins d'animations » non émulable dans le navigateur intégré (couvert par le test). Frontend : lint, **231 tests** et build réussis (le test T-24 « fenêtre au clavier » a encore échoué une fois sous charge puis réussi) ; backend non modifié.

Formulaire refait en **style terminal** (retour du responsable technique le 01/12 : formulaire « moche » avec le nouveau panneau ; trois styles proposés en aperçu, « terminal » retenu, en grand et non dans une petite carte, avec œil, icônes, pastilles de profil et bouton animé) :
- fenêtre `connexion.sh` sombre en grand (≈ 600 × 780 px à 1440 px de large), invite `$ jobdating login`, titre « Connexion » ;
- pastilles de profil (Entreprise, Apprenant, Équipe) qui adaptent l'aide de l'identifiant (`aria-describedby`), sans rien envoyer au serveur ; second clic = aide générale ;
- champs larges en police à chasse fixe avec icônes (utilisateur, cadenas), **œil** afficher / masquer le mot de passe (`aria-pressed`, libellé « Afficher / Masquer le mot de passe ») ;
- bouton menthe `./ Se connecter →` (flèche qui glisse au survol, indicateur de chargement « Connexion… » pendant l'envoi) ; messages (session expirée, avis, erreurs) en lignes de terminal ; libellés, messages, liens et logique de connexion inchangés (symbole `›` hors des libellés).
Tests ajoutés (pastilles et aide ; œil sans envoi du formulaire ; « Connexion… » désactivé, un seul envoi), œil et blocage du double envoi vérifiés rouges sans leur protection. Recette : 1440 × 860 (aucun défilement horizontal), 375 px (pastilles sur une ligne, bouton à 839 px pour un écran de 812 px : léger défilement). Frontend : lint, **234 tests** et build réussis.

Revue du code T-46 par Codex (`docs/reviews/REVIEW-T-46-connexion.md`, 02/12, « À fusionner après corrections mineures », 2 mineurs ; lint, 23 tests et build réussis chez Codex, mouvement réduit émulé : aucune animation) traitée (accord du 02/12), avec un **compactage** demandé :
- constat 1 (texte indicatif « Votre identifiant » à 2,46:1) : opacité 80 %, contraste mesuré dans le navigateur **5,85:1** ;
- constat 2 (badge « Entretien commencé » posé sur la fin de la ligne 5 dans le bandeau mobile) : badge remis dans le flux, sur la rangée du curseur, sous les lignes (mesuré à 375 px : ligne 5 jusqu'à 182 px, badge à partir de 188 px) ;
- compactage (bouton sous l'écran à 375 × 812 et 1024 × 700) : champs et bouton de 48 px sous 1024 px de large, marges réduites, invite `$ jobdating login` masquée sur mobile, « Mot de passe oublié ? » affiché sur la ligne du libellé mais placé après le champ dans le code (ordre du clavier inchangé). Bas du bouton mesuré : **750 px** (375 × 812), **677 px** (1024 × 700), **629 px** (1280 × 700), **754 px** (768 × 1024) ; aucun défilement horizontal.
Le pré-remplissage signalé par le responsable technique venait du navigateur (mots de passe enregistrés pour `localhost`), pas du code : aucune valeur par défaut ; rien changé.
Tests ajoutés (badge dans le flux après la ligne 5, vérifié rouge en position absolue ; lien après le champ dans l'ordre du clavier ; opacité du texte indicatif). Frontend : lint, **237 tests** et build réussis.

Contre-revue du code T-46 par Codex (`docs/reviews/REVIEW-T-46-contre-revue.md`, 02/12, « À fusionner après corrections mineures » : constats 1 et 2 corrigés ; compactage partiel) traitée (accord du 02/12, option A pour le point 1) :
- point 1 (bouton sous l'écran quand un message est affiché) : avec un message (session expirée, avis, erreur), la page se resserre — bandeau mobile réduit au titre, lignes `$ jobdating login` et « # Choisissez votre profil… » masquées, marges et messages réduits ; tout revient sans message. Bas du bouton mesuré (sans message / session expirée / avis / les deux), écran de hauteur indiquée : 375 × 812 → 749 / 590 / 610 / 676 ; 768 × 1024 → 753 / 570 / 570 / 616 ; 1024 × 700 → 677 / 622 / 622 / 688 ; 1280 × 700 → 629 / 559 / 569 / 612 ; 1920 × 1080 → 762 / 749 / 749 / 772 ; aucun défilement horizontal ;
- point 2 (lien « Mot de passe oublié ? » sur le libellé avec texte agrandi) : grille à deux colonnes (libellé, lien) sur la 1re rangée, retour à la ligne dans chaque colonne ; lien toujours après le champ dans le code. Chevauchement mesuré : 0 à 375 px (texte normal et texte à 200 %) et à 188 px de large (zoom de page 200 %).
Tests ajoutés (avec message : introduction masquée et bandeau réduit, vérifié rouge sans la correction ; sans message : tout affiché ; libellé et lien dans deux colonnes). Un test contenait un caractère de contrôle (`` devenu retour arrière), corrigé. Frontend : lint, **240 tests** et build réussis. Note : le serveur backend de prévisualisation s'est bloqué une fois (requête sans réponse) et a été redémarré.

Deuxième contre-revue du code T-46 par Codex (`docs/reviews/REVIEW-T-46-contre-revue-2.md`, 02/12) : **« À fusionner »** — points 1 et 2 corrigés (bouton dans la fenêtre dans les 20 combinaisons taille / message, aucun chevauchement libellé / lien y compris texte à 200 %, ordre du clavier conservé, aucune animation en mouvement réduit) ; lint, 29 tests (`src/auth`) et build réussis chez Codex ; aucun nouveau constat.

## 2026-12-02 — T-47 (JD-48) : apprenant, page « Entreprises » — vue Cartes par défaut

Demande du responsable technique (01/12) ; aperçu Cartes / Liste présenté et validé le 02/12 : bascule sur ordinateur seulement, mêmes cartes dans « Ma journée ». Code démarré sans revue du plan (tâche d'interface). **Frontend seulement.**

Livré (branche `feature/T-47-entreprises-cartes`, non commitée) :
- nouvelle carte d'entreprise : initiales sur fond de couleur propre à l'entreprise (déduite de l'identifiant), nom, secteur en pastille (« Secteur non renseigné » sinon), **emplacement en grand** (Étage / Table, « Emplacement à venir » sinon) ; entreprise suggérée : bandeau et bordure rouges, badge « Suggérée pour vous », raison ; grille 1 colonne sur mobile, 2 à 3 sur ordinateur ;
- vue **Liste** compacte (initiales, nom, badge « Suggérée », secteur, raison, emplacement à droite) ; bascule **Cartes (par défaut) / Liste** visible sur ordinateur seulement (sur mobile : toujours les cartes), choix mémorisé dans le navigateur (`jobdating.entreprises.vue`), cartes par défaut si le stockage est indisponible ;
- « Ma journée » : les 3 entreprises du résumé utilisent la même carte, en grille.
Inchangés : données, ordre, recherche, filtres, adresse, états d'erreur (T-40).

Tests : `src/learner/companyViews.test.tsx` (5 : cartes par défaut ; contenu de carte ; Liste, cartes cachées sur ordinateur, choix mémorisé et repris ; stockage indisponible ; « Ma journée »), vérifiés rouges avec une vue Liste par défaut ; test T-14 de « Ma journée » adapté (étage et table séparés). Recette (navigateur intégré, apprenant de démonstration, 1366 × 860 et 375 px) : grille de 3 cartes, bascule Liste puis retour Cartes, « Ma journée » en cartes, aucun défilement horizontal (les entreprises de démonstration n'ont pas d'emplacement : « Emplacement à venir »). Frontend : lint, **245 tests** et build réussis (11 échecs par délai lors d'un passage lancé en même temps qu'un autre, puis suite complète seule verte) ; backend non modifié.

Revue du code T-47 par Codex (`docs/reviews/REVIEW-T-47-cartes.md`, 03/12, « À fusionner après corrections mineures », 2 mineurs ; lint, 87 tests ciblés et build réussis chez Codex) traitée (accord du 03/12) :
- constat 1 (vue Liste : un étage et une table de 50 caractères, longueurs autorisées, prenaient toute la ligne et écrasaient le nom et la raison, le reste étant coupé) : colonne emplacement bornée à 35 % de la ligne, pouvant rétrécir et passer à la ligne ; « À venir » en `slate-500`. Mesuré dans le navigateur avec des valeurs fictives de longueur maximale (réponse remplacée dans la page, base inchangée), à 1024 et 1280 px : liste 736 px sans débordement, bloc nom / raison 397 px, emplacement 246 px, ligne de 165 px ;
- constat 2 (libellés « Étage » / « Table » à 4,41:1) : `slate-600`, contraste mesuré **7,02:1**.
Tests ajoutés (colonne bornée, vérifié rouge avec l'ancienne classe ; libellés assombris). Frontend : lint, **247 tests** et build réussis. Note : premier démarrage à froid du backend de prévisualisation > 30 s (limite de PHP), rapide ensuite.

Contre-revue du code T-47 par Codex (`docs/reviews/REVIEW-T-47-contre-revue.md`, 03/12, « À fusionner après corrections mineures ») : constats 1 et 2 corrigés (mesures de 1024 à 1280 px, contrastes 7,02:1 et 4,76:1) ; **nouveau constat corrigé** (accord du 03/12), antérieur aux corrections : dans les cartes, une raison de suggestion avec un mot très long (100 caractères sans espace) ne rétrécissait pas et sa fin était coupée (page « Entreprises » et « Ma journée »). Le texte de la raison peut désormais rétrécir et passer à la ligne (`min-w-0`). Mesuré dans le navigateur (réponse fictive remplacée dans la page) : à 375 px, carte 343 px, raison 310 px sans débordement ; à 1280 px, carte 235 px, raison 201 px sans débordement. Test ajouté, vérifié rouge sans la correction. Frontend : lint, **248 tests** et build réussis.

CI de la PR #27 (03/12) : l'étape « Audit des dépendances » du backend échouait sur deux avis de sécurité publiés la nuit précédente pour `laravel/framework` 12.72.0 (validation contournée par une clé de tableau vide ; déni de service par corps JSON forgé, gravité haute). Correction appliquée par Auto-fix sur la branche : `composer update laravel/framework --with-dependencies` dans la contrainte existante `^12.0` → **12.75.0**, plus des correctifs de dépendances liées (Symfony 7.4.x, Guzzle, Carbon, Monolog…) ; seul `composer.lock` change, aucune dépendance ajoutée. `composer audit` sans avis ; PHPStan sans erreur ; suite backend complète (lancée seule) : **742 tests réussis, 3936 assertions**. À faire sur le poste : `composer install` dans `backend/` pour le serveur local (Herd), le volume Docker est déjà à jour.

## 2026-12-03 — T-48 (JD-49) : entreprise, page « Apprenants » — vue Cartes par défaut

Demande du responsable technique (01/12). **Frontend seulement**, changement minimal : sans choix mémorisé (ou si le stockage du navigateur est indisponible), la page « Apprenants » de l'entreprise s'ouvre en **Cartes** sur ordinateur ; un « Tableau » déjà choisi sur l'appareil reste respecté ; bascule, cartes, tableau, filtres et fiche inchangés.

Tests : les parcours existants qui vérifient le tableau partent désormais d'un « Tableau » mémorisé ; test de la bascule réécrit (cartes par défaut, carte cliquable, « Tableau » choisi puis gardé au rechargement), vérifié rouge avec l'ancien défaut ; test « stockage indisponible → cartes ». Recette (navigateur intégré, compte entreprise de démonstration, 1366 × 860) : cartes affichées par défaut, bouton « Cartes » actif. Frontend : lint, **249 tests** et build réussis ; backend non modifié.

Hors tâche, même branche : `docs/BACKLOG.md` reçoit les tickets créés le 03/12 — T-44 (**JD-50**, Suivi des passages avec commentaires CME, évolutions V3 1 et 3, sprint S5) et T-49 (**JD-51**, erreurs à corriger avant la recette, sprint S6), jusque-là notés « Jira à créer ».

Revue du code T-48 par Codex (`docs/reviews/REVIEW-T-48-cartes.md`, 03/12) : **« À fusionner »**, aucun défaut ; lint, 44 tests (`src/companies`) et build réussis chez Codex ; contrôle complémentaire des cinq valeurs lues (aucune, `table`, `cards`, inconnue, lecture en échec). Une suggestion de couverture, non bloquante, traitée (accord du 03/12) : tests « Cartes » mémorisé et valeur inconnue → cartes, écriture du stockage en échec → la bascule fonctionne quand même (vérifié rouge sans le `try/catch`). Frontend : lint, **252 tests** et build réussis.

## 2026-12-03 — T-30 (JD-27) : démarrer et terminer un entretien

Plan `docs/tasks/PLAN-T-30.md` **v1.3** : revue Codex (« Plan à revoir », 5 constats), contre-revue (« Plan à revoir », 1 majeur et 2 mineurs), vérification (« Plan validé après corrections mineures », 1 mineur corrigé en v1.3) ; décisions 1 à 10 confirmées le 03/12 (texte proposé pour `DECISIONS.md`, non encore ajouté).

Livré (branche `feature/T-30-entretien`, non commitée) :
- tables `passages` (aucune unicité métier, annulation logique, clés étrangères restrictives) et `passage_attempts` (table technique, unicité `(user_id, attempt_id)`, jamais exposée) ;
- `PassageService` : démarrer (verrous événement partagé → participation de l'entreprise → tentatives → passages, lectures verrouillantes, reprise d'une tentative, filet des 10 s sauf « Nouvel entretien », heure et jour J pris **après** toutes les attentes), terminer (idempotent), annuler (logique, définitive, idempotente, aussi sur « Évalué ») ; reprise des interblocages puis 409 `event_busy` ; violation d'unicité → transaction annulée puis relecture ;
- `PassageEventUsage` remplace `NoEventUsage` (supprimé) : compte historique de **protection**, annulés compris (date verrouillée, suppression d'événement et retraits refusés) ; champs `passages`, `date_locked`, `can_remove` documentés comme tels ; rencontres affichées via `Passage::counted()` (annulés exclus) ;
- routes `POST /me/passages`, `GET /me/passages/{id}`, `POST /me/passages/{id}/finish` (rôle entreprise + `passages.create`), `POST /me/passages/{id}/cancel` (+ `passages.cancel`) ; 404 identique hors périmètre (inexistant, autre entreprise, ancien événement, aucun courant, entreprise non inscrite) ; liste : `meetings` (une sous-requête) ; fiche : `meetings`, `last_meeting`, `can_start` ;
- journal : `passage.started`, `passage.finished`, `passage.cancelled` (catégorie Passages existante), une trace par changement réel, aucune donnée d'évaluation ;
- frontend : barre d'action de la fiche (`InterviewAction` : Démarrer ; « Déjà rencontré à HH:MM », Reprendre sans création, Nouvel entretien confirmé ; tentative gardée et Réessayer avec le même identifiant ; issues définitives 404 / 409 / 422) ; écran `/entreprise/entretien/:id` (CV à gauche sur ordinateur, bandeau, « Passage n° k », zone de grille « disponible prochainement », Terminer, Annuler confirmé, états À évaluer / Évalué / Annulé / lecture seule après le jour J) ; retour à la liste avec sa recherche et un message ; badge « Rencontré × n » (cartes, tableau, mobile).

Tests : backend `PassageTest` (37) et `PassageConcurrencyTest` (10, groupe « lent », deux connexions MySQL : deux démarrages simultanés avec image de lecture antérieure, même tentative en double, retrait apprenant / entreprise, changement de date, retrait du courant dans les deux ordres, attente sur un passage annulé à minuit, Terminer contre Annuler). Vérifiés rouges sans leur protection : lecture verrouillante du filet ; contrôle du jour J avant les attentes. Frontend `src/companies/interview.test.tsx` (20).
Recette (03/12, navigateur intégré, compte entreprise de démonstration, données **fictives injectées dans la page**, aucune écriture dans la base locale) : badge, « Déjà rencontré », confirmation, écran d'entretien (1366 px et 375 px), Terminer et Annuler avec retour et message. Retouches : boutons sur une ligne, numéro de passage sous le nom sur mobile, message de retour retiré de l'historique.
Contrôles (03/12) : Pint et PHPStan sans erreur ; frontend lint, **272 tests** et build réussis. Suite backend complète (seule, groupe « lent » compris, ≈ 17 min) : **787 réussis, 2 échecs** — les tests de liste blanche T-23 / T-24 attendaient l'ancienne liste de champs ; mis à jour (`meetings` ; fiche : `last_meeting`, `can_start`), les deux fichiers relancés : **41 tests réussis**. Code applicatif inchangé depuis la suite.
À faire en local : `php artisan migrate` (deux nouvelles tables), sinon la liste et la fiche de l'entreprise échouent.

Revue du code T-30 par Codex (`docs/reviews/REVIEW-T-30-entretien.md`, « À fusionner après corrections mineures », aucun défaut de droits, de concurrence ou de comptage ; chez Codex : `tests/Feature/Passages` 47 réussis, suite rapide 748 réussis et 1 échec préexistant, PHPStan, lint, 67 tests `src/companies`, build). Tous traités (accord du 03/12) :
- constat 1 (Démarrer restait actif sur une fiche relue en erreur, données du cache) : la barre d'action ignore une fiche en erreur ; 404 → « Cet apprenant n'est plus disponible : aucun entretien ne peut être démarré » et « Retour aux apprenants » ; autre erreur → Démarrer désactivé (« Fiche non chargée »). Test 404 complété, test « relecture en erreur » ajouté ;
- constat 2 (après un Terminer / Annuler incertain, « état relu » annoncé et commandes réactivées avant la fin de la relecture) : « Vérification de l'état du passage… », commandes bloquées jusqu'à la fin de la relecture, message choisi ensuite ; relecture en échec → état « non chargé » avec Réessayer. Tests à relecture différée et à relecture en échec ;
- constat 3 (hors tâche, test préexistant instable `StaffAccountTest::test_la_recherche_zero_filtre` : e-mail aléatoire de l'administrateur pouvant contenir « 0 ») : e-mail fixe `ada.admin@example.test` ;
- suggestion 4 (test du badge satisfait par la liste mobile) : badge vérifié séparément dans le tableau, les cartes et la liste mobile ;
- tests de concurrence complétés (cas annoncés au plan) : retrait de l'entreprise pendant un démarrage (refusé), retrait du courant puis suppression pendant un démarrage (`event_has_passages`), Annuler et Terminer débloqués après minuit (`passage_closed`, rien écrit) — `PassageConcurrencyTest` : 14.
Vérifiés rouges sans leur correction : constats 1 et 2 (3 tests), badge retiré du tableau. Contrôles : Pint et PHPStan sans erreur ; `PassageConcurrencyTest` + `StaffAccountTest` 36 réussis ; frontend lint, **274 tests** et build réussis. Suite backend complète (seule, groupe « lent » compris, ≈ 19 min) : **793 tests réussis, 4214 assertions**, aucun échec.

Contre-revue du code T-30 par Codex (`docs/reviews/REVIEW-T-30-contre-revue.md`, 03/12) : **« À fusionner »**, les 3 constats et la suggestion corrigés, aucun nouveau défaut ; chez Codex : `tests/Feature/Passages` 51 réussis (dont 14 de concurrence), suite rapide 749 réussis, PHPStan, lint, 69 tests `src/companies` et build réussis. DECISIONS du 03/12 : trois lignes (ouverture le jour J, doubles soumissions, passages annulés et règles des événements).

## 2026-12-04 — T-31 (JD-28) : grille d'évaluation avec sauvegarde automatique

Plan `docs/tasks/PLAN-T-31.md` **v1.2** : revue Codex (« Plan à revoir », 4 majeurs, 3 mineurs), contre-revue (« Plan à revoir », 2 majeurs), vérification (« Plan validé », sonde `useBlocker` réussie) ; décisions 1 à 14 validées le 04/12 (texte proposé pour `DECISIONS.md`, non encore ajouté). Présentation validée le 04/12 après trois aperçus : **CV toujours visible en parallèle** sur ordinateur (le premier contact se fait CV en main), largeur réglable ; grille à droite avec **récapitulatif vivant** (verdict, opportunités, profil des niveaux, points), **pastilles** de rubriques et **barres de niveaux** en 4 segments ; **menu replié** en icônes sur l'écran d'entretien ; sur téléphone, bascule « CV | Évaluation ».

Livré (branche `feature/T-31-evaluation`, non commitée) :
- tables `evaluations` (une par passage), `evaluation_opportunities`, `evaluation_tags`, `evaluation_saves` (identifiant de sauvegarde, passage, empreinte canonique) et colonne `companies.last_recruiter_id` ;
- `EvaluationService` : sauvegarde partielle en valeurs absolues ; renvoi identique jamais rejoué, identifiant réutilisé ailleurs ou avec un autre contenu → 422 `save_id_conflict` ; effets automatiques (opportunités vidées si Non retenu ou suite retirée, recruteur effacé si demande coupée) ; refus 422 par rubrique (type d'étiquette, ajout d'une valeur désactivée, recruteur étranger) ; fermeture 409 (`passage_cancelled`, `evaluation_locked`, `passage_closed` avec l'heure prise après le dernier verrou) ; journal `evaluation.updated` en libellés, une ligne par changement réel. **Écart d'implémentation avec le §2.2 du plan** : la ligne `companies` est verrouillée **avant** les écritures (et non en dernier) quand un recruteur est choisi, dans le même ordre que `CompanyService` (entreprise puis compte), pour éviter un interblocage avec le renommage d'une entreprise ; test dédié ;
- `RecruiterService` : ajout le jour J, entreprise inscrite, sérialisé par la participation, doublon (e-mail normalisé) → 422 `recruiter_exists` avec le contact existant ; journal `company.recruiter_added` ;
- `EvaluationTagUsage` remplace `NoTagUsage` (supprimé) ; commentaire du contrat `TagUsage` mis à jour (verrou partagé) ; **hors tâche** : `ReferentialService::reorder` verrouille par identifiant croissant et reçoit 3 essais ;
- routes `PATCH /me/passages/{id}/evaluation`, `GET /me/evaluation-options`, `POST /me/recruiters` (rôle entreprise + `evaluations.update`) ; `evaluation` ajoutée à la projection du passage ;
- frontend : **routeur de données** (`createBrowserRouter`, route « tout chemin » vers `AppRoutes` inchangé) ; `useEvaluationAutosave` (file par rubrique, une requête en vol au contenu figé, même identifiant en nouvelle tentative, réponse qui n'écrase pas une saisie plus récente, 422 ciblé, fermeture) ; `EvaluationGrid` (6 rubriques, accessibilité `aria-pressed` / `role="switch"` / `radiogroup`, valeurs désactivées affichées, ajout de recruteur) ; écran d'entretien refait (finalisation avant Terminer, confirmation de départ par `useBlocker` et `beforeunload`, lecture seule pour un passage Évalué) ; menu entreprise replié sur cet écran.

Tests : backend `EvaluationTest` (24) et `EvaluationConcurrencyTest` (12, groupe « lent », deux connexions : deux premières sauvegardes, même identifiant simultané, contre annulation, contre Terminer dans les deux ordres, contre changement de type dans les deux ordres, contre réordonnancement, minuit après l'attente d'un verrou de référentiel et de la ligne entreprise, renommage d'entreprise, deux ajouts du même recruteur). Vérifiés rouges sans leur protection : identifiant lié au passage et au contenu ; heure prise après les verrous. Frontend `src/companies/evaluation.test.tsx` (14) ; `interview.test.tsx` passé au routeur de données. Vérifiés rouges : finalisation (commentaire puis Terminer ; sauvegarde impossible). La protection « saisie plus récente non écrasée » est doublée par le contrôle des rubriques en attente (une mutation de la seule première ne fait échouer aucun test : comportement couvert par la seconde).
Recette (04/12, navigateur intégré, compte entreprise de démonstration, données **fictives injectées dans la page**, aucune écriture dans la base locale) : 1440 px (CV et grille côte à côte, récapitulatif, pastilles, barres, rubrique 6) et 375 px (bascule, barre d'action compacte). Retouches : éléments masqués contenus dans les colonnes (la page entière défilait), barre d'action sur une ligne sur téléphone.
Contrôles (04/12) : Pint et PHPStan sans erreur ; frontend lint, **288 tests** et build réussis ; suite backend complète (seule, groupe « lent » compris, ≈ 25 min) : **829 tests réussis, 4431 assertions**, aucun échec.
À faire en local : `php artisan migrate` (nouvelles tables).

Revue du code T-31 par Codex (`docs/reviews/REVIEW-T-31-evaluation.md`, 04/12, **« À reprendre »** : 5 majeurs, 3 mineurs, sondes à l'appui ; chez Codex : 119 tests Évaluations / Passages / Référentiels, suite rapide 773, lint, 288 tests frontend, build réussis). Tous traités (accord du 04/12) :
- constat 1 (jour J contrôlé avant des attentes de clés étrangères) : `EvaluationService` verrouille la fiche entreprise (partagé, ou exclusif si un recruteur est choisi) **puis le compte** avant l'heure ; `RecruiterService` verrouille la fiche entreprise et le compte avant l'heure (ordre de T-11 : entreprise, puis compte). Tests de concurrence : attente sur le compte puis sur la fiche entreprise jusqu'après minuit → 409, rien d'écrit ; vérifiés rouges sans les verrous ;
- constat 2 (refus 422 pendant la finalisation traité comme un succès) : la finalisation échoue si un refus arrive pendant son attente ; Terminer n'est pas envoyé, message gardé, grille modifiable. Test ; vérifié rouge ;
- constat 3 (relecture après un refus non reprise par la grille) : `reconcile` reprend l'état relu pour les rubriques sans modification locale en cours (ni en attente, ni en vol, ni commentaire en frappe). Test (autre session entre-temps) ; vérifié rouge ;
- constat 4 (même étiquette dans les deux rubriques) : refus 422 de l'intersection et contrôle de chaque couple rubrique / étiquette sur la ligne verrouillée. Test (rien écrit : ni évaluation, ni marqueur, ni journal) ;
- constat 5 (protection de départ levée avant le succès de l'annulation) : levée seulement après une annulation réussie. Test (annulation lente, départ bloqué, retour automatique ensuite) ;
- constat 6 (confirmation de départ sans piège de focus) : vraie fenêtre modale (fond inerte, Tab / Maj+Tab gardés, Échap = Rester, focus rendu). Test ;
- constat 7 (faux boutons radio des recruteurs) : vrais boutons radio d'un même groupe, « Ajouter un recruteur » hors du groupe. Test ;
- constat 8 (code `save_id_conflict` absent) : renvoyé avec l'erreur de champ `save_id`. Test complété ;
- lacunes de tests : rubriques valides d'une requête refusée renvoyées (nouvel identifiant), retrait d'une valeur désactivée, concordance des libellés fixes côté écran (miroir du test serveur), deux passages choisissant des recruteurs différents en même temps. Le cas « même identifiant sur deux passages en même temps » n'a pas pu être écrit avec une attente InnoDB observable (le dispositif de test ne la voit pas) : il reste couvert par l'unicité `(user_id, save_id)`, la relecture après collision et le test séquentiel.
Contrôles : Pint et PHPStan sans erreur ; `tests/Feature/Evaluations` (dont 15 de concurrence) réussis ; frontend lint, **294 tests** et build réussis (le test « crée le passage puis ouvre l'écran » de `interview.test.tsx` a dépassé son délai une fois sous la charge de la suite complète, réussi seul et à la relance complète : fragile sous charge, à surveiller). Suite backend complète (seule, groupe « lent » compris, ≈ 20 min) : **834 tests réussis, 4457 assertions**, aucun échec.

Contre-revue du code T-31 par Codex (`docs/reviews/REVIEW-T-31-contre-revue.md`, 04/12, **« À reprendre »** : 7 constats corrigés, le 3 partiel ; 1 majeur et 1 mineur nouveaux ; chez Codex : 124 tests Évaluations / Passages / Référentiels, suite rapide 775, PHPStan, lint, 101 tests frontend, build réussis). Traités (accord du 04/12) :
- constat 1 (relecture arrivée en retard réappliquée sur un choix sauvegardé depuis) : `useEvaluationAutosave` note les versions des rubriques au **lancement** de la relecture (refus 422, fermeture) ; `reconcile` ignore toute rubrique modifiée depuis, même déjà sauvegardée, et ne met à jour la copie du serveur que pour les autres. Tests « relecture arrivée en retard » pour un niveau et pour un ensemble d'étiquettes ; vérifiés rouges sans l'instantané ;
- constat 2 (confirmation de départ hors de la pile des couches modales) : `LeaveDialog` passe par `pushLayer` / `onLayerEscape` / `removeLayer` ; le premier Échap ne ferme que la confirmation, le suivant la couche inférieure. Test avec une couche inférieure fictive (protocole du plein écran du CV) ; vérifié rouge hors de la pile ;
- test serveur des libellés fixes complété avec tous les textes (miroir du test côté écran) ;
- limite du test « même identifiant sur deux passages en même temps » notée dans `docs/ERREURS_A_CORRIGER.md` (**E-07**, T-49) : couverture de test seulement, aucun défaut de fonctionnement établi.
Contrôles : Pint et PHPStan sans erreur ; frontend lint, **297 tests** et build réussis ; suite backend complète (seule, groupe « lent » compris) : **834 tests réussis, 4453 assertions**, aucun échec.

Vérification du code T-31 par Codex (`docs/reviews/VERIF-T-31.md`, 04/12, **« À reprendre »** : fenêtres corrigées, relecture après refus protégée, E-07 jugée exacte ; reste 1 majeur). Traité (accord du 04/12) :
- constat résiduel 1 (relecture du passage déclenchée par le CV, sans instantané, réappliquée sur un choix sauvegardé) : la grille n'est plus mise à jour que par les relectures **qu'elle demande** (refus 422, fermeture) ; chaque relecture porte **son** instantané des versions, pris à son lancement, et seule **sa** réponse est réconciliée (`reconcile(evaluation, since)`) ; les autres relectures du passage (CV) ne touchent jamais la grille. Tests « relecture pour le CV arrivée en retard » (sans refus ; après un refus et sa relecture) ; vérifiés rouges avec l'ancienne réconciliation à chaque relecture ;
- défaut trouvé en écrivant les tests : une relecture demandée par la grille **en échec** remplaçait tout l'écran par « non chargé » et démontait la grille (choix non sauvegardés perdus). Ce remplacement est désormais limité au cas prévu par T-30 (Terminer / Annuler incertain dont la relecture échoue) ; sinon la grille reste, avec un message. Test ; vérifié rouge.
Contrôles : frontend lint, **300 tests** et build réussis. Backend inchangé depuis la dernière suite complète (834 réussis).

Seconde vérification du code T-31 par Codex (`docs/reviews/VERIF-T-31-2.md`, 04/12, « À reprendre » : relectures du CV corrigées ; 1 majeur, 1 mineur nouveaux). Traités (suite directe des corrections validées le 04/12) :
- constat 1 (choix déjà en file au lancement d'une relecture, remplacé après sa confirmation) : l'instantané marque aussi « protégée » toute rubrique en attente, en vol ou en cours de frappe au lancement ; la réponse de cette relecture ne la remplace jamais. Tests (une rubrique ; plusieurs rubriques) ; vérifiés rouges sans cette protection ;
- constat 2 (libellé d'une valeur désactivée perdu après une relecture du CV) : carnet des libellés tenu par l'écran (`mergeLabels`, par identifiant ; une relecture met à jour un libellé mais n'en retire jamais) ; la valeur reste visible et retirable. Test ; vérifié rouge sans le carnet.
Contrôles : frontend lint, **303 tests** et build réussis. Backend inchangé depuis la dernière suite complète (834 réussis).

Troisième vérification du code T-31 par Codex (`docs/reviews/VERIF-T-31-3.md`, 04/12, « À reprendre » : les deux constats précédents corrigés ; 1 majeur, 1 mineur voisins). Traités (suite directe des corrections validées le 04/12) :
- constat 1 (effacements automatiques d'un choix en file non protégés) : quand la suite ou l'interrupteur est occupé au lancement d'une relecture, ses dépendances (opportunités, recruteur) sont protégées aussi. Tests (Non retenu → opportunités ; interrupteur coupé → recruteur) ; vérifiés rouges sans cette protection ;
- constat 2 (libellés des choix ajoutés pendant l'entretien absents du carnet) : le carnet est aussi nourri par chaque sauvegarde acceptée (`onSaved`) et par les valeurs proposées. Test (choix confirmé, retiré des valeurs proposées, relecture en échec : pastille visible et retirable) ; vérifié rouge sans ces apports.
Contrôles : frontend lint, **306 tests** et build réussis. Backend inchangé depuis la dernière suite complète (834 réussis).

Quatrième vérification du code T-31 par Codex (`docs/reviews/VERIF-T-31-4.md`, 04/12, « À reprendre », avec **inventaire complet des chemins de réconciliation** : chargement, saisie, réponses de sauvegarde, nouvelles tentatives, 422, relectures demandées, relectures du CV, options, carnet, ajout de recruteur, Terminer / Annuler ; 2 majeurs, 1 mineur). Traités par principe, pour l'ensemble de l'inventaire (suite directe des corrections validées le 04/12) :
- constat 1 (dépendances d'un parent changé après le départ d'une requête) : un effacement **demandé** (Non retenu ou suite retirée → opportunités ; interrupteur coupé → recruteur) fait avancer la version de la dépendance même si elle était déjà vide ; et **toute** réponse (sauvegarde ou relecture) passe par la même règle : opportunités vides hors Retenu / À l'étude, recruteur vide si la demande est coupée. Tests (GET et PATCH pour les opportunités, GET pour le recruteur) ; vérifiés rouges sans ces protections ;
- constat 2 (réponse tardive d'un ajout de recruteur) : sélection automatique seulement si le formulaire est encore ouvert, la demande active, la grille modifiable et aucune autre action sur la rubrique depuis l'envoi ; sinon le contact est seulement ajouté à la liste. Test (annulation puis « Recruteur non précisé » : aucune écriture tardive) ; vérifié rouge ;
- constat 3 (recruteur créé invisible si la relecture de la liste échoue) : liste locale des recruteurs connus (créés, doublon rendu, recruteur enregistré). Test ; vérifié rouge.
Contrôles : frontend lint, **311 tests** et build réussis. Backend inchangé depuis la dernière suite complète (834 réussis).

Cinquième vérification du code T-31 par Codex (`docs/reviews/VERIF-T-31-5.md`, 04/12, « À reprendre » : les trois constats précédents corrigés, inventaire repris ligne par ligne ; 1 majeur reproduit dans un chemin déjà inventorié). Traité (suite directe des corrections validées le 04/12) :
- constat 1 (ancien parent d'une relecture effaçant un choix enfant plus récent et confirmé) : les couples parent / dépendance (suite / opportunités, interrupteur / recruteur) sont fusionnés **comme un tout**, pour les relectures comme pour les réponses de sauvegarde : si l'un des deux est protégé (modifié depuis le départ, en attente, en vol), la réponse ne touche à aucun des deux ; la règle `cascade` reste appliquée ensuite. Tests (opportunité ; recruteur) ; vérifiés rouges sans la fusion par couple.
Contrôles : frontend lint, **313 tests** et build réussis. Backend inchangé depuis la dernière suite complète (834 réussis).

Sixième vérification du code T-31 par Codex (`docs/reviews/VERIF-T-31-6.md`, 04/12) : **« À fusionner »**, les deux variantes du dernier défaut corrigées, aucun nouveau défaut reproduit ; 25 sondes indépendantes réussies (dont la reprise d'un état serveur légitime par un couple libre), 108 tests `src/companies`, lint et build réussis chez Codex. DECISIONS du 04/12 : trois lignes (effets automatiques et libellés, recruteurs, écran d'entretien).

## 2026-12-04 — T-32 (JD-29) : compléter, modifier, annuler un passage

Plan `docs/tasks/PLAN-T-32.md` **v1.2** : revue Codex (« Plan validé après corrections mineures », 3 mineurs), contre-revue (même verdict, 1 mineur : une file vide après un refus non corrigé ne suffit pas au message de succès) ; décisions 1 à 8 validées le 04/12. Aperçu du mode « Modifier », de la lecture après le jour J et des boutons de la fiche validé le 04/12.

Livré (branche `feature/T-32-modifier`, non commitée) :
- serveur : `EvaluationService` ne refuse plus la sauvegarde d'un passage « Évalué » (fin de `evaluation_locked`) ; passage annulé → 409 ; jour J toujours contrôlé après le dernier verrou ; aucune migration, aucune route ;
- `useEvaluationAutosave.flush` rend une issue (`saved`, `retrying`, `rejected`, `closed`) ; option `strict` : un refus encore affiché (reçu avant le clic ou lors d'un essai précédent, non corrigé) fait échouer la barrière ; copie synchrone des refus ;
- écran d'entretien : titre selon le mode (« Entretien en cours », « Modifier l'évaluation », « Évaluation » en lecture après le jour J, « Passage annulé ») ; bandeau de la maquette 06 ; bouton « Enregistrer les modifications » (barrière stricte, sans `finish`, caches relus, retour avec « Évaluation de Prénom Nom enregistrée. ») ; libellé court « Enregistrer » sous 1280 px ; message « Les modifications ne sont plus possibles après le jour de l'événement. » ; la raison d'une fermeture et l'avertissement d'une relecture en échec sont gardés **à part** et ne remplacent plus aucun autre message (aussi pour Terminer) ;
- fiche apprenant : « Compléter » / « Modifier l'évaluation » le jour J, « Voir le passage » / « Voir l'évaluation » après (remplace « Reprendre ») ; aucun démarrage.

Tests : backend `EvaluationTest` (28 : modification d'un passage « Évalué » avec champs étrangers ignorés et journal ; renvoi et sauvegarde sans changement sans nouvelle trace ; « Évalué » après le jour J → 409) et `EvaluationConcurrencyTest` (16 : sauvegarde après Terminer acceptée avec heure de fin inchangée ; sauvegarde avant annulation, les deux réussissent, évaluation et journal conservés). Frontend : `evaluation.test.tsx` (13 nouveaux : mode Modifier et réouverture, retour direct, sauvegarde lente, refus avant le clic, refus pendant un premier essai, fermetures `passage_closed` / `passage_cancelled` / 404 avec relecture en échec, 422 + relecture en échec + correction, réseau puis reprise, départ, lecture après le jour J, changement de mode après relecture, fermeture pendant Terminer) ; `interview.test.tsx` (4 cas de la fiche). Vérifiés rouges : sans le mode strict (3 tests), avec la raison de fermeture dans le message commun (4 tests), avec `finish` à la place du retour (6 tests).
Recette (04/12, navigateur intégré, compte entreprise de démonstration, données **fictives injectées dans la page**, toute écriture interceptée, aucune écriture dans la base locale) : mode Modifier à 800 px (une sauvegarde, retour avec le message), lecture après le jour J, fiche et mode Modifier à 375 px. Retouche : libellé du bouton coupé à 800 px → « Enregistrer » sous 1280 px.
Contrôles (04/12) : Pint et PHPStan sans erreur ; suite backend rapide **777 tests réussis** ; frontend lint, **330 tests** et build réussis (le test T-30 « crée le passage puis ouvre l'écran » a de nouveau dépassé son délai une fois sous la charge de la suite complète, réussi seul et à la relance complète). Suite backend complète (seule, groupe « lent » compris, ≈ 20 min) : **837 tests réussis, 4484 assertions**, aucun échec. DECISIONS du 04/12 : une ligne « Compléter et modifier un passage (T-32) ».

Revue du code T-32 par Codex (`docs/reviews/REVIEW-T-32-modifier.md`, 05/12, **« À reprendre »** : 1 majeur, 1 mineur, 4 sondes ; chez Codex : 95 tests Évaluations / Passages, PHPStan, lint, 125 tests `src/companies` et build réussis). Traités (accord du 05/12) :
- constat 1, scénario A (relecture de récupération de Terminer / Annuler réussie mais non reprise par la grille ; un retrait suivant pouvait effacer une étiquette ajoutée ailleurs) : la relecture est reprise par la grille avec l'instantané pris à son lancement (protections T-31 : versions, file, requête en vol, couples). Tests (Terminer ; Annuler sur « Évalué » ; sauvegarde en vol pendant la récupération d'une annulation ; retrait qui garde l'autre étiquette) ; vérifiés rouges sans la reprise ;
- constat 1, scénario B (réouverture sur l'ancienne évaluation après « Enregistrer » quand la relecture échoue) : chaque sauvegarde acceptée met à jour le passage en cache. Test ; vérifié rouge sans cette mise à jour ;
- en complément : écran ouvert sur une copie en cache pendant une lecture : sa réponse est reprise **une fois** par la grille, avec l'instantané pris à l'ouverture ; les autres relectures passives (CV) ne touchent toujours pas la grille. Test (autre session entre deux ouvertures) ; vérifié rouge sans cette reprise ;
- constat 2 (test de changement de mode trop faible) : relecture retardée, saisie faite pendant l'attente puis confirmée, réponse ancienne ; la saisie reste, les rubriques libres sont reprises. Vérifié rouge avec une clé de composant selon le statut (réinitialisation de la grille).
Contrôles : frontend lint, **335 tests** et build réussis. Backend inchangé depuis la dernière suite complète (837 réussis).

Contre-revue du code T-32 par Codex (`docs/reviews/REVIEW-T-32-contre-revue.md`, 05/12) : **« À fusionner »**, les deux constats corrigés (4 sondes réussies, test de changement de mode sensible à une réinitialisation), aucun nouveau défaut ; 130 tests `src/companies`, lint, build et 34 sondes indépendantes réussis chez Codex.

Recette fonctionnelle avant fusion (05/12, navigateur intégré, compte entreprise de démonstration, deux passages **fictifs** simulés dans la page, toute écriture interceptée, aucune écriture dans la base locale) : fiche (4 cas, aucune écriture), Compléter puis Terminer, Modifier puis Enregistrer (statut et heure de fin inchangés, réouverture sur les nouvelles valeurs), refus non corrigé, coupure réseau et reprise, fermeture 409 (grille et bouton bloqués), réouverture après relecture en échec, lecture après le jour J, annulation d'un passage « Évalué », 375 px : conformes. Défaut corrigé : après la correction d'un choix refusé, le message « Un choix a été refusé… » restait affiché jusqu'au clic suivant ; il disparaît maintenant dès qu'aucun refus n'est affiché. Tests complétés (refus avant le clic ; refus pendant un premier essai) ; vérifiés rouges sans la correction. Frontend : lint, **335 tests** et build réussis.

## 2026-12-07 — T-33 (JD-30) : tableau de bord entreprise et « Mes passages »

Plan `docs/tasks/PLAN-T-33.md` **v1.2** : revue Codex (« Plan validé après corrections mineures », 2 mineurs, 1 suggestion), contre-revue (« Plan validé », 1 suggestion de test intégrée) ; décisions 1 à 12 validées le 07/12 (dont : événement courant seul, pas d'export ni de recherche par nom, pas de compteur « retenu », rang avant filtres, « Mon compte » sur téléphone, phase calculée par le serveur). Aperçu validé le 07/12 après une retouche (lignes espacées, boutons de même taille).

Livré (branche `feature/T-33-mes-passages`, non commitée) :
- serveur : `CompanyPassageList` (lecture seule) ; `GET /me/passages` (onglet, filière, campus, suite dont « Non renseignée », vue par apprenant) et `GET /me/passages/summary` (compteurs, 5 derniers passages) ; contexte de l'événement courant, emplacement, **phase** (`before` / `day` / `after`, même instant que `can_write`) ; comptage RG-STAT-01 et 02 (annulés exclus, apprenants distincts) ; **rang** par fenêtre `ROW_NUMBER()` sur toutes les rencontres du couple, avant filtres ; ligne en liste blanche (`MyPassageRowResource`) ; `MyPassageListController` ; routes `/summary` déclarées avant le détail ;
- frontend : page **« Mes passages »** (`/entreprise/passages`, tableau sur ordinateur, cartes sur téléphone, filtres en ligne défilante sur téléphone, filtres et vue dans l'adresse retrouvés au retour d'un passage, message de retour) ; **tableau de bord** (`CompanyDay` : « Rechercher un apprenant », bandeau « à évaluer » le jour J, compteurs, 5 derniers passages, carte « L'événement est terminé » après ; résumé d'un autre événement masqué puis relu une fois ; résumé en échec jamais affiché comme zéro) ; menu « Mes passages » avec pastille, « Mon compte » dans l'en-tête mobile ; rappel sur « Apprenants » ; `listUrlFrom` accepte l'accueil et « Mes passages » ; retour de l'écran d'entretien libellé selon l'origine ; relecture de la liste et du résumé après démarrage, Terminer, Annuler **et** sauvegarde acceptée ; `FilterSelect` mis en commun.

Tests : backend `MyPassagesListTest` (11 : périmètre, « 3 passages – 1 apprenant », rang après filtre / hors des 5 derniers / heures égales / égal au détail, filtres et onglets, vue par apprenant, liste blanche, non inscrite, phase à 23:59:59 et 00:00:00, droits et 422, budget de requêtes constant pour 1 et 30 passages) ; vérifiés rouges sans l'exclusion des annulés et sans le dédoublonnage des apprenants. Frontend `passages.test.tsx` (17) ; vérifiés rouges sans le contrôle de l'événement du résumé, sans la relecture après sauvegarde, sans l'adresse de retour « Mes passages ». Tests T-15 et navigation adaptés.
Recette (07/12, navigateur intégré, compte entreprise de démonstration, passages **fictifs** injectés dans la page, aucune écriture) : tableau de bord jour J et après, « Mes passages » à 1280 px (tableau, vue par apprenant) et 375 px. Retouche : filtres sur une ligne défilante sur téléphone.
Contrôles (07/12) : Pint et PHPStan sans erreur ; suite backend rapide **788 tests réussis** ; frontend lint, **352 tests** et build réussis. Suite backend complète : à lancer seule avant la PR. DECISIONS du 07/12 : une ligne « Tableau de bord entreprise et « Mes passages » (T-33) ».

Revue du code T-33 par Codex (`docs/reviews/REVIEW-T-33-mes-passages.md`, 07/12, **« À fusionner après corrections mineures »** : 3 mineurs, 1 suggestion, 4 sondes ; chez Codex : 106 tests Passages / Évaluations, PHPStan, lint, 204 tests frontend et build réussis). Traités (accord du 07/12) :
- constat 1 (nouveau filtre : anciennes lignes et anciens compteurs montrés pendant le chargement) : pendant une relecture de filtre, lignes et compteurs sont remplacés par un chargement et les onglets n'affichent plus d'anciens nombres. Test ; vérifié rouge sans cette protection ;
- constat 2 (pastille du menu et rappel sur « Apprenants » gardant un ancien nombre après une relecture en échec) : masqués tant que le résumé est en échec, de retour après une relecture réussie. Tests succès → échec → reprise ; vérifiés rouges ;
- constat 3 (message de retour perdu sur l'accueil) : l'accueil affiche le message une fois ; lecture du message mise en commun (`usePassageNotice`, `PassageNotice`) pour l'accueil, « Apprenants » et « Mes passages ». Test ; vérifié rouge ;
- suggestion 4 (test d'invalidation trop faible) : liste chargée et jamais périmée d'elle-même, puis Terminer, Annuler et démarrage depuis la fiche : la liste est relue. Vérifiés rouges sans l'invalidation de la liste.
Contrôles : frontend lint, **357 tests** et build réussis. Backend inchangé depuis la suite rapide (788 réussis) ; suite complète à lancer seule avant la PR (Docker à relancer).
Contre-revue du code T-33 par Codex (`docs/reviews/REVIEW-T-33-contre-revue.md`, 07/12) : **« À fusionner »**, les 3 constats corrigés et la suggestion traitée (sensibilité démontrée), aucun nouveau défaut ; 209 tests frontend, 7 sondes, lint et build réussis chez Codex. Suite backend complète (seule, groupe « lent » compris, ≈ 20 min) : **848 tests réussis, 4587 assertions**, aucun échec.

## 2026-12-07 — T-34 (JD-31) : test de bout en bout du parcours entreprise sur mobile (375 px)

Plan `docs/tasks/PLAN-T-34.md` **v1.2** : revue Codex (« Plan à revoir » : 1 bloquant isolation, 1 majeur lancement, 2 mineurs), contre-revue (« Plan à revoir » : 1 majeur, dépendances PHP sur une CI neuve) ; décisions 1 à 10 validées le 07/12 (Playwright en dépendance de développement, base `jobdating_e2e`, isolation par montages Docker, même montage en local et en CI, refus entre 23:30 et 23:59, déclencheur `pull_request` provisoire, volume `e2e-vendor`).

Livré (branche `feature/T-34-e2e-mobile`, non commitée) :
- isolation : `docker-compose.e2e.yml` (projet `jobdating-e2e`) — `backend/.env` masqué par un fichier **vide**, `storage/` et `bootstrap/cache/` remplacés par des volumes vides propres à l'e2e, code en lecture seule, volume `e2e-vendor` ; compte MySQL **`jobdating_e2e`** limité à sa base (`docker/mysql/init/03-base-e2e.sql`) ; `backend/.env.e2e` (valeurs fictives, commité, exception dans `.gitignore`) ;
- garde `php artisan e2e:check` (`App\Support\E2e\IsolationCheck`) : paramètres et chemins vérifiés **sans connexion** (environnement, cache de configuration, `.env` vide, connexions par défaut / session / file / cache, pilote, `DB_URL`, base, marqueur du volume, racine de chaque disque), puis base réellement utilisée et bases visibles par le compte ; seconde garde dans `E2eSeeder` ;
- `E2eSeeder` (fictif) : événement courant daté du jour, entreprise `e2e-entreprise`, trois apprenants « Prénom E2E Un / Deux / Trois », CV PDF factice d'une page enregistré par le **service CV réel** ;
- lanceur `npm run e2e` (`frontend/e2e/run.mjs`) : verrou atomique, refus 23:30–23:59, prérequis et ports libres, MySQL de développement démarré sans être recréé, base et compte dédiés, dépendances PHP dans le conteneur isolé (`--no-scripts` puis `package:discover`), volumes e2e recréés, `e2e:check`, `migrate:fresh --seed`, API (`serve --no-reload`, 8100), Vite (5174, cible du proxy par `E2E_API_TARGET`), Playwright, **nettoyage dans tous les cas** (arbre de processus Vite, seul conteneur API ; jamais le MySQL de développement ni ses volumes) ;
- Playwright 1.65 (Chromium, 375 × 812) : `playwright.config.ts`, scénario `e2e/parcours-entreprise.spec.ts` en 9 étapes (connexion, recherche, fiche, **vrai PDF du CV** reçu et affiché, Démarrer, grille, Terminer, Modifier / Enregistrer, interruption puis Compléter, annulation, tableau de bord et vue par apprenant, vérification serveur des compteurs avant la déconnexion, « Mon compte », déconnexion) ; Vitest exclut `e2e/` ;
- CI : `.github/workflows/e2e.yml` (à la demande, sur `main`, **`pull_request` provisoire** à retirer avant la fusion), artefacts 7 jours sur échec ; README : section « Test de bout en bout ».

Tests : `tests/Unit/E2eIsolationCheckTest.php` (16 cas de refus sans aucune base, dont « aucune connexion tant que les paramètres ne visent pas la base e2e »). Vérifications dans le vrai conteneur : `.env` vu par le conteneur = 0 octet, stockage vide, `e2e:check` réussi ; refus avec `APP_ENV=local` et avec `DB_DATABASE=jobdating` ; le compte `jobdating_e2e` ne voit que sa base et se voit refuser la lecture de `jobdating` ; stockage et cache du poste inchangés. Lanceur : refus pour heure interdite simulée, port occupé, `.env.e2e` absent, autre exécution en cours ; verrou périmé remplacé ; verrou toujours retiré.
Scénario : quatre corrections du test lui-même au premier lancement (nom accessible du champ de connexion, carte de l'apprenant qui est un bouton, champ « Commentaire », espace dans le nom accessible de la pastille) ; aucun défaut de l'application trouvé. `npm run e2e` **réussi deux fois de suite** (21 s et 20 s pour le scénario) ; captures et traces produites lors des échecs du test en cours d'écriture.
Contrôles (07/12) : Pint et PHPStan sans erreur ; suite backend rapide **804 tests réussis** ; frontend lint, **357 tests**, build et vérification des types du scénario réussis. Suite backend complète : à lancer seule avant la PR. Job CI : à valider sur la PR (déclencheur provisoire). DECISIONS du 07/12 : une ligne « Test de bout en bout du parcours entreprise (T-34) ».

Revue du code T-34 par Codex (`docs/reviews/REVIEW-T-34-e2e.md`, 07/12, **« À reprendre »** : 1 majeur, 3 mineurs ; chez Codex : 16 tests de la garde, PHPStan, lint, 357 tests frontend, build réussis ; `npm run e2e` arrêté au lancement du navigateur, Chromium n'étant pas installé dans son environnement — préparation, isolation, base, API et Vite réussies). Traités (accord du 07/12) :
- constat 1 (verrou repris deux fois après un verrou périmé, reproduit avec deux processus) : le verrou est désormais un **port réservé (8199)** tenu ouvert pendant l'exécution ; exclusif et libéré par le système même après un arrêt brutal, plus de verrou périmé. Essai réel : un second lancement pendant un premier est refusé ;
- constat 2 (connexion secondaire vers une base interdite non détectée) : la garde vérifie les paramètres de **chaque connexion configurée** (base e2e, aucune `DB_URL`), sans ouvrir de connexion. Tests de refus ; vérifiés rouges sans cette boucle ;
- constat 3 (suppression de volume échouée ignorée) : le lanceur s'arrête si un volume e2e existant ne peut pas être supprimé (après retrait des seuls conteneurs e2e qui le retiennent) ; la garde refuse un stockage privé e2e non vide avant le seeding. Test de refus ; vérifié rouge ;
- constat 4 (attente non bornée) : chaque requête de disponibilité est annulée au plus tard à l'échéance ;
- en plus : le lanceur vérifie la présence de Chromium au départ (message « npx playwright install chromium »).
Essai **avec un volume de dépendances PHP vide** (machine neuve) : installation, contrôles et parcours réussis (scénario 18 s). Contrôles : Pint et PHPStan sans erreur ; garde 19 tests ; frontend lint, 357 tests et build réussis.
Contre-revue du code T-34 par Codex (`docs/reviews/REVIEW-T-34-contre-revue.md`, 07/12, verdict en attente de ses derniers contrôles) : les 4 constats corrigés (verrou par port vérifié sous Windows et Linux, suppression de volume en échec arrêtant tout, attente bornée à 106 ms pour 100 ms) ; 1 mineur nouveau traité (accord du 07/12) : la vérification du navigateur **démarre réellement** Chromium dans le mode du scénario (Headless Shell) puis le ferme. Essais : cache vide et cache ne contenant que le Chromium graphique → refus avant toute étape Docker ; vrai cache intact. Note : chez Codex, un test T-32 (« mode Modifier », `evaluation.test.tsx`) a échoué une fois puis réussi au rejeu et à la suite complète suivante ; cause non établie, à surveiller.
Suite backend complète (seule, groupe « lent » compris) : **867 tests réussis, 4626 assertions**, aucun échec.
Contre-revue du code T-34 terminée par Codex : **« À fusionner »** (4 constats corrigés et sondes rejouées, vérification du navigateur corrigée et revérifiée, `npm run e2e` réussi chez Codex en 17 s, nouveaux tests de la garde sensibles au retrait des protections). Échec ponctuel d'un test Vitest de T-32 chez Codex, non reproduit : noté **E-08** dans `docs/ERREURS_A_CORRIGER.md` (T-49), avec les échecs ponctuels déjà vus du test T-30. Reste avant fusion : premier job e2e réussi sur la PR, puis retrait du déclencheur `pull_request` provisoire.
Premier job **E2E dans GitHub Actions réussi** sur la PR #33 (`parcours-entreprise`, 2 min 48, machine neuve) ; déclencheur `pull_request` provisoire retiré (décision 9) : le job tourne désormais à la demande et après chaque mise à jour de `main`.

## 2026-12-07 — T-60 (JD-40) : service de statistiques unique et filtres

Plan `docs/tasks/PLAN-T-60.md` **v1.4** : revue Codex (« Plan à revoir » : 2 majeurs, 3 mineurs), contre-revue (« Plan validé après corrections mineures ») ; décisions 1 à 13 validées le 07/12 ; décisions 14 à 16 ajoutées à la demande de l'utilisateur (données de la vue croisée calculées dès T-60, « Done » dans l'export T-61 ; volet d'une entreprise ; recherche d'apprenants réduite par les filtres).

Livré (branche `feature/T-60-statistiques`, non commitée) :
- serveur : `App\Services\Stats\StatsFilters` (critères immuables ; filtre absent ≠ sélection inconnue ≠ aucun événement courant ; résumé lisible), `StatsService` (base de passages comptés, populations de la décision 10, `overview`, `byCompany` avec Total recalculé, `byLearner` → `LearnerSelection` `page()` / `all()` / nombres des raccourcis, `learner()`, `company()`, `cross()` pour T-61), `StatsRequest`, `StatsController` ; routes `/stats/overview`, `/options`, `/learner-options`, `/companies`, `/companies/{id}`, `/learners`, `/learners/{id}` réservées aux rôles administrateur et CME avec leur permission ;
- écran `/statistiques` (menu administrateur et CME) : filtres à choix multiples dans l'adresse (repliés derrière « Filtres (n) » sur téléphone), résumé « Filtres appliqués » renvoyé avec chaque résultat, « Réinitialiser », onglets Vue globale · Par entreprise · Par apprenant, volets de détail d'une entreprise et d'un apprenant ; aucun chiffre d'un ancien filtre affiché pendant un chargement ou après une erreur.

Tests : backend `tests/Feature/Stats/` (jeu de référence fictif `tests/Fixtures/StatsReference.php` : exemple 5.1 sur deux événements, annulés, inscrits sans passage, comptes désactivé / supprimé, apprenant retiré ; valeurs attendues écrites à la main) — référence, filtres seuls / par paires / combinés, identifiants inconnus par famille, vue croisée, volet entreprise, recherche d'apprenants, droits des 5 rôles et permissions retirées, 422, budget de requêtes constant ; **10 mutations** toutes détectées. Frontend `src/stats/stats.test.tsx` (17) dont enchaînements d'erreur, réponse tardive, chargement sans ancien chiffre, listes en échec sans perte de sélection ; **3 mutations** détectées (une première version d'un test ne l'était pas : test ajouté).
Recette (07/12, navigateur intégré, **faux serveur injecté dans la page, données fictives uniquement**, aucun appel à la base locale) : 1366 px et 375 px ; retouches : barre de défilement des onglets, filtres repliés et tableau des apprenants compact sur téléphone.
Contrôles (07/12) : Pint et PHPStan sans erreur ; 36 tests des statistiques ; frontend lint, **374 tests** et build réussis. DECISIONS du 07/12 : une ligne « Statistiques (T-60) ».
Suite backend complète (seule, groupe « lent » compris, ≈ 22 min) : **903 tests réussis, 5172 assertions**, aucun échec. `npm run e2e` réussi (scénario 18 s).

Revue du code T-60 par Codex (`docs/reviews/REVIEW-T-60-statistiques.md`, 07/12, **« À reprendre »** : 1 majeur, 2 mineurs ; chez Codex : 36 tests des statistiques, PHPStan, Pint, lint, 374 tests frontend, build et `npm run e2e` réussis ; 2 mutations backend sensibles). Traités (accord du 08/12) :
- constat 1 (volet rouvert : ancien détail montré sans avertissement après une relecture en 404 ou 500) : sur 404, l'ancien détail est retiré et le volet indique « hors sélection » ; sur une autre erreur, bandeau « Actualisation impossible : vous voyez le dernier détail chargé » avec Réessayer ; vaut pour les volets apprenant et entreprise. Tests succès → réouverture en 500 → reprise, et réouverture en 404 ; vérifiés rouges sans la correction ;
- constat 2 (focus hors du volet, perdu à la fermeture) : arrière-plan inactif pendant l'ouverture, Tab / Maj+Tab retenus dans le volet, focus rendu au bouton d'ouverture (au titre de la page s'il a disparu). Tests ; vérifiés rouges sans le maintien et sans le retour du focus ;
- constat 3 (identifiant de plus de 10 chiffres retiré en silence de l'adresse) : les identifiants sont gardés tels qu'écrits, sans conversion ni limite de longueur ; le serveur répond « aucun résultat » (inconnu) ou 422 affiché (au-delà d'un entier) ; routes de détail limitées à 18 chiffres (404 au-delà, au lieu d'une erreur 500). Tests ; vérifié rouge avec l'ancienne lecture.
Contrôles : Pint et PHPStan sans erreur ; 36 tests des statistiques ; frontend lint, **380 tests** et build réussis.
Vue « Graphiques » (décision 17, accord du 08/12 : graphiques dessinés à la main, sans bibliothèque, ajoutés après la revue) : `frontend/src/stats/StatsCharts.tsx` (anneau des suites, jauge du taux d'évaluation et barres d'intérêt, niveaux empilés, colonnes filière / campus / événement, barres des opportunités, points cités et classements) et bascule « Schéma / Graphiques » de la vue globale, gardée dans l'adresse. Aperçu validé avant le code. Tests (bascule sans nouvelle requête, adresse, textes lisibles des graphiques, aucun passage) ; **4 mutations** détectées. Recette (08/12, faux serveur, données fictives) à 1366 px et 375 px, sans débordement ; retouche : texte sous la jauge élargi.
Contrôles (08/12) : frontend lint, **382 tests** (3 exécutions complètes de suite réussies ; une exécution précédente avait eu 1 échec ponctuel non reproduit, test non identifié, à rapprocher de E-08) et build réussis.
Contre-revue du code T-60 par Codex (`docs/reviews/REVIEW-T-60-contre-revue.md`, 08/12) : **« À fusionner après corrections mineures »** — les 3 constats corrigés et revérifiés dans Chromium (volets 404 / 500 et reprise, focus, identifiants longs) ; 1 mineur, 1 suggestion. Traités (accord du 08/12) :
- mineur 1 (vue « Graphiques » débordant à 375 px avec 5 filières et 3 campus : page de 680 px) : cartes autorisées à rétrécir et grille en pistes `minmax(0, 1fr)` ; les colonnes défilent dans leur carte. Recette (faux serveur, données fictives : 5 filières, 3 campus, 3 événements) : page **375 px**, cartes 343 px, colonnes 303 px visibles pour 624 px de contenu ;
- suggestion 2 (tests ne vérifiant pas les dessins) : test des proportions (anneau 80 / 20 et décalage, jauge 80 %, colonnes 112 / 28 px, barre pleine pour une seule valeur, rien de dessiné sans valeur ni passage). **3 mutations** détectées, dont celle de Codex (`ratio = 0`).
Contrôles (08/12) : frontend lint, **383 tests** et build réussis. Suite backend complète (seule, ≈ 17 min) : **903 tests réussis, 5177 assertions**, aucun échec. `npm run e2e` réussi (scénario 19,8 s).

## 2026-12-08 — T-61 (JD-41) : exports CSV et Excel, journal des exports

Plan `docs/tasks/PLAN-T-61.md` **v1.4** : revue Codex (« Plan à revoir » : 2 majeurs, 2 mineurs, 1 suggestion), trois contre-revues (la 3e : « Plan validé après corrections mineures ») ; décisions 1 à 15 validées le 08/12, dont PC-43 (forme du classeur de la CME vue sur une capture, jamais ouvert, aucune donnée reprise) et l'accès des CME à tous les campus (l'export reprend exactement les filtres de l'écran).

Livré (branche `feature/T-61-export`, non commitée) :
- outillage commun `app/Services/Exports` : `ExportCell` (neutralisation unique des formules, reprise par le fichier des mots de passe), `SheetName` (noms d'onglets Excel), `CsvExportWriter` (`;`, BOM, 3 lignes de mentions) et `XlsxExportWriter` (onglet « Filtres appliqués ») ; `ExportRunner`, seul chemin de sortie : refus de HEAD et d'une transaction ouverte, préparation complète dans un dossier privé sous un instantané de lecture cohérent, ligne `export_logs` validée, puis envoi avec `X-Export-Size` ; dossier supprimé après l'envoi ou l'échec ;
- exports : statistiques (`GET /stats/export` : Excel complet — indicateurs, par entreprise avec Total, par apprenant, détail des passages, vue croisée par campus avec « Done » — ou CSV d'une vue ; permissions vérifiées vue par vue), « Mes passages » (`GET /me/passages/export`, mêmes barrières que la liste plus `exports.create`), journal d'audit (`GET /audit-logs/export`, requête commune `AuditLogQuery`) ; toute la sélection filtrée, jamais une page ; limite de 10 exports par minute et par compte ;
- journal des exports (TRA-02) : table `export_logs`, consultation `GET /export-logs` et `/export-logs/filters` (administrateur), purge `export-logs:purge` chaque nuit à 03:30 (un an exactement) ;
- frontend : `src/exports/download.ts` (fichier enregistré seulement si sa taille est celle annoncée ; erreurs 403, 422, 429, 500, fichier incomplet, taille indisponible affichées), bouton « Exporter » (`ExportMenu`) dans Statistiques, Mes passages et Journal d'audit ; onglet « Exports » du journal d'audit (filtres auteur, type, dates ; pagination) ; aperçu visuel validé avant le code ;
- E2E : étape « Export CSV de Mes passages » (fichier reçu, nom, mentions, en-tête, lignes = passages affichés).

Tests : comparaison écran / fichier pour chaque export, vue et format (statistiques, « Mes passages », journal d'audit au-delà de 50 lignes), détail écrit à la main, mentions, neutralisation, noms d'onglets, droits rôle par rôle et permission par permission, 422, HEAD, 429 ; téléchargements réels sur données validées (journal visible depuis une seconde connexion avant le premier octet, pannes à chaque étape, confirmation perdue, reconnexion, instantané cohérent, filtres de l'adresse transmis) ; journal des exports et purge à la seconde près. **13 mutations backend** détectées (dont une non détectée au premier passage — filtre perdu entre la route et l'export du journal d'audit — corrigée par un test renforcé).
Recette (08/12, faux serveur, données fictives, aucun accès à la base) : Statistiques, Mes passages (dont 375 px) et Journal d'audit avec l'onglet « Exports » ; retouches : bouton placé au-dessus des onglets sous 1024 px, message de résultat flottant (fermable, confirmation retirée après 6 s), onglets de statut de « Mes passages » qui se comprimaient.
Contrôles (08/12) : Pint et PHPStan sans erreur ; frontend lint, **397 tests** et build réussis. Suite backend complète (seule, ≈ 23,5 min) : **940 tests réussis, 5769 assertions**, aucun échec. `npm run e2e` réussi avec l'étape d'export (scénario 27,7 s). DECISIONS du 08/12 : une ligne « Exports (T-61) » ; PC-43 tranché.
Revue du code T-61 par Codex (`docs/reviews/REVIEW-T-61-exports.md`, 08/12, **« À reprendre »** : 3 majeurs, 5 mineurs, 2 suggestions et un trou de test ; chez Codex : 198 tests ciblés, PHPStan, Pint, lint, 397 tests frontend, build, LibreOffice sur fichiers fictifs et `npm run e2e` réussis). Traités (accord du 08/12) :
- constat 1 (exports absents du journal d'audit, TRA-01) : action `export.prepared` « Export préparé », catégorie « Imports et exports », avec auteur, IP et ligne d'export (sans aucune donnée du fichier), écrite dans la transaction de la ligne `export_logs` ; tests de la liste filtrée et de son export, et d'absence de l'action en cas d'échec ;
- constat 2 (export d'un filtre pas encore affiché) : pendant le chargement d'un nouveau filtre ou après une erreur d'actualisation, anciennes lignes du journal d'audit masquées et bouton « Exporter » désactivé avec sa raison (journal d'audit et « Mes passages ») ; tests avec réponse différée ;
- constat 3 (événement courant lu hors de l'instantané) : filtres des statistiques construits dans l'instantané ; test de bascule E1 → E2 juste avant l'instantané ;
- mineurs : filtre très long réparti sur des lignes « (suite) » de l'onglet « Filtres appliqués » (4) ; ligne « Campus : … » en fin d'onglet croisé, hors décompte (5) ; tri d'un autre onglet refusé en 422 (6) ; HEAD refusé avant toute validation par le middleware `no.head` (7) ; motif exact d'un fichier vide pour une entreprise non participante (8) ; fins de ligne de `CompanyPassagesPage.tsx` normalisées, `git diff --check develop` propre (10) ;
- trou de test : onglet Indicateurs comparé en entier à la réponse de l'écran ; purge à la seconde exacte ;
- suggestion 9 (pic mémoire d'un très gros export) reportée : `docs/ERREURS_A_CORRIGER.md`, E-09.
**10 mutations** détectées (dont une refaite sur la vraie protection du bouton, l'attribut `disabled`).
Contrôles (08/12) : Pint et PHPStan sans erreur ; 202 tests ciblés ; frontend lint, **399 tests** et build réussis. Suite backend complète (seule, ≈ 21 min) : **944 tests réussis, 5686 assertions**, aucun échec. `npm run e2e` réussi (scénario 25,2 s, étape d'export comprise).
Contre-revue du code T-61 par Codex (`docs/reviews/REVIEW-T-61-contre-revue.md`, 11/12, **« À reprendre »** : les 8 constats de la revue corrigés ; 2 majeurs, 2 mineurs, 1 suggestion, tous côté écran ou tests ; chez Codex : 202 tests ciblés, PHPStan, Pint, lint, 399 tests frontend, build et `npm run e2e` réussis). Traités (accord du 11/12) :
- constat 1 (CSV des statistiques exportable avec des chiffres périmés) : le bouton lit la même requête que la vue affichée et reste indisponible tant qu'elle n'a pas de réponse à jour (chargement, relecture, erreur avec ancien résultat) ; test échec d'actualisation puis « Réessayer » ;
- constat 2 (journal non rechargé après son propre export) : après un fichier enregistré, journal d'audit et journal des exports rechargés ; export indisponible pendant le rechargement (journal d'audit, et « Mes passages » pendant toute relecture) ; test de deux exports successifs ;
- constat 3 (ancienne pagination et anciennes lignes de l'onglet « Exports » pendant un changement de filtre) : lignes et pagination tirées du seul filtre actif dans les deux onglets ; test avec deux auteurs et des totaux distincts ;
- constat 4 (raison seulement en infobulle) : raison affichée sous le bouton et reliée par `aria-describedby` ; bouton marqué `aria-disabled`, toujours atteignable au clavier ; vérifié dans le navigateur (faux serveur, données fictives) ;
- suggestion 5 (rubrique en double tolérée par le test des Indicateurs) : le test refuse toute rubrique en double.
**8 mutations** détectées (dont une non détectée au premier passage : une infobulle fournit aussi une « description accessible » ; test renforcé sur le texte réellement affiché et son lien au bouton).
Contrôles (11/12) : Pint sans erreur ; `StatsExportTest` (8 tests) ; frontend lint, **402 tests** et build réussis ; `npm run e2e` réussi (scénario 32,4 s). Suite backend complète non relancée : seul un test serveur a changé depuis la dernière exécution complète (944 tests).
2e contre-revue du code T-61 par Codex (`docs/reviews/REVIEW-T-61-contre-revue-2.md`, 11/12, **« À reprendre »** : constats 1, 3 et 5 corrigés, 2 corrigé pour deux exports réussis ; 2 majeurs, 2 mineurs, 1 suggestion ; chez Codex : 39 tests d'export, PHPStan, Pint, lint, 402 tests frontend, build et `npm run e2e` réussis). Traités (accord du 11/12) :
- constat 1 (fichier refusé par le navigateur alors que le serveur l'avait tracé : journal affiché en retard) : `ExportMenu` appelle `onSettled` après **chaque** tentative, réussie ou non ; le journal d'audit est alors relu et l'export reste indisponible pendant la relecture, le message d'échec restant affiché ; test du transfert tronqué ;
- constat 2 (événement courant changé entre l'affichage et le clic) : **nouveau comportement validé le 11/12** — Statistiques et « Mes passages » transmettent l'événement courant affiché (`current_event_id`, identifiant ou `none`) ; le serveur le compare à celui de l'instantané, seulement si l'événement est implicite, et refuse en **409** (`current_event_changed`, « L'événement courant a changé depuis l'affichage : actualisez la page avant d'exporter ») sans fichier ni ligne dans les deux journaux ; l'écran affiche le message et relit la vue ; un événement choisi n'est jamais refusé ; tests HTTP réels et tests d'écran ;
- constat 3 (relecture du journal en échec sans relance) : « Réessayer » dans les deux onglets, mêmes filtres et même page ;
- constat 4 (raison qui recouvrait les onglets et disparaissait pendant une confirmation) : ligne réservée sous le bouton, liée au bouton pendant toute l'indisponibilité ; vérifié à 375 px (faux serveur, données fictives) : 12 px au-dessus des onglets, aucun débordement ;
- suggestion 5 : test de relecture du même filtre de « Mes passages ».
**12 mutations** détectées (deux reprises : test d'événement choisi qui envoyait le même identifiant, mutation « Réessayer » d'abord non appliquée).
Suite backend complète (seule, ≈ 25 min) : **943 tests réussis, 2 échecs** dans `LearnerImportTest` (« aucun dossier temporaire restant »), dus à deux dossiers laissés par mes mutations sur le refus 409 (test interrompu avant la lecture de la réponse, dossier libéré seulement en fin d'envoi ; données de test fictives) ; dossiers supprimés, `LearnerImportTest` relancé : **27 tests réussis**. Pour éviter ce report d'un test à l'autre, les deux fichiers de téléchargement réel suppriment à leur fin les dossiers créés pendant le test (`tests/Support/RemovesLeftoverTempDirs.php`), leurs assertions « aucun dossier restant » étant conservées ; vérifié en refaisant la mutation (détectée, dossier vide). Contrôles (11/12) : Pint et PHPStan sans erreur ; tests de téléchargement réel (11) ; frontend lint, **406 tests** et build réussis. `npm run e2e` réussi (scénario 37,7 s).
3e contre-revue du code T-61 par Codex (`docs/reviews/REVIEW-T-61-contre-revue-3.md`, 14/12, **« À reprendre »** : les 5 corrections précédentes validées ; 2 majeurs, 1 suggestion ; chez Codex : 138 tests ciblés, PHPStan, Pint, lint, 406 tests frontend, build et `npm run e2e` réussis). Traités (accord du 14/12) :
- constat 1 (nettoyage de fin de test pouvant supprimer le dossier temporaire d'une autre opération) : chaque test de téléchargement réel travaille dans une racine de stockage propre (dossier unique du répertoire temporaire du conteneur), seule supprimée à sa fin (`tests/Support/RemovesLeftoverTempDirs.php`) ; scénario de Codex rejoué : dossier témoin intact dans la racine partagée, mutation fuyante détectée, aucun reste ;
- constat 2 (évaluation modifiée entre l'affichage et le clic) : **décision de l'utilisateur du 14/12**, lecture de RG-EXP-01 retenue — même calcul et mêmes filtres que l'écran, toutes pages comprises, données au moment de la génération (date et heure dans les mentions) ; seul un changement de l'événement courant fait refuser l'export (409). Texte ajouté à la ligne « Exports (T-61) » de DECISIONS ; pas de changement de code ;
- suggestion 3 : test « Mes passages » refus 409 → liste relue → essai suivant avec le nouvel événement ; mutation de Codex détectée.
Contrôles (14/12) : Pint sans erreur ; frontend lint, **407 tests** et build réussis ; `npm run e2e` réussi (scénario 35,2 s) ; suite backend complète (seule, ≈ 27 min) : **945 tests réussis, 5980 assertions**, aucun échec.
Recette de l'utilisateur sur son site local (14/12) : export en échec (« L'export n'a pas pu être préparé ») car la migration `create_export_logs_table` n'avait pas été appliquée à la base locale `jobdating` (aucun fichier envoyé, conformément à la décision 11) ; migration appliquée avec son accord (seule migration en attente).
4e contre-revue du code T-61 par Codex (`docs/reviews/REVIEW-T-61-contre-revue-4.md`, 14/12, **« À fusionner après corrections mineures »** : constats de la 3e contre-revue corrigés ou tranchés, décision du 14/12 jugée cohérente avec le code ; 1 mineur, 1 suggestion ; chez Codex : 106 tests ciblés, PHPStan, Pint, lint, build, 407 tests frontend (relance seule) et `npm run e2e` réussis). Traités (accord du 14/12), dans les tests seulement :
- mineur 1 (fichier vide laissé par `tempnam()` dans les tests Excel) : relecture des classeurs reçus par `ExportFile::readXlsxBytes` (fichier renommé en `.xlsx` puis toujours supprimé) ; test « aucun fichier restant » ;
- suggestion 2 (nettoyage sans test permanent) : `RemovesLeftoverTempDirsTest` (dossier témoin d'une autre opération intact, racine propre supprimée, chemin de stockage rétabli, test interrompu simulé).
**5 mutations** détectées (le retour de l'ancien défaut du fichier vide n'est détecté qu'en retirant ensemble ses deux protections, renommage et suppression de secours).
Hors périmètre, signalé : le même schéma `tempnam(...).'.xlsx'` existe dans d'anciens tests (`LearnerImportTest`, `FakeWorkbook`), non modifiés.
Contrôles (14/12) : Pint sans erreur sur tous les tests ; suite backend complète (seule, ≈ 27 min) : **948 tests réussis, 5991 assertions**, aucun échec. Frontend inchangé depuis les derniers contrôles (lint, 407 tests, build et `npm run e2e` réussis).
CI de la PR #35 (14/12) : seule l'étape « Audit des dépendances » échouait (sept avis de sécurité publiés le 09/12 sur `laravel/framework` < 12.76 / 12.77 et `guzzlehttp/guzzle`) ; tests, Pint et Larastan réussis. Mise à jour dans les contraintes existantes (seul `composer.lock` change) : Laravel 12.75.0 → **12.77.0**, Guzzle 7.17.2 → 7.18.0, correctifs Symfony 7.4.26 ; `composer audit` sans avis, PHPStan, Pint et suite backend complète (**948 tests**) réussis (commit `29ae482`). PR #35 fusionnée le 14/12 ; JD-41 passé à « Terminé ». Site local (Herd) : `composer install` à relancer pour aligner son dossier `vendor`.

## 2026-12-14 — T-44 (JD-50) : suivi des passages par l'équipe CME

Plan `docs/tasks/PLAN-T-44.md` **v1.2** : revue Codex (« Plan à revoir » : 2 majeurs, 3 mineurs), contre-revue (« Plan à revoir » : 1 majeur, 1 mineur), 2e contre-revue (**« Plan validé »**) ; points 1 à 11 validés le 14/12 ; présentation V3 copiée dans `docs/reference/PRESENTATION_FONCTIONNELLE_V3.pdf` (maquette Figure 7) ; point de prudence de l'utilisateur : recruteur facultatif (décision 15).

Serveur (branche `feature/T-44-suivi-passages`, non commitée) :
- migration `2026_12_14_100000_create_follow_up_tables` : `passage_follow_ups` (statut, type final, `revision`, contraintes CHECK), `passage_follow_up_changes`, `passage_follow_up_comments`, `follow_up_reminders` ; permissions `follow_up.view` (administrateur, CME, Direction) et `follow_up.manage` (administrateur, CME) ; actions d'audit du suivi (catégorie « Passages »), jamais le texte d'un commentaire ;
- `App\Services\FollowUps` : `FollowUpFilters`, `FollowUpQuery` (base unique : statut effectif, choix du jour J, entretien complémentaire, sans jointure sur les recruteurs), `FollowUpService` (liste paginée, compteurs, bandeau, détail, options), `FollowUpStatusService` (verrou du passage, révision et statut affiché, 409, non-changement, type actif seulement s'il est nouvellement affecté), `FollowUpCommentService` (transaction commune avec l'audit, relecture sous verrou, auteur ou administrateur, suppression définitive), `FollowUpReminderService` (jalons J+7, J+30, J+90, rattrapage sans doublon) ; commande `follow-ups:reminders` chaque jour à 08:00 (heure du Maroc) ; export `FollowUpExport` (type `suivi_passages`, Excel : Indicateurs, Suivi, Commentaires ; CSV : commentaires regroupés ; refus 409 de l'événement implicite) ;
- routes `/api/v1/follow-ups` (liste, options, détail, statut, commentaires, export) ; `StatsService::passageDetail` rendu public (réutilisé pour l'évaluation en lecture seule).

Tests : 29 tests du suivi (lecture et valeurs écrites à la main, recruteur facultatif dans chaque lecture et les deux formats d'export, filtres, bandeau, statut et 409 dont annulation après affichage et aller-retour, commentaires, droits des 5 rôles, rappels, export) dont **4 de concurrence réelle** à deux connexions (preuve InnoDB de l'attente) ; **12 mutations** détectées (dont une non détectée au premier passage : recherche du texte témoin faussée par l'échappement Unicode du JSON, test corrigé). Contrôles (14/12) : Pint et PHPStan sans erreur ; 353 tests des dossiers touchés réussis.
Bases existantes (dont le site local) : `php artisan migrate` et `php artisan db:seed --class=RolesAndPermissionsSeeder` à lancer pour les nouvelles tables et permissions.

Écran (15/12) : page `/suivi-passages` (menu « Suivi des passages » si `follow_up.view`) : filtres dans l'adresse (`MultiSelect` de T-60), « Réinitialiser », résumé des filtres, compteurs, bandeau de rappel, liste (tableau sur ordinateur, cartes sur téléphone), tri, pagination, menu « Exporter » (Excel ou CSV, indisponible tant que la liste n'est pas à jour, événement affiché transmis, 409 → liste relue). **Écart au plan (choix de l'utilisateur sur l'aperçu, 15/12)** : le détail s'ouvre dans une **fenêtre modale à deux colonnes** au lieu d'un volet à droite (le volet compressait l'affichage) ; même comportement (focus retenu, Échap, retour du focus, passage dans l'adresse). Menu unique « Exporter » gardé au lieu des deux boutons de la maquette V3. Statut (type final obligatoire pour « Concluant », types désactivés non proposés sauf le type déjà enregistré), révision et statut affichés envoyés, relecture de la liste et du détail après chaque essai, 409 sans rejeu ; commentaires (ajout, correction, suppression confirmée, 404 lisible) ; Direction en lecture seule ; mention « Ce passage ne correspond plus aux filtres ». Type `ExportLogEntry.type` complété par `suivi_passages`.
Tests : 12 tests Vitest (dont relectures réellement effectuées après une écriture et après un 409, et nouvel essai avec la NOUVELLE révision) ; **14 mutations** détectées ; lint, 419 tests Vitest et build réussis. Recette Playwright avec un faux serveur (données fictives) : CME à 1 440 px (changement de statut, commentaire, liste relue), Direction en lecture seule, téléphone à 375 px : aucune erreur de console, aucun débordement horizontal.

Revue Codex du code (15/12, `docs/reviews/REVIEW-T-44-suivi.md`, « À reprendre » : 1 majeur, 5 mineurs, 1 suggestion) : **tous corrigés**.
1. Report de date : `EventService::update` retire les jalons de rappel de l'événement sous le verrou de sa ligne (sans passage, aucun n'a de suivi ouvert ni n'a pu être notifié) ; la commande traite chaque événement dans une transaction sous ce même verrou, relit la date et remplace un jalon périmé non notifié (jamais un jalon notifié).
2. Après un 409, l'enregistrement reste bloqué tant que le détail n'a pas été relu avec succès ; messages distincts (relecture en cours, relecture impossible avec « Réessayer », état actuel affiché).
3. Le formulaire du statut n'est plus recréé à la relecture et le bouton utilise `aria-disabled` : le focus reste sur « Enregistrer le statut » (vérifié dans Chromium, Tab reste dans la fenêtre).
4. Fenêtre : colonnes `minmax(0,1fr)` et coupure des textes longs ; dans Chromium à 375 px avec un texte de 300 caractères sans espace, largeur de la fenêtre et de la couche = 375 px.
5. Message exact : « Ce passage n'apparaît plus sur cette page de la liste : il ne correspond plus aux filtres ou a changé de place dans le tri. »
6. Type final fourni hors « Concluant » refusé (422) AVANT la reconnaissance d'un non-changement.
7. Tests ajoutés : téléchargement HTTP réel par la Direction avec filtre et tri (fichier = liste de l'écran, journal), 409 sans aucune trace (`FollowUpExportDownloadTest`, groupe « lent ») ; export indisponible pendant une relecture, après son échec et après un changement de filtre ; deux tests de report des rappels.
Contrôles : **10 mutations** des nouvelles protections détectées ; Pint et PHPStan sans erreur ; 162 tests `FollowUps` + `Events` réussis ; lint, 421 tests Vitest et build réussis.

Contre-revue (15/12, `docs/reviews/REVIEW-T-44-contre-revue.md`, « À fusionner après corrections mineures » : constats 1, 3 à 7 corrigés, 2 partiel ; 3 nouveaux mineurs) : **tous corrigés**.
1. Après un 409, une relecture du détail est relancée (toute lecture en cours est annulée) et seule une lecture réussie APRÈS la réception du 409 débloque l'enregistrement : une lecture terminée avant (par exemple après un commentaire) ne compte plus.
2. Choix de statut non enregistré et suivi modifié par quelqu'un d'autre : le choix est gardé, le changement est annoncé (« il est maintenant « Concluant (CDD) ». Votre choix n'est pas enregistré. »), aucun envoi avant « Garder mon choix » (envoi avec la nouvelle révision) ou « Voir le nouvel état » (choix abandonné).
3. Test CSV : le fichier de `tempnam()` est renommé puis supprimé ; aucun fichier laissé (vérifié dans le test).
Ajouts : deux tests de **concurrence réelle** rappels / report de date, dans les deux ordres (`FollowUpConcurrencyTest`), isolés sur l'événement reporté (sans cela, la mutation « commande sans verrou » passait : l'enfant attendait sur un autre événement) ; contrat pour T-41 complété dans le plan (décision 17 : relecture du jalon sous le verrou de l'événement).
Contrôles : **6 mutations** détectées ; Pint et PHPStan sans erreur ; 164 tests `FollowUps` + `Events` réussis ; lint, 424 tests Vitest et build réussis.

2e contre-revue (15/12, `docs/reviews/REVIEW-T-44-contre-revue-2.md`, « À fusionner après corrections mineures » : choix en cours et fichier du test CSV corrigés ; 3 nouveaux mineurs) : **tous corrigés**.
1. Déblocage après un 409 : on compte les lectures réussies du détail (`dataUpdateCount` noté à la réception du 409) au lieu de comparer des heures ; une lecture de la même milliseconde ne débloque plus (test avec horloge figée).
2. Une seule relecture du détail après un 409 : la relecture générale de l'essai ne relit alors que la liste, les compteurs et le bandeau ; sa réussite compte même si une lecture suivante échouerait (test 200 puis 500, un seul appel du détail après le 409).
3. Focus : « Garder mon choix » le place sur « Enregistrer le statut », « Voir le nouvel état » sur le statut coché (tests).
Contrôles : **6 mutations** détectées ; lint, 425 tests Vitest et build réussis (serveur inchangé depuis la contre-revue).

3e contre-revue (15/12, `docs/reviews/REVIEW-T-44-contre-revue-3.md`, « À fusionner après corrections mineures » : les 3 constats de la 2e contre-revue corrigés ; 2 mineurs, 1 suggestion). Traités (accord du 15/12) :
1. Sauvegarde ancienne écrite dans le cache après un 409, qui débloque sans relecture réussie : **reporté en E-10** (`docs/ERREURS_A_CORRIGER.md`) — rare, le serveur refuse toujours la révision périmée.
2. « Annuler » faisait sortir le focus de la fenêtre : il revient sur le statut coché (fonction commune avec « Voir le nouvel état », test).
3. Tests rendus discriminants : horloge figée **avant** la lecture intercalée et résultat de cette lecture attendu à l'écran avant le 409 ; nouvel appel de la liste vérifié après le 409.
Contrôles : **6 mutations** détectées (dont comparaison d'heures rétablie et relecture générale supprimée après un 409) ; lint, 426 tests Vitest et build réussis (serveur inchangé).

4e contre-revue (15/12, `docs/reviews/REVIEW-T-44-contre-revue-4.md`, « À fusionner après corrections mineures » : constats 2 et 3 de la 3e contre-revue corrigés ; 3 nouveaux mineurs, tous sur le focus au clavier). Traités (accord du 15/12) :
1. Commentaires : chaque transition garde le focus dans la fenêtre — « Corriger » → champ de correction ; « Supprimer » → « Annuler » de la confirmation ; « Annuler » → bouton d'origine ; correction enregistrée → « Corriger » ; suppression réussie ou ajout → champ du nouveau commentaire ; échec → formulaire resté ouvert (tests).
2. « Réessayer » qui disparaît après une relecture réussie : **reporté en E-11** (`docs/ERREURS_A_CORRIGER.md`) — il faut d'abord un échec de lecture.
3. Fiche ouverte par lien direct : « Fermer » met le focus sur le titre de la page (`<body>` n'est plus retenu comme élément de retour ; test).
Contrôles : **8 mutations** détectées ; lint, build et 427 tests Vitest réussis (un premier passage avait échoué sur le test instable connu E-08 de `evaluation.test.tsx`, réussi seul puis à la relance complète) ; serveur inchangé.

5e contre-revue (15/12, `docs/reviews/REVIEW-T-44-contre-revue-5.md`, « À fusionner après corrections mineures » : fermeture après lien direct corrigée, focus des commentaires partiel ; 2 mineurs, 1 suggestion). Traités (accord du 15/12) :
1. Commentaire supprimé ailleurs (404) puis retiré par la relecture : **reporté en E-12** (`docs/ERREURS_A_CORRIGER.md`).
2. Envoi lent : « Ajouter », « Enregistrer » et « Supprimer » (confirmation) restent focalisables pendant l'envoi (`aria-disabled` et garde contre le double envoi), les champs passent en lecture seule ; à la réponse, le focus n'est déplacé que si l'utilisateur est resté sur l'opération ou l'a perdu (`focusStayedOn`).
3. Tests : correction réussie (focus sur « Corriger ») et suppression refusée (focus sur « Annuler » de la confirmation) ; nouveau test d'envoi lent (ajout et correction, utilisateur passé ailleurs).
Contrôles : **6 mutations** détectées ; lint, build et 428 tests Vitest réussis ; serveur inchangé.

6e contre-revue (15/12, `docs/reviews/REVIEW-T-44-contre-revue-6.md`, **« À fusionner »** : constats 2 et 3 de la 5e contre-revue corrigés ; 1 suggestion de couverture). Traitée (accord du 15/12) : test d'envoi lent étendu — texte composé d'espaces refusé (ajout et correction), champs en lecture seule pendant l'envoi, second clic sans effet pendant une correction et une suppression, focus laissé sur « Fermer » après une suppression lente. **6 mutations** détectées.
Contrôles finaux (15/12) : lint, build et **428 tests Vitest** réussis ; **suite backend complète seule : 989 tests réussis** (6 369 assertions, 2 142 s) ; **`npm run e2e` réussi** (1 test, environnement isolé).

## 2026-12-16 — T-65 (JD-52) : opportunité à choix unique

Retour de l'équipe du 16/12 (DECISIONS 16/12, « Opportunité : un seul choix »). Branche `feature/T-65-opportunite-unique` (base `develop` `3b8b2b2`). Plan `docs/tasks/PLAN-T-65.md` **v1.5** : revue Codex du plan (« Plan à revoir ») puis 5 contre-revues, jusqu'à **« Plan validé après corrections mineures »** ; règle simple après un refus décidée le 16/12 ; cas rare reporté en **E-13**.

Serveur :
- migration `2026_12_16_100000_single_opportunity_on_evaluations` : colonnes `evaluations.opportunity_type_id` et `opportunity_other` (150 caractères), reprise de la première opportunité par `(position, id)`, contrôle du schéma et de la valeur exacte avant suppression de `evaluation_opportunities`, relançable, résumé dans le journal technique ; Alternance et Freelance désactivées ; `down()` avec pertes documentées ;
- seeder : Alternance et Freelance créées inactives sur une base neuve, journal de création fidèle à l'état réel ;
- écriture : `opportunity_id` et `opportunity_other` ; texte nettoyé ; texte non vide refusé (422) sans « Autre » ; texte omis vidé au changement ; opportunité nouvellement choisie active exigée ; ancien format `opportunity_ids` refusé avant toute écriture (422 `client_outdated`) ;
- lecture : `opportunity` (`is_other`) et `opportunity_other` ; ancien champ `opportunities` gardé pour une grille ouverte avant la mise à jour (retrait par T-49) ; « Mes passages » : liste à 0 ou 1 libellé « Autre : texte » (contrat définitif) ; statistiques (filtre et répartition sur la colonne, « Autre » = une catégorie) ; colonne **« Opportunité »** ajoutée à l'export du suivi, avant « Type final ».

Écran :
- rubrique 2 en **pastilles radio** (un seul choix, nouvel appui = retrait), champ « Précisez (facultatif) » « n / 150 » sous « Autre » (aperçu validé le 16/12) ;
- sauvegarde automatique : groupe suite / opportunité / texte ; texte « Autre » envoyé après une pause, comme le commentaire, et vidé par « Terminer » / « Enregistrer les modifications » ; effacement explicite du texte quand le choix quitte « Autre » ; **règle simple** après un refus qui désigne le groupe : abandon annoncé tout de suite, groupe désactivé, relecture qui rétablit l'état enregistré, « Réessayer » si elle échoue, finalisation qui attend puis échoue ; refus hors groupe inchangé ; renvoi d'une rubrique valide seulement si elle n'a pas changé depuis l'envoi.

Contrôles : tests serveur ciblés **263 réussis** (groupe lent compris, dont 4 tests de migration) ; **15 mutations serveur sur 16** détectées (la limite de 150 caractères du contrôleur est doublée par le service) ; lint, build et **436 tests Vitest** réussis ; **10 mutations de l'écran** détectées ; recette fictive (Playwright, faux serveur) à 1280 et 375 px : aucun débordement, aucune erreur de console. E2E adapté (« Autre » et son texte, puis « Enregistrer les modifications » avant la fin du délai de frappe ; cellule de l'export), **pas encore lancé**.

Déploiement : `php artisan migrate` suffit (la migration désactive Alternance et Freelance). Procédure du plan § 2.1 : jamais un jour d'événement, en maintenance, après une sauvegarde.

**Revue du code (17/12)** — `docs/reviews/REVIEW-T-65-opportunite.md` : « À reprendre » (2 majeurs, 6 mineurs). Contrôles de Codex : 263 tests serveur, 437 tests Vitest, e2e (1 parcours) réussis. Corrections :
- constat 1 (majeur) : un changement de suite qui efface l'opportunité inscrit TOUJOURS `opportunity_id: null` dans la file, si une opportunité était affichée ou enregistrée ; l'effacement reste en file jusqu'à un nouveau choix (« Non retenu » puis « Retenu » pendant une sauvegarde ne fait plus revenir Stage). Même règle, dans le même code, pour l'interrupteur de l'entretien complémentaire et son recruteur (cas identique quand aucun dernier recruteur n'est proposé) ;
- constat 2 (majeur) : la réponse appliquée (sauvegarde ou relecture) reconnaît « Autre » par son propre marqueur `is_other`, en plus du carnet des libellés : un « Autre » désactivé ou un catalogue indisponible n'efface plus le texte affiché ; les saisies locales plus récentes restent protégées ;
- constat 3 : statistiques, « une opportunité au plus par passage » (vue d'ensemble et graphiques) ;
- constat 4 : les flèches choisissent l'option atteinte et y placent le focus (retour de la dernière à la première) ;
- constat 5 : nouveau test de migration où l'écart est injecté pendant `up()`, juste après la recopie : exception, ancienne table et associations intactes ;
- constat 6 : tests du vrai lot Stage + étiquette refusée avec « Non retenu » relu, et de « Enregistrer les modifications » avec le texte « Autre » déjà en file au moment du refus ;
- constats 7 et 8 reportés en **E-14** et **E-15** (rares, sans effet sur les données).

Contrôles après corrections : 8 nouveaux tests ; lint, `tsc -b`, **444 tests Vitest** et build réussis ; tests de migration (5) réussis ; Pint réussi ; **6 mutations sur 6** détectées (effacement non envoyé, marqueur `is_other` ignoré, flèches sans sélection, texte en file non purgé, rubrique valide renvoyée sans contrôle, `assertCopied()` débranché de `up()`) ; recette fictive (Playwright) à 1280 et 375 px : flèches correctes, aucun débordement, aucune erreur de console.

**1re contre-revue du code (17/12)** — `docs/reviews/REVIEW-T-65-contre-revue.md` : « À fusionner après corrections mineures » (6 corrections vérifiées, 2 mineurs touchant aux données, 1 suggestion). Contrôles de Codex : 264 tests serveur, 444 tests Vitest, PHPStan, Pint. Corrections :
- constat 1 : l'effacement automatique (opportunité ou recruteur) n'est inscrit qu'au moment où la suite ou l'interrupteur l'efface, si une valeur était affichée ; encore en file, il y reste ; déjà parti, il n'est plus répété au retour à « Retenu » ou à la réactivation (il effaçait un choix fait entre-temps par une autre session) ;
- constat 2 : un recruteur choisi et confirmé devient le dernier recruteur dans les options gardées par l'écran, comme côté serveur (décision 13) : la réactivation ne repropose plus une préférence périmée. Défaut déjà présent sur `develop` ;
- constat 3 (suggestion) : test du texte « Autre » retapé pendant l'envoi d'un lot texte + étiquette refusé sur l'étiquette (contrôle de version du renvoi).

Contrôles : 4 nouveaux tests ; lint, `tsc -b`, **448 tests Vitest** et build réussis ; **4 mutations sur 4** détectées (effacement répété, effacement jamais inscrit, dernier recruteur non mis à jour, contrôle de version retiré) ; recette fictive à 1280 et 375 px sans débordement ni erreur de console.

**2e et dernière contre-revue du code (17/12)** — `docs/reviews/REVIEW-T-65-contre-revue-2.md` : « À fusionner après corrections mineures » (constat 3 corrigé ; 1 et 2 partiels ; 2 cas rares touchant aux données). Limite de 2 contre-revues atteinte : corrections vérifiées par les tests, les mutations et la recette, sans nouvelle revue de Codex. Corrections :
- constat 1 : un effacement d'opportunité ou de recruteur refusé avec son lot (refus portant sur un autre champ, par exemple une étiquette) repart si l'écran l'affiche toujours vide, même après un retour à « Retenu » ou une réactivation ; un nouveau choix explicite garde la priorité ;
- constat 2 : après un recruteur choisi et confirmé, les options sont **relues** au serveur au lieu d'être déduites de la réponse : une réponse tardive ou rejouée (`replayed`) ne rétablit plus une préférence périmée. Fenêtre restante pendant cette relecture reportée en **E-16**.

Contrôles : 4 nouveaux tests (effacement refusé repris pour l'opportunité et le recruteur, priorité d'un nouveau choix, réponse tardive avec préférence relue) et test « choisir B, couper, rallumer » réécrit ; test existant « recruteur créé et choisi, relecture de la liste en échec » adapté (une relecture des options de plus) ; lint, `tsc -b`, **452 tests Vitest** et build réussis ; **3 mutations sur 3** détectées ; recette fictive à 1280 et 375 px sans débordement ni erreur de console.

Suite serveur complète (17/12), lancée seule : **1 005 tests réussis** (6 486 assertions) en 1 478 s. `npm run e2e` (base `jobdating_e2e`, migration T-65 comprise) : **1 parcours réussi** à 375 px en 25 s.

CI de la PR #37 : le test « mode Modifier… » (`evaluation.test.tsx`, déjà cité en **E-08**) a dépassé l'attente par défaut (1 s) à la réouverture de l'écran, réussi en local ; délai porté à 5 s pour cette attente. Nouvel échec sur la CI (délai du test dépassé) : à la réouverture, la page revient sur la liste (reproduit 1 fois sur environ 50 en local, après le test « Entretien complémentaire »). Le test attend désormais que la liste soit entièrement chargée avant de rouvrir, puis vérifie l'adresse avant la grille. Correction confirmée par la CI suivante, où le même défaut est apparu dans « scénario B » : protection commune (`reopen`) appliquée aux trois tests qui rouvrent l'écran depuis la liste.

CI backend : tous les tests réussis, mais `composer audit` en échec (26 alertes publiées les 16 et 17/12). Mise à jour de sécurité acceptée le 17/12 : `guzzlehttp/guzzle` 7.18.0 → 7.19.1 (et `guzzlehttp/psr7` 2.13.8), `symfony/error-handler`, `http-foundation`, `http-kernel`, `mailer`, `mime`, `routing` v7.4.26 → v7.4.27 ; aucune nouvelle dépendance. `composer audit` sans alerte, PHPStan sans erreur, tests ciblés (Auth, Passwords, Cv, Exports, Authorization) **374 réussis**.

## 2026-12-17 — T-62 (JD-42) : espace Direction en lecture seule et actualisation automatique

Branche `feature/T-62-direction` (base `develop` `e309979`). Tâche `docs/tasks/CURRENT_TASK.md` (7 points validés le 17/12). Plan `docs/tasks/PLAN-T-62.md` **v1.3** : revue Codex du plan (« Plan à revoir »), puis deux contre-revues (« Plan à revoir ») ; choix de l'utilisateur : dernier événement par date (archives comprises), carnet complet des recruteurs, **fiche du suivi ouverte non relue automatiquement**, pas de 3e contre-revue ; cas rare reporté en **E-17**. Aperçu visuel validé le 17/12.

Serveur :
- statistiques (`/stats/*`, export) ouvertes au rôle Direction, permissions par vue inchangées ;
- entreprises : middleware `companies.read` (gestion : `companies.manage` ou `companies.profiles.manage` ; consultation : rôle Direction ET `companies.view`) ; `CompanyReadResource` sans données du compte (identifiant, état, identifiants) ; recherche sur le nom seulement et filtre « État » refusé (422) en consultation ; écritures toujours refusées.

Écran :
- **numéro de session** (`lib/api.ts`) : une réponse d'une session précédente (requête, export, lecture du CV) n'a aucun effet global et n'est jamais appliquée ; purge des données à chaque connexion ; signal d'annulation transmis aux lectures ;
- **actualisation automatique** (`lib/autoRefresh.ts`, `lib/editing.ts`) : un contrôle unique (échéance de 60 s, onglet visible, retour sur l'onglet, report pendant une saisie — champ actif ou édition déclarée —, pas de relance d'une lecture en vol, arrêt sur 401 / 403) ; lectures concernées sans nouvelle tentative interne ni relecture au retour du réseau ; « Mis à jour à hh:mm » ;
- **Tableau de bord** `/pilotage` (`DashboardPage.tsx`, nouveau ; administrateur, CME, Direction) : vue globale partagée avec les statistiques (`stats/OverviewContent.tsx`, extraite sans changement d'affichage), événement courant ; sans courant, dernier événement par date avec bandeau ; cycle de relecture contrôlé à chaque étape ; aucune requête sans `dashboard.global` ;
- **Statistiques** : menu et écran pour la Direction ; vue active et volet ouvert relus, jamais les listes des filtres ;
- **Entreprises** : consultation pour la Direction (`CompaniesConsultation.tsx`) : liste sans commande ni colonne du compte, recherche par nom, fiche en volet (profils, contact, carnet des recruteurs) ; clés du cache séparées par projection ;
- **Suivi des passages** : liste relue toutes les 60 s, fiche ouverte jamais (« Lu à hh:mm ») ; éditions déclarées dès leur ouverture (statut modifié, nouveau commentaire, « Corriger » / « Supprimer »).

Contrôles :
- serveur : `CompaniesDirectionTest` (5) et tests des statistiques et de l'export pour la Direction ; statistiques, entreprises et export **146 réussis**, droits **170 réussis** ; PHPStan et Pint sans erreur ; **8 mutations sur 8** détectées ;
- écran : lint, `tsc -b`, build et **482 tests Vitest** réussis (dont `lib/autoRefresh.test.tsx`, `lib/session.test.ts`, tableau de bord, entreprises en consultation, suivi) ; **23 mutations** : 20 détectées après renforcement de 3 tests (purge à la connexion, clé de projection, fichier d'export pendant sa lecture), 3 équivalentes (contrôle redondant déjà assuré ailleurs) ;
- recette (Playwright, faux serveur, **données fictives**) à 1280 et 375 px : tableau de bord, statistiques, entreprises et fiche (Échap, retour du focus), suivi ; aucun débordement, aucune écriture, aucune erreur de console.

**Revue du code (17/12)** — `docs/reviews/REVIEW-T-62-direction.md` : « À reprendre » (1 bloquant, 4 majeurs, 1 mineur ; chez Codex : 358 tests serveur, 482 tests Vitest, PHPStan, Pint, build). Corrections :
- constat 1 (bloquant) : le numéro de session est vérifié **juste avant chaque envoi**, après l'attente du jeton CSRF et avant la relance d'un 419 : une écriture ne part jamais au nom du compte suivant ;
- constat 2 : dans le suivi, une opération d'une session précédente (statut, commentaire, correction, suppression) se termine sans message ni relecture ;
- constat 3 : la fiche du suivi n'a plus de relecture au retour du réseau ni de nouvelle tentative interne ;
- constat 4 : tableau de bord — la liste des événements et la vue de repli ne partent que depuis un cycle (ou une seule fois à l'ouverture), contrôle commun vérifié avant chaque envoi, sans nouvelle tentative ;
- constat 5 : une étape du repli en échec garde les derniers chiffres et leur heure avec le bandeau ; liste des événements vide (lectures réussies) → état vide, sans lien ;
- constat 6 : le lien « Voir les statistiques détaillées » porte toujours l'identifiant de l'événement affiché.

Contrôles après corrections : 8 nouveaux tests ; lint, `tsc -b`, build et **490 tests Vitest** réussis ; **8 mutations** : 7 détectées, 1 équivalente (deux séries de repli simultanées : TanStack Query regroupe déjà les lectures identiques en vol) ; recette fictive à 1280 et 375 px sans débordement, sans écriture ni erreur de console.

**1re contre-revue du code (17/12)** — `docs/reviews/REVIEW-T-62-contre-revue.md` : « À reprendre » (3 constats corrigés, 3 partiels ; 1 bloquant, 4 majeurs, 1 mineur nouveaux). Corrections :
- constat 1 (bloquant) : le numéro de session change **dès l'expiration** (401 reçu) et **avant l'envoi** de la connexion, de l'activation et de la réinitialisation du mot de passe : le cookie d'une nouvelle session ne peut plus servir à une écriture de la session précédente ;
- constat 2 : tableau de bord — le repli ne continue que si la lecture par défaut a réussi ; sinon derniers chiffres et heure gardés avec le bandeau, y compris sur l'état « aucun événement » ; « Réessayer » relance un cycle complet ;
- constat 3 : dès qu'un événement courant est affiché, l'ancien repli est oublié ; l'événement affiché reste jusqu'au nouveau résultat complet ;
- constat 4 : à la sortie de l'écran, le cycle en cours est abandonné (plus aucun envoi ni effet, pas de redirection sur un refus tardif) ;
- constat 5 : lectures périodiques (statistiques, liste et fiche du suivi, étapes du repli) en `networkMode: 'always'` : jamais mises en pause hors ligne puis relancées seules au retour du réseau ;
- constat 6 (mineur, rare) : reporté en **E-18** ;
- sensibilité des tests : fiche du suivi testée avec la configuration réelle (nouvelles tentatives actives par défaut).

Contrôles : 9 nouveaux tests ; lint, `tsc -b`, build et **499 tests Vitest** réussis ; **11 mutations détectées sur 11** ; recette fictive à 1280 et 375 px sans débordement, sans écriture ni erreur de console.

**2e et dernière contre-revue du code (17/12)** — `docs/reviews/REVIEW-T-62-contre-revue-2.md` : « À reprendre » (3 constats touchant à l'identité de session ou aux chiffres, à corriger avant fusion ; E-18 accepté). Limite de 2 contre-revues atteinte : corrections vérifiées par les tests, les mutations et la recette, sans nouvelle revue de Codex.
- constat 1 (bloquant) : **changements de session à la file** (`sessionTransition`, `auth/session.ts`) — connexion, activation, réinitialisation et déconnexion attendent la fin complète de la précédente (réponse et identité installée) avant de partir ; la dernière l'emporte pour le cookie comme pour le compte affiché ;
- constat 2 : les étapes du repli du tableau de bord sont des lectures silencieuses ; un refus (401 / 403) n'est traité globalement que si le cycle est encore actif (`notifyForbidden` ajouté) : plus de redirection après la sortie de l'écran ;
- constat 3 : le premier repli n'est lancé qu'après une lecture par défaut réussie **faite à l'ouverture** (jamais d'après le cache) ; dès qu'un événement courant est publié, quelle que soit la lecture qui l'apporte, l'ancien repli est oublié ;
- test ajouté : réseau coupé entre la lecture par défaut et l'étape suivante du repli.

Contrôles : 8 nouveaux tests ; lint, `tsc -b`, build et **507 tests Vitest** réussis ; **8 mutations détectées sur 8** ; recette fictive à 1280 et 375 px sans débordement, sans écriture ni erreur de console.

Suite serveur complète (17/12), lancée seule : **1 010 tests réussis** (6 552 assertions) en 2 072 s.

**E2E du 18/12 : défaut de T-65 trouvé et corrigé.** `npm run e2e` échouait environ 2 fois sur 5 à l'étape 4 (« Autre » et son texte, puis « Enregistrer les modifications ») : le texte n'était jamais envoyé (base `jobdating_e2e` fictive : opportunité « Autre » enregistrée, texte NULL ; requête reçue avec `opportunity_other` vide). Cause : à la **réouverture** de l'écran d'entretien, les options déjà en mémoire n'étaient pas reprises dans le carnet des libellés (`CompanyInterviewPage.tsx`, état `optionsFrom` initialisé avec les options déjà présentes) ; « Autre » n'y était donc pas reconnue (`is_other`) et une réponse arrivée entre la frappe et l'enregistrement vidait le texte avant l'envoi. Correction : `optionsFrom` part de `undefined` (options en mémoire reprises dès l'ouverture). Test de non-régression « Réouverture avec les options déjà en mémoire » (détecte la mutation inverse) ; **508 tests Vitest** et build réussis ; **`npm run e2e` réussi 6 fois sur 6**. Aucun changement serveur (la suite complète du 17/12 reste valable).

## 2026-12-18 — T-40b (JD-46) : « Mes passages » de l'apprenant et pastille « Rencontrée »

Branche `feature/T-40b-mes-passages` (base `develop` `7c90c55`). Tâche `docs/tasks/CURRENT_TASK.md` (9 points validés le 18/12). Plan `docs/tasks/PLAN-T-40b.md` **v1.2** : revue Codex du plan (« Plan à revoir »), puis contre-revue (« Plan validé après corrections mineures ») ; choix de l'utilisateur : onglet dans la **barre du bas** (téléphone et ordinateur, l'espace apprenant n'ayant pas de menu latéral). Aperçu visuel validé le 18/12.

Serveur :
- `GET /api/v1/me/learner-passages` (rôle apprenant seulement ; `MyLearnerPassageController`, service `LearnerPassageList`) : passages **non annulés** de l'apprenant connecté, tous événements (archivés compris, même après un retrait de l'événement courant ou la désactivation du compte d'une entreprise), groupés par événement (date décroissante) ; liste blanche `{ event: { id, name, date }, passages: [{ id, started_at, rank, company: { id, name, has_logo } }] }` ; le rang (« 2e passage ») compte les rencontres avec la même entreprise, tous événements, par heure de début puis identifiant ; **aucune lecture** de l'évaluation, du statut (hors exclusion des annulés) ni de l'heure de fin ; un identifiant d'apprenant passé en paramètre est ignoré ;
- « Ma journée » (`/me/learner-event`) : clé `met` par entreprise (au moins un passage non annulé de l'apprenant avec elle dans l'événement **courant**), calculée en une seule lecture groupée.

Écran :
- page **« Mes passages »** `/ma-journee/passages` (`LearnerPassagesPage.tsx`, `learner/passagesApi.ts`) : groupes par événement (date civile affichée telle quelle), avatar (logo ou initiales), nom, date et heure **au fuseau du Maroc** quel que soit celui du navigateur, « 2e passage » ; états chargement, vide (lien vers « Entreprises »), erreur avec « Réessayer » ; seuls les champs de la liste blanche sont affichés ;
- 4e onglet « Mes passages » (icône dédiée) entre « Entreprises » et « Mon CV » ; libellés des onglets sur une ligne à 375 px (police réduite sous 400 px de large) ;
- pastille `MetBadge` (« Rencontrée » / « Pas encore rencontrée ») dans les cartes, les lignes de la vue Liste et « Ma journée » ; filtre « Rencontre » (Toutes · Rencontrées · Pas encore rencontrées) dans l'adresse (`rencontre=oui|non`), cumulé avec les autres, valeur inconnue retirée, remis à « Toutes » par « Effacer les filtres ».

Observation : la base des fuseaux (PHP 2026.6 et ICU de Node 2026c, identiques) donne le Maroc à **UTC+1 le 10/12/2025 et UTC+0 le 15/12/2026** ; l'écran suit cette base, comme les autres écrans du projet.

Contrôles :
- serveur : `LearnerPassagesTest` (6 tests : clés exactes, tri, rang à la même seconde, annulés exclus ; réponses **identiques** après une 1re sauvegarde de l'évaluation puis après la finalisation ; `met` avec trois causes d'exclusion indépendantes et un témoin ; historique gardé après retrait, archivage, compte désactivé et sans événement courant ; isolation entre apprenants et refus des 4 autres rôles ; nombre de requêtes constant de 10 à 40 entreprises) ; test existant de « Ma journée » complété (`met`) ; apprenants, événements, passages et droits **408 réussis** ; PHPStan et Pint sans erreur ; **10 mutations sur 10** détectées ;
- écran : `learner/learnerPassages.test.tsx` (15 tests, dont fuseau forcé avec rechargement du module, changement de compte avec réponses retenues et réponse tardive de A rendue après l'annulation) ; lint, `tsc -b`, build et **523 tests Vitest** réussis ; **16 mutations sur 16** détectées après renforcement de 2 tests (fuseau, filtre « Rencontre » seul) ;
- recette (Playwright, faux serveur, **données fictives**) à 375 et 1280 px : « Mes passages », « Ma journée », « Entreprises » (cartes, liste, filtre) ; aucun débordement, dernier passage au-dessus de la barre du bas, un seul onglet actif, aucune écriture, aucune erreur de console.

**Revue du code (18/12)** — `docs/reviews/REVIEW-T-40b-mes-passages.md` : « À fusionner après corrections mineures » (3 mineurs, 2 suggestions ; chez Codex : 438 tests serveur, 523 tests Vitest, PHPStan, Pint, build). Les 5 constats sont corrigés (choix de l'utilisateur) :
- constat 1 : relecture en échec au retour sur « Mes passages » → sans ligne à montrer (rien en mémoire ou liste vide), erreur et « Réessayer » ; avec des lignes, bandeau « dernières informations connues » et « Réessayer » ; l'état vide n'apparaît qu'après une lecture réussie ;
- constat 2 : la page part du haut quand elle s'ouvre depuis un autre onglet ;
- constat 3 : réponses **complètes** des deux routes (`/me/learner-passages` et `/me/learner-event`) comparées avant sauvegarde, après sauvegarde et après finalisation, clés exactes de « Ma journée » contrôlées dans ce scénario ;
- constat 4 : test du **401 tardif** de l'ancienne session de A, livré après l'affichage de B (B garde ses données, sa route et sa session) ;
- constat 5 : l'ancien événement est créé après le récent, pour qu'un tri par identifiant seul échoue (deux événements ne peuvent pas avoir la même date : une seule édition par année scolaire, contrainte unique).

Contrôles après corrections : 4 nouveaux tests écran, 2 tests serveur renforcés ; apprenants, événements, passages et droits **408 réussis** ; Pint sans erreur ; lint, `tsc -b`, build et **527 tests Vitest** réussis ; **7 mutations sur 7** détectées (la fuite d'un champ de « Ma journée » après évaluation est détectée par le seul test d'invariance) ; recette fictive à 375 et 1280 px : bandeau ou erreur selon le cache, retour en haut, aucune écriture, aucune erreur de console.

**1re contre-revue du code (18/12)** — `docs/reviews/REVIEW-T-40b-contre-revue.md` : « À fusionner après corrections mineures » (constats 1, 2, 4 et 5 corrigés, 3 partiel ; 2 nouveaux mineurs, 3 suggestions). Choix de l'utilisateur : corriger 1, 2 et 5, reporter 3 et 4 en **E-19** (focus après « Réessayer ») et **E-20** (deux alertes si la déconnexion échoue en même temps).
- constat 1 : pendant une lecture (relecture au retour, essai automatique, nouvel essai), une liste vide connue laisse place au chargement ; l'état « aucune entreprise » n'apparaît qu'après une lecture réussie et terminée ; « Réessayer » devient « Nouvel essai… », désactivé, tant que la lecture est en cours (un seul envoi) ;
- constat 2 : clés exactes à **tous les niveaux** des deux réponses, enveloppe comprise, contrôlées avant sauvegarde, après sauvegarde et après finalisation ; une étiquette fictive est liée à l'évaluation ;
- constat 5 : un passage commencé plus tôt mais créé après un autre de la même entreprise fixe l'ordre d'affichage et le rang sur l'heure de début.

Contrôles : 3 nouveaux tests écran, 2 tests serveur renforcés ; apprenants et événements **189 réussis** ; Pint sans erreur ; lint, `tsc -b`, build et **530 tests Vitest** réussis ; **9 mutations sur 9** détectées (clé racine ajoutée à chaque route et champ présent seulement pour une évaluation étiquetée : détectés par le seul test d'invariance) ; recette fictive à 375 et 1280 px : chargement pendant les essais avec liste vide, « Nouvel essai… » désactivé, aucune écriture, aucune erreur de console.

**2e et dernière contre-revue du code (18/12)** — `docs/reviews/REVIEW-T-40b-contre-revue-2.md` : « À fusionner après corrections mineures » (constats 2 et 5 corrigés, 1 partiel ; 1 nouveau mineur, 1 suggestion reportée en **E-21** : annulation réseau de l'historique non vérifiée par les tests). Limite de 2 contre-revues atteinte : correction vérifiée par les tests, les mutations et la recette, sans nouvelle revue de Codex.
- constat 1 : une lecture **en pause hors connexion** compte comme une lecture en cours. L'état « aucune entreprise » attend une lecture à l'arrêt (`fetchStatus` « idle »). Sans ligne connue : « En attente du réseau : vos passages seront chargés au retour de la connexion. » Avec des lignes : mention « Hors connexion : vous voyez les dernières informations connues… ». « Réessayer » demandé hors connexion devient « En attente du réseau… », désactivé (un seul envoi au retour du réseau) ; sans aucune donnée reçue, le nouvel essai repart du chargement initial et seule l'attente du réseau est affichée.

Contrôles : 4 nouveaux tests écran (retour hors connexion avec liste vide et remplie, « Réessayer » hors connexion sans donnée et avec liste vide connue) ; lint, `tsc -b`, build et **534 tests Vitest** réussis ; **6 mutations sur 6** détectées ; recette fictive hors connexion à 375 et 1280 px (attente signalée, jamais « aucune entreprise », reprise au retour du réseau), aucune écriture, aucune erreur de console. Code serveur inchangé depuis la 1re contre-revue (apprenants et événements : 189 réussis).

Suite serveur complète (18/12), lancée seule : **1 016 tests réussis** (6 695 assertions) en 1 634 s.

`npm run e2e` (18/12), lancé seul sur la base fictive `jobdating_e2e` : parcours entreprise **réussi** (1 test, 31,9 s).

## 2026-12-21 — T-01 (JD-14) : mise en ligne sur le serveur YouCode / 1337 (phase A : dépôt et qualification)

Branche `feature/T-01-deploiement` (base `develop` `a122403`). Tâche `docs/tasks/CURRENT_TASK.md` (10 points validés le 18/12, précisés). Plan `docs/tasks/PLAN-T-01.md` **v1.2** : revue Codex (« Plan à revoir », 12 constats) puis contre-revue (« Plan à revoir », 4 bloquants, 5 majeurs) ; choix de l'utilisateur : v1.2 puis code, sans nouvelle relecture du plan. Guide : `docs/DEPLOIEMENT.md`. **Rien n'est installé sur le serveur.**

Ajouts :
- commandes Artisan : `instance:init` (marque la base « recette » ou « prod », table `app_instance`), `health:check` (base, migrations, déclencheurs d'audit, écriture dans le stockage privé), `admin:create` (premier administrateur, sans mot de passe par défaut, lien d'activation affiché à l'opérateur), `recette:seed` (jeu fictif, mots de passe aléatoires, seulement en `staging` sur une base marquée recette), `deploy:allowed` (refus le jour de tout événement) ;
- images de production (`docker/prod/`) construites depuis une copie propre du commit, `docker-compose.prod.yml` (deux workers, MySQL 8.4 sans journal binaire, ports `127.0.0.1:8080` Cloudflare et `127.0.0.1:8081` SSH) ; Laravel ne fait confiance à aucun proxy, Nginx transmet l'adresse du visiteur et le HTTPS ;
- scripts `deploy/` : `build.sh`, `load.sh`, `install.sh` (reprise par étapes), `deploy.sh`, `backup.sh`, `restore.sh`, `pull-backup.ps1` ;
- CI : construction des images et recherche de marqueurs fictifs dans chaque couche, tests serveur et E2E sur **MySQL 8.4** ; développement local inchangé (8.0).

Qualification sur le PC (serveur simulé dans un conteneur Ubuntu, données fictives) :
- installation sur volumes vides, puis **reprise** après une panne réelle (11 s) ;
- **24 contrôles HTTP** : hôte inconnu refusé, HSTS et CSP, connexion et CSRF, maintenance persistante, deux visiteurs Cloudflare avec chacun leur limite de connexion, en-têtes falsifiés sans effet ;
- CV fictif de 4,7 Mo déposé et relu à l'identique (aussi dans le navigateur, sans violation de CSP) ; import d'apprenants par `worker-imports` ; mail reçu ; tâche planifiée exécutée ; aucun lien signé dans le journal ;
- sauvegarde complète : site fermé **3 s** ; mode sans interruption le jour d'un événement ; archive altérée refusée avant toute action ; **restauration** en 27 s dans une instance séparée, CV relu avec la clé de l'instance sauvegardée ;
- mise à jour réussie : **19 s** de page de maintenance ; migration en échec : site laissé **fermé**, retour par restauration coordonnée en 21 s ; redémarrage complet : disponible en 3 s environ ;
- défauts trouvés et corrigés pendant la qualification : caches de démarrage sans dossier de vues, adresse de PHP mémorisée par Nginx (502 après chaque recréation), arrêt lent du planificateur (124 s de fermeture), lecture de l'entrée des scripts par `docker compose exec`, copie des fichiers restaurés bloquée, type `.mjs` du lecteur PDF.
- Limite connue : une fraction de seconde de connexion refusée quand le conteneur `web` est remplacé pendant une mise à jour.

Contrôles : `tests/Feature/Deployment` **9 réussis** ; PHPStan et Pint sans erreur.

Suite serveur complète (21/12), lancée seule : **1025 passed (6757 assertions)** en 1894.77s.

**Revue du code (21/12)** — `docs/reviews/REVIEW-T-01-deploiement.md` : « À reprendre » (4 bloquants, 8 majeurs, 1 mineur, 1 suggestion). Les 14 constats sont traités (choix de l'utilisateur) :
- 1 : une sauvegarde ne rouvre jamais un site qu'elle n'a pas fermé, et rouvre le sien seulement si l'application est saine ; `reopen.sh` pour rouvrir après contrôle ;
- 2 : restauration active dans une **nouvelle paire** base + fichiers (`DATA_SUFFIX`), vérifiée par `restore:verify` (CV relus et déchiffrés), l'ancienne paire restant intacte ; tâches de fond arrêtées, sessions fermées, `--incident` obligatoire un jour d'événement ;
- 3 : `pull-backup.ps1` copie dans un dossier de travail et ne valide qu'après contrôle des trois fichiers ;
- 4 et 14 : `recette:seed --date` obligatoire, réelle et non passée ; le test vérifie les mots de passe remis à l'opérateur ;
- 5 : marqueurs placés dans les dossiers réellement donnés à Docker, recherche éprouvée sur une couche piégée ; `load.sh` lie l'empreinte au fichier chargé. **La vérification annoncée plus haut (« recherche de marqueurs fictifs dans chaque couche ») ne prouvait rien** : les marqueurs n'entraient jamais dans la construction ;
- 6 : restauration de vérification avec la seule copie et les deux secrets, profil `localhost:8091` ;
- 7 : `app.env` écrit en une fois, contrôlé à chaque reprise, aucun secret dans les arguments des commandes ;
- 8 : contrôles à faire avec le responsable avant d'ouvrir le domaine (guide, § 4) ; **reste ouvert** jusqu'à la création du tunnel ;
- 9 : journal d'erreurs Nginx coupé pour la lecture des CV ;
- 10 : guide réécrit (une seule archive de scripts, installation toujours nommée, `jd.sh`) ;
- 11 : compte `jobdating_app` limité aux lignes ; migrations, sauvegarde et restauration avec le compte propriétaire ;
- 12 : images des sauvegardes gardées et des autres installations protégées ; garde de 3 jours sur les seuls dossiers terminés ;
- 13 : minuteries systemd en heure `Africa/Casablanca` à la place de `cron`.

Requalification sur le PC (données fictives) : `app.env` tronqué refusé, panne pendant les migrations puis reprise avec les mêmes secrets ; 6 commandes de structure refusées au compte de l'application ; parcours complet avec ce compte (CV, import, mail, entretien) ; migration ratée puis sauvegarde de nuit : site toujours fermé ; restauration active interrompue : données intactes, puis réussie en 27 s ; redémarrage impossible après sauvegarde : site fermé et code d'erreur ; restauration isolée sans le dossier d'origine en 36 s, CV relu dans l'application ; ménage des sauvegardes et des images ; 7 cas de copie hors serveur ; 24 contrôles HTTP et lecteur PDF. Sans la liste d'exclusion Docker, la construction est refusée (marqueur trouvé). `tests/Feature/Deployment` : **10 réussis** ; PHPStan et Pint sans erreur. La suite complète du 21/12 précède ces corrections (seules des commandes de déploiement ont changé depuis) ; la CI la rejouera.

**Contre-revue du code (21/12), la seule prévue** — `docs/reviews/CONTRE-REVUE-T-01-deploiement.md` : « À reprendre » (9 constats corrigés, 5 partiels ; 2 bloquants et 4 majeurs, tous dans les scripts). Corrections vérifiées par les essais ci-dessous, sans nouvelle revue de Codex (choix de l'utilisateur) :
- 1 : les variables de la session sont ignorées, `compose.env` est la seule source et s'écrit en une fois ; le volume réellement monté par MySQL est contrôlé **avant** la première écriture ;
- 2 : état durable de la restauration (`state/restauration.en-cours`) ; `reopen.sh`, `deploy.sh` et `backup.sh` refusent d'agir tant qu'elle n'est pas vérifiée ; `restore.sh --annuler` ;
- 3 : la réouverture n'est annoncée qu'après retrait constaté du marqueur ;
- 4 : contrôle des déclencheurs d'audit avec le compte propriétaire (`health:check --audit-obligatoire`) avant toute réouverture ;
- 5 : verrou vérifié par le descripteur hérité, plus aucune variable ; `--sous-operation` exige le site fermé et les services arrêtés ; site fermé avec services actifs : capture étiquetée comme telle ;
- 6 : **ouvert**, dépend du responsable (isolation du port 8080, contrôle au § 4 du guide). Le domaine reste fermé tant qu'il manque.
- Trouvé pendant les essais : une fenêtre fermée ou un VPN coupé laissait le site fermé. Les opérations se terminent maintenant seules, leur sortie gardée dans `state/sortie.log`.

Essais (données fictives, installation neuve) : 34 contrôles réussis sur installation neuve — opérations simultanées et `--sous-operation` seule refusées ; marqueur impossible à retirer : code d'erreur, site fermé ; restauration correcte malgré des variables fausses dans la session ; MySQL sur un autre volume : arrêt avant écriture ; Ctrl+C : retour automatique ; arrêt brutal : les trois scripts refusent, puis `--annuler` ; déclencheur d'audit supprimé : aucune réouverture jusqu'à la restauration ; mise à jour ratée puis corrigée. À part : VPN coupé et fenêtre fermée (sauvegarde et restauration terminées seules), restauration isolée sans le dossier d'origine (23 s ; sans CV dans ce jeu, la relecture d'un CV restauré ayant été vérifiée à la série précédente). `tests/Feature/Deployment` : **11 réussis** ; PHPStan et Pint sans erreur.

**Installation de la recette (21/12)** : version `e28a306f1640` (`main`, CI et E2E réussis) installée sur le serveur avec l'accord du responsable (rapporté par l'utilisateur) ; Docker depuis le dépôt officiel, aucun autre paquet modifié ; disque système agrandi de 10 Go. 14 comptes de recette créés pour le 22/12, connexions vérifiées. Services déjà présents sur la machine non touchés. Restent : tunnel et domaine (responsable), isolation du port 8080, compte d'envoi des mails.

**Accès interne temporaire** (`deploy/acces-interne.sh`, demande de l'utilisateur) : recette joignable sur les ports 80 et 443 par l'adresse interne, certificat auto-signé, refusé pour la production. Essais sur le PC puis sur le serveur : écran et connexion en HTTP et HTTPS, autre nom refusé, pas de HSTS, sauvegarde possible pendant l'ouverture (vérifiée en HTTP), retour automatique si l'ouverture échoue, configuration identique après fermeture. **À fermer avant la bascule du 24/12.** Pas de revue Codex de ce script.

## 2026-12-21 — T-66 (JD-53) : conventions de partenariat

Branche `feature/T-66-conventions` (base `develop`, `fcd431e`). Fiche et plan court validés ; écran construit d'après l'aperçu fourni par l'utilisateur. Décision du 21/12 : la **Direction** ajoute, corrige et supprime comme la CME.

- Serveur : table `partnership_agreements` (une convention par entreprise et par événement, index unique), permission `conventions.manage`, `GET/POST/PATCH/DELETE /api/v1/conventions`. Événement courant et non archivé seulement, relu sous verrou ; entreprise participante à l'ajout ; date non future à l'heure du Maroc ; correction ou suppression faite sur un affichage périmé refusée (409). Audit sans le texte de la remarque. Un événement qui a des conventions ne peut plus être supprimé (409, sinon erreur serveur).
- Écran `/conventions` : liste et formulaire côte à côte sur ordinateur, formulaire par-dessus la liste sous 1 024 px ; avancement, recherche par nom, entreprise déjà signée → « Modifier la convention », conflit → version actuelle montrée et saisie gardée, suppression confirmée avec le nom.
- `deploy/deploy.sh` : droits des rôles rejoués après les migrations. **Sans cela, l'écran serait resté interdit à tous sur le serveur** (seules les migrations étaient lancées).

Vérifications (données fictives) :
- Backend : 305 tests des conventions, des droits et des événements réussis (hors groupe « lent »), plus 2 tests d'enregistrements simultanés sur deux connexions MySQL ; PHPStan et Pint sans erreur.
- Écran : 556 tests réussis (31 fichiers, dont 22 pour les conventions) ; lint, types et compilation sans erreur.
- Mutations : 25 sur 25 détectées (12 serveur, 13 écran). Deux ne l'étaient pas au premier passage (double envoi, révision relue après un conflit) : tests renforcés.
- Navigateur (Chromium, faux serveur) à 375, 820 et 1 280 px : aucun débordement, aucune erreur en console, commandes d'au moins 40 px.
- Mise à jour sur le serveur simulé : version en service `e28a306f1640` → version de travail ; droit absent avant, accordé aux trois rôles après, refusé à l'entreprise et à l'apprenant ; 14 comptes et un libellé corrigé conservés. Panne simulée pendant les droits : site laissé fermé, puis relance réussie.

À savoir : le Maroc est repassé à l'heure GMT le 20/09/2026. Le serveur et les images le savent (données de fuseaux 2026.6) ; un téléphone jamais mis à jour pourrait afficher les heures avec une heure de plus. Aucune règle n'en dépend : le jour est calculé par le serveur.

**Revue Codex du code (21/12), la seule prévue** — `docs/reviews/REVIEW-T-66-conventions.md` : « À reprendre », 4 majeurs, 2 mineurs, 1 suggestion, tous dans l'écran ou les tests ; droits, base, verrous et mise à jour validés. Chaque défaut a d'abord été reproduit par un test, puis corrigé (vérification par l'auteur, sans contre-revue) :
- 1 : une réponse tardive n'entre plus dans la liste d'un autre événement et ne remplace plus une version plus récente ; le message nomme l'événement concerné ;
- 2 : quand l'événement affiché change, la saisie est mise de côté, lisible, et revient dans le formulaire si son événement redevient courant ;
- 3 : la recréation d'une convention supprimée ne remplace plus l'ajout commencé ; « Modifier la convention » montre la convention enregistrée et la saisie, et exige un choix avant l'envoi ;
- 4 : un ajout déjà enregistré dont la réponse s'est perdue est reconnu ; la remarque n'est plus jamais ajoutée à la suite de l'autre ;
- 5 : sans relecture possible, le motif du refus et « Actualiser la liste » restent dans le formulaire ;
- 6 : reporté en **E-22** (accord de l'utilisateur) ;
- 7 : rôle seul et permission seule refusés sur les quatre routes ; ajout pendant la désignation d'un autre événement et pendant le retrait de l'entreprise.
- Trouvés en corrigeant : refus « opération en cours » présenté comme une modification par quelqu'un d'autre ; coupure du réseau annoncée dans le formulaire du nouvel événement ; saisie retouchée après un refus.

Vérifications après corrections (données fictives) :
- Suite backend complète : 1 050 tests réussis (6 950 assertions, 29 min), groupe « lent » compris ; PHPStan et Pint sans erreur.
- Écran : 569 tests réussis (31 fichiers, dont 35 pour les conventions) ; lint, types et compilation sans erreur.
- 19 nouvelles mutations, toutes détectées (3 serveur, 16 écran).
- Navigateur (Chromium, faux serveur) à 375, 820 et 1 280 px : choix entre saisie et convention enregistrée, saisie mise de côté ; aucun débordement.
- E2E (parcours de l'entreprise à 375 px, environnement isolé) : réussi. Il ne passe pas par l'écran des conventions.

Pas encore fait : installation sur le serveur.

## 2026-12-21 — T-51 (JD-37) : test de charge du jour J

Branche `feature/T-51-charge` (base `develop`, `a9ba347`). Fiche validée (40 entreprises simulées, à confirmer). Données **fictives** seulement.

- Outil `loadtest/` sans nouvelle dépendance : `donnees.php` crée les données (refuse hors recette, sur une base non vide ou avec un mot de passe court) ; `charge.mjs` (Node) joue les scénarios ; `serveur.sh` installe, lance et supprime le serveur simulé ; `compteurs.php` force les écritures simultanées dans les compteurs de limites. Les résultats bruts (`loadtest/resultats/`) restent hors dépôt.
- Serveur simulé sur le PC : images et réglages de production (php-fpm 8 processus, mémoires limitées), bridé à **6 processeurs** comme le vrai serveur ; 224 apprenants avec CV de 1 Mo, 40 entreprises (2 téléphones chacune), 7 CME, 1 administrateur, 1 Direction ; environ 1 500 passages au départ. Processeur, disque et réseau différents du vrai serveur.
- Scénarios : **A** arrivée de 313 personnes en 3 min, en 1 min depuis une seule adresse IP, en 1 min depuis une adresse par personne ; **B** journée de 5 min, environ 5 fois le rythme réel ; **C** pointe : les 80 téléphones d'entreprise démarrent un entretien en 30 s. 22 essais en tout, chacun au moins deux fois.

**Défaut trouvé et corrigé** : un interblocage MySQL (erreur 1213) dans la table `cache`, entre deux compteurs de limites écrits en même temps, faisait échouer une connexion (erreur 500) environ une fois sur 6 500. `App\Support\Cache\RetryingDatabaseStore` rejoue l'écriture jusqu'à 5 fois, seulement pour l'erreur 1213 et hors transaction ; branché dès la création du cache (une première version, branchée trop tard, restait sans effet). Écritures forcées en parallèle : **73 erreurs sur 8 400 avant, 0 sur 9 700 après**. Après correction : 0 erreur dans les essais de charge et aucune trace d'interblocage dans le journal.

Résultats (95 % des requêtes, réglages actuels) :

| Seuil | Résultat |
|---|---|
| Enregistrer un passage ou une évaluation ≤ 500 ms (CDC EXI-PERF-01) | **Tenu** en journée : 0,14 à 0,41 s. **Non tenu de peu** dans la pointe, 2 essais sur 5 : 0,51 et 0,52 s (autres : 0,22 à 0,46 s). |
| Statistiques ≤ 2 s (CDC EXI-PERF-02, ~5 000 passages) | Tenu en journée sauf un essai (2,6 s pendant un gel). **Non tenu** pendant l'arrivée en 1 min depuis une seule adresse : 1,1 à 3,4 s. |
| CV ≤ 2 s (proposé) | Tenu : 0,24 à 0,53 s. |
| Listes et pages ≤ 1 s (proposé) | Tenu en pointe (0,55 s au plus) et en journée (0,93 s au plus), sauf pendant un gel : suivi 2,9 s, conventions 2,3 s, recherche 2,0 s. **Non tenu** pendant l'arrivée en 1 min depuis une seule adresse : « Ma journée » 1,9 à 3,3 s. |
| Connexion ≤ 3 s (proposé) | Tenu en 3 min (0,55 s) et avec une adresse par personne (0,6 s). **Non tenu** en 1 min depuis une seule adresse : 2,7 à 5,8 s (3 essais sur 5). |
| Aucune erreur serveur | Tenu après la correction de l'interblocage. |
| Aucun passage perdu ou en double | Tenu : chaque passage envoyé est en base avec son évaluation (5 053 à la fin) ; environ 350 doubles envois, aucun doublon. |

- **Une seule adresse IP pour toute l'école** (limite CDC de 100 connexions par minute) : arrivée en 3 min, environ 25 personnes sur 313 attendent, au plus 10 s ; arrivée en 1 min, environ 210 attendent, entrée médiane entre 26 et 33 s, dernière entrée vers 2 min 40. Avec une adresse par personne, personne n'attend (0,8 s au plus).
- **Gels de 2 à 3 s** : 4 fois en 22 essais, avec chacun des réglages essayés ; pendant un gel, chaque requête consomme 4 à 10 fois plus de processeur pour le même travail. Cause probable : concurrence sur le PC (non prouvée). À revoir lors du passage sur le vrai serveur.
- Réglage PHP : 12 processus fixes au lieu de 8 variables n'apportent pas de gain net ; **aucun changement proposé**.
- Export Excel : 1,4 à 5,9 s (12 s pendant un gel), loin des 60 s.

**Recommandation pour le matin de l'événement** : étaler les connexions. Demander aux apprenants de se connecter dès leur arrivée, sur 15 à 30 minutes, et aux entreprises à l'installation de leur stand ; vérifier avec le service informatique si le Wi-Fi sort par une seule adresse. Une connexion la veille au soir ne suffit pas : la session s'arrête 12 h après la connexion, même active. La limite du CDC reste inchangée sauf décision.

Vérifications :
- Cache : 6 tests réussis (jeu rejoué et compté une fois, abandon après 5 essais, 1205 et transaction jamais rejoués, connexion réussie malgré un interblocage, branchement dès le démarrage) ; PHPStan et Pint sans erreur.
- Suite backend complète : 1 056 tests réussis (6 977 assertions, 34 min), groupe « lent » compris.
- Serveur simulé et données fictives supprimés.

Pas encore fait : passage court sur le vrai serveur, avec ses propres données fictives (accord séparé, après la mise à jour du serveur).

## 2026-12-22 — T-41 (JD-33) : notifications internes

Branche `feature/T-41-notifications` (base `develop`, `80b9e23`). Fiche et écrans validés le 22/12 ; plan `PLAN-T-41.md` v1.3. Aucune dépendance nouvelle. **Tous les contrôles sont passés ; PR vers `develop` le 22/12.**

- **Serveur** : tables `notification_messages` (un envoi) et `notifications` (une ligne par destinataire) ; huit routes sous `/api/v1/notifications` ; message, destinataires et trace enregistrés dans la même transaction, directement à l'envoi (voir « Après la revue Codex »).
- **Droits** : tous reçoivent ; administrateur et CME envoient à un rôle, à tous, aux participants ou aux apprenants inscrits à l'événement courant ; l'entreprise n'écrit qu'à l'équipe CME ; Direction et apprenant n'envoient rien. L'expéditeur affiché n'est jamais le nom d'une personne.
- **Envoi unique** : un même formulaire envoyé deux fois (double clic, réponse perdue, requêtes simultanées) ne crée qu'un message. Aucune limite d'envoi.
- **Journal d'audit** : nouvelle catégorie « Notifications » ; type, cible et nombre de destinataires, sans titre ni message.
- **Écrans** : cloche avec le nombre de non lues pour les cinq rôles, relue toutes les 60 s et mise en attente pendant une saisie ; page « Notifications » ; formulaire avec confirmation et brouillon gardé ; onglet « Envoyées » pour l'administrateur et la CME.

Vérifications avant la revue (première version, envoi en arrière-plan) :
- Serveur : tests des notifications réussis (21, dont un envoi simultané sur deux connexions MySQL) ; `Authorization` et `Audit` réussis, après mise à jour du nombre de catégories du journal (10 → 11) ; PHPStan et Pint sans erreur. **Suite complète pas encore relancée.**
- Frontend : 593 tests réussis (24 pour les notifications), lint, types et build. Un test du CV adapté : la cloche programme elle aussi une minuterie de 60 s.
- Mutations : 17 serveur et 11 écran, toutes détectées.
- Navigateur (environnement isolé, données fictives) à 375, 820 et 1 280 px : message reçu sans recharger la page, lecture, envoi par l'administrateur et par l'entreprise, cible interdite refusée (403), entretien en cours ; aucun débordement. Défaut trouvé et corrigé : « Tout marquer comme lu » restait affiché quand tout était lu.
- Charge (serveur simulé de T-51, 313 personnes ; journées de 150 s au lieu de 300) : 0 erreur ; cloche en journée, 95 % des lectures sous **0,11 s** ; annonce à 272 comptes remise en 2 à 3 s, une seule fois par compte malgré un double envoi ; 631 passages, aucun perdu ni en double. Enregistrer une évaluation : 0,13 à 0,14 s en journée ; dans la pointe, 0,12 s et **0,54 s** (seuil 0,5 s non tenu de peu dans 1 essai sur 2, comme en T-51).
- Arrivée en 1 min depuis une seule adresse (un seul essai) : « Ma journée » 4,3 s, statistiques 5,1 s, connexion 4,9 s, un peu plus que le maximum de T-51 pour les deux premières (3,3 et 3,4 s). La cloche ajoute une requête par arrivée ; un essai ne suffit pas à dire si l'écart vient d'elle. La recommandation d'étaler les connexions reste valable.
- Limite de la mesure : pendant la pointe de 30 s, la cloche n'est relue que par l'équipe.

**Après la revue Codex (22/12)** : 8 constats corrigés ; la contre-revue en a jugé 3 partiels (2, 3 et 8), complétés plus bas.

| Constat | Correction |
|---|---|
| 1. Une personne ajoutée après l'envoi pouvait recevoir le message | **Distribution directe** (accord de l'utilisateur, DECISIONS 22/12, écart avec RG-NOT-01) : la liste est celle du moment de l'envoi. `DeliverNotification` supprimé |
| 2. Un brouillon pouvait partir vers une autre édition | Le brouillon garde son événement, affiché à la confirmation ; s'il a changé, la cible est à choisir de nouveau |
| 3. Réponse perdue parfois sans issue | Même envoi repris après fermeture de la fenêtre, sans recompter ; `event_id` sans clé étrangère, donc renvoi reconnu après suppression de l'événement |
| 4. « Message envoyé » affiché avant la remise | Distribution directe : tout ou rien ; le nombre affiché est celui enregistré par le serveur |
| 5. Une liste lente effaçait un nombre plus récent | La cloche a sa propre lecture, relancée après la liste |
| 6. Focus clavier perdu | Rendu à la carte, au titre, au premier message ajouté ou au choix des destinataires ; jamais repris à un utilisateur qui est ailleurs |
| 7. Tests de mise en file insuffisants | Plus de file ; test d'une panne pendant l'envoi (rien n'est enregistré, le même formulaire repart) |
| 8. Test de charge trop indulgent | Réponses, nombre et cloche de chaque compte vérifiés, tout écart compte comme une erreur ; cloches de tous pendant la pointe |

Vérifications après corrections :
- Serveur : notifications (22), `Authorization` et `Audit` : **224 tests réussis** ; PHPStan et Pint sans erreur. **Suite complète pas encore relancée.**
- Frontend : **599 tests réussis** (30 pour les notifications), lint, types et build.
- Mutations : 9 serveur et 16 écran. Deux survivaient d'abord ; tests complétés, toutes détectées.
- Navigateur (environnement isolé, données fictives) à 375, 820 et 1 280 px : même parcours, plus une réponse perdue reprise après fermeture (un seul message) et le marquage au clavier.
- Charge (serveur simulé, 313 personnes, journées de 120 s) : 4 essais, 0 erreur ; les deux annonces reçues une seule fois par chacun des 272 comptes, vérifiés un par un ; 510 passages, aucun perdu ni en double. Cloche : 0,08 à 0,12 s en journée, 0,10 à 0,18 s dans la pointe. Enregistrer une évaluation : 0,10 s en journée, 0,10 à 0,16 s dans la pointe (seuil 0,5 s tenu).
- Arrivée en 1 min depuis une seule adresse (2 essais) : « Ma journée » 2,0 et 2,8 s, connexion 2,9 et 4,3 s : dans les valeurs de T-51. Les 4,3 s du premier essai ne se sont pas reproduites.

**Après la contre-revue Codex n° 1 (22/12)** : 5 constats, tous corrigés.

| Constat | Correction |
|---|---|
| N1. Un message pouvait partir vers un événement qui cesse d'être courant pendant l'envoi | L'événement est verrouillé en lecture jusqu'à l'enregistrement des destinataires, comme pour un passage |
| N2. Après une réponse perdue et un brouillon modifié, la confirmation pouvait nommer la mauvaise édition | L'envoi en attente garde son propre événement ; bouton « Reprendre cet envoi » dans le formulaire ; la version modifiée est gardée |
| N3. Deux envois simultanés : « Tout marquer comme lu » pouvait toucher un message jamais affiché | Envois l'un après l'autre (table `notification_send_locks`, une ligne) : les numéros deviennent visibles dans l'ordre |
| N4. Fenêtre de reprise ouverte sans focus | Focus sur le titre |
| N5. Test de charge : une annonce en double pouvait passer | Titre unique par annonce ; exactement une fois dans la liste de chaque compte, jamais chez l'expéditeur ; réponse invalide comptée comme une erreur ; cloche de tous lue pendant la pointe |

Trouvé en plus, hors revue : deux demandes identiques, puis l'événement retiré entre les deux. La seconde répondait « événement changé » alors que le message était parti. L'envoi déjà enregistré est maintenant cherché après le verrou et avant les contrôles.

Vérifications :
- Serveur : notifications (26, dont 5 sur deux connexions MySQL), `Authorization`, `Audit` et `Events` : **361 tests réussis** ; PHPStan et Pint sans erreur. **Suite complète pas encore relancée.**
- Frontend : **600 tests réussis** (31 pour les notifications), lint, types et build.
- Mutations : 6 serveur et 9 écran, toutes détectées.
- Navigateur (environnement isolé, données fictives) : même parcours, plus la reprise au clavier et le brouillon modifié à 375 et 1 280 px.
- Charge (serveur simulé, 313 personnes, 2 journées de 120 s) : 0 erreur ; 9 annonces à tous par essai, dont **8 au même instant** pendant la pointe ; 18 messages et 4 896 lignes, une seule fois chez chacun des 272 destinataires ; 514 passages, aucun perdu ni en double. Un envoi seul : 0,1 s ; huit à la fois : 0,7 et 1,5 s au plus. Enregistrer une évaluation : 0,09 et 0,11 s en journée, 0,17 et 0,36 s dans la pointe avec ces huit annonces (seuil 0,5 s tenu).
- Limite : l'arrivée en 1 min n'a pas été remesurée après ces dernières corrections, qui ne touchent que l'envoi.

**Après la contre-revue Codex n° 2, la dernière (22/12)** : N1 à N4 confirmés corrigés ; 4 nouveaux constats. C1 à C3 corrigés, C4 reporté (**E-23**).

| Constat | Correction |
|---|---|
| C1. Version modifiée refusée pour son texte : « Reprendre cet envoi » disparaissait | L'envoi sans réponse n'est oublié que si le serveur prouve son absence (événement changé, ou aucun destinataire) |
| C2. Le test de charge ne voyait pas une annonce en trop | Tous les nouveaux messages de chaque compte et de la liste « Envoyées » sont comparés à ceux de l'essai, sur toutes les pages |
| C3. Reprise refusée : la cible choisie pour le nouvel événement était effacée | Le code qui effaçait la cible est retiré : l'écran repère déjà un événement périmé |
| C4. Court blocage mutuel avec la désactivation d'un administrateur | Reporté : E-23. Laravel relance, rien n'est perdu |

Vérifications :
- **Suite backend complète : 1 082 tests réussis**, en trois parties simultanées (550, 306 et 226), chacune avec sa base et son dossier de fichiers ; 24 min au lieu de 34.
- Frontend : **602 tests réussis** (33 pour les notifications), lint, types et build. PHPStan et Pint sans erreur.
- Mutations : verrou limité à l'expéditeur, verrou absent, oubli à tort de l'envoi sans réponse : toutes détectées. Une seule survivait ; elle a montré que le code de C3 était inutile.
- Charge (serveur simulé, 2 journées de 120 s) : journée normale, 0 erreur ; journée avec **un message ajouté exprès**, repéré (1 compte incorrect, 1 erreur). Évaluation enregistrée en 0,14 à 0,21 s en journée, 0,15 à 0,31 s dans la pointe (95 % des cas, seuil 0,5 s tenu).
- **E2E réussi** (parcours entreprise sur téléphone) ; parcours navigateur des notifications refait après les dernières corrections : réussi. C1 et C3 sont couverts par les tests de l'écran.

Après la fusion : **la migration a changé après un premier passage sur la base locale** : annuler puis relancer cette seule migration (les messages d'essai sont effacés). Temps réel (Reverb) en T-41b ; rappels J+7, J+30 et J+90 en T-42.

## 2026-12-22 — T-67 (JD-54) : écran d'évaluation allégé

Branche `feature/T-67-evaluation` (base `develop`, `96544d4`). Fiche, texte de DECISIONS et aperçu validés le 22/12. Aucune dépendance nouvelle. **Les deux contre-revues Codex sont faites. Suite backend et E2E complets réussis. Reste à faire : essai du clavier sur un vrai téléphone.**

- **Écran d'entretien** : décision, opportunité, commentaire et « Je souhaite revoir cet apprenant » visibles ; appréciation et points cités repliés dans « Plus de détails » (nombre de choix faits, ouverture automatique si le serveur refuse un choix, consultable après le jour J). La décision reste visible pendant le défilement. « Annuler ce passage » est dans le menu « … », toujours avec confirmation.
- **Libellés** : « Adéquat / Non adéquat » partout (écrans, statistiques, exports, messages). Valeurs de la base, de l'API et des adresses inchangées (`retenu`, `non_retenu`, `retenus`) ; aucun calcul changé. Les autres écrans gardent le titre « Suite envisagée » ou « Choix du jour J ».
- **Recruteur** : nom, fonction, e-mail et téléphone facultatifs, au moins un exigé (écran et serveur). Sans nom : e-mail, puis téléphone, puis fonction. Doublon : même e-mail ; sans e-mail, quatre informations identiques. Sans e-mail ni téléphone, le suivi montre aussi le contact de l'entreprise.
- **Migration** `2026_12_22_200000_make_recruiter_details_optional`, à lancer sur la base locale.

Vérifications :

- Backend, tests ciblés : dossiers Evaluations et Companies (165 tests) ; exports, suivi, « Mes passages » et une partie des statistiques passés plus tôt dans la journée. **Suite complète non relancée.** PHPStan : 0 erreur ; Pint : conforme.
- Migration essayée sur une base temporaire : aller, retour avec un recruteur sans nom ni e-mail, aller.
- Frontend : lint, types, build et 618 tests.
- Mutations : 15 sur 15 détectées, après l'ajout d'un test (recruteur avec e-mail repris à tort pour un ajout sans e-mail).
- Navigateur (environnement isolé, données fictives), à 375, 820, 1 024 et 1 280 px : décision visible en bas de page, menu jamais coupé, aucun débordement ; au clavier (820 px et plus), champ actif jamais caché. Corrigé pendant ce contrôle : champ actif sous les parties fixes ; barre « Terminer » qui recouvrait le menu de gauche sur tablette ; « Confirmer l'annulation » qui débordait sur téléphone ; « Ajouter un recruteur » affiché en lecture seule.
- `e2e/parcours-entreprise.spec.ts` adapté (détails, menu), **pas encore lancé**.

### 2026-12-23 — T-67 : corrections après la revue du code

`docs/reviews/REVIEW-T-67-evaluation.md` : 10 constats, tous confirmés. **1 à 8 corrigés** ; 9 et 10, rares et sans impact, notés **E-24** et **E-25**.

1. **Annulation incertaine et relecture en échec** : la grille est masquée, plus jamais démontée. La saisie en attente reste, repart au retour du serveur, et « Réessayer » reprend l'état relu. Une sauvegarde acceptée ramène aussi l'écran.
2. **Refus du serveur** : chaque nouveau refus rouvre « Plus de détails », même si un autre est déjà affiché. Rappel « Non enregistré : … » dans le bloc « Décision », avec « Voir » qui mène au champ. L'indicateur dit « Choix refusé » au lieu de « Enregistré automatiquement ». Le focus d'une saisie en cours ne bouge pas.
3. **Migration** : au nouvel aller, les textes vides laissés par le retour en arrière redeviennent absents.
4. **Libellé long d'un recruteur** : coupé à la ligne.
5. **Clavier du téléphone** : le champ actif est ramené sous la décision ; sur un écran très bas, la barre d'actions reprend sa place dans la page. **À confirmer sur un vrai téléphone.**
6. **Choix proposés non chargés** : message et « Recharger les choix », plus jamais « Aucune valeur proposée ». Trouvé en plus : un choix déjà fait n'est plus dit « désactivée » tant que la liste n'est pas lue.
7. **Export du suivi et journal des ajouts** : même nom de remplacement qu'à l'écran.
8. **Textes** : « Le passage sera annulé définitivement et ne comptera plus dans les statistiques. » ; « l'événement » au lieu de « la session ».

Tests renforcés comme demandé par la revue : deux refus successifs, présence du groupe d'opportunités, niveau relu après rechargement (E2E), ajouts simultanés sans e-mail.

Vérifications :

- Frontend : lint, types et 625 tests passés ; build réussi.
- Backend, tests ciblés : 15 passés (recruteurs, migration, concurrence, export du suivi). PHPStan : 0 erreur ; Pint : conforme. **Suite complète non relancée.**
- Mutations : 12 détectées sur 13 (3 serveur, 9 écran). La treizième survit car le retour de l'écran après une sauvegarde acceptée est protégé deux fois.
- Navigateur (environnement isolé, données fictives) : refus, « Voir », clavier simulé (hauteur 382 px), annulation incertaine et retour du commentaire à 375 px ; choix non chargés et e-mail très long à 375, 820 et 1 280 px. Aucun débordement, aucun champ caché. **E2E complet non lancé.**

### 2026-12-23 — T-67 : corrections après la contre-revue n° 1

`docs/reviews/CONTRE-REVUE-T-67-evaluation.md` : constats 3, 4, 7 et 8 de la revue confirmés corrigés ; 5 nouveaux constats, tous confirmés. **1 à 4 corrigés**, 5 noté **E-26**. Écran seulement, aucun changement côté serveur.

1. **Annulation incertaine** (défaut venu de la correction du même jour) : seule une lecture réussie du passage rend l'écran. Une sauvegarde acceptée, tardive ou rejouée, relance cette lecture.
2. **Clavier du téléphone** : sur un écran de moins de 500 px de haut pendant une frappe, la barre de navigation du bas est masquée et les onglets « CV / Évaluation » ne sont plus fixes. La décision reste visible. Le champ est aussi replacé quand un message s'ajoute sous la décision.
3. **Recruteur refusé, demande coupée ailleurs** : la raison du refus reste affichée et « Voir » mène à l'interrupteur. Toucher l'interrupteur lève ce refus.
4. **Relecture des choix en échec** : « Les choix proposés ne sont peut-être plus à jour. » avec « Recharger les choix ». Les choix déjà chargés restent utilisables.

Vérifications :

- Frontend : lint, types, build et 629 tests passés.
- Mutations sur ces corrections : 8 sur 8 détectées, après avoir renforcé un test (refus levé par l'interrupteur, sans dernier recruteur).
- Navigateur (environnement isolé, données fictives, 375 px, hauteur 382 px) : bandeau de resynchronisation et rappel d'un refus affichés ensemble, avant et pendant la frappe ; commentaire et décision entièrement visibles.
- **Non faits : clavier d'un vrai téléphone, suite backend complète, E2E complet.**

### 2026-12-23 — T-67 : corrections après la contre-revue n° 2 (la dernière)

`docs/reviews/CONTRE-REVUE-2-T-67-evaluation.md` : 5 constats, tous confirmés. **1, 2 et 5 corrigés** ; 3 et 4, rares et sans impact, notés **E-27** et **E-28**. Écran seulement.

1. **Décision confirmée perdue à la réouverture** : si une sauvegarde est confirmée pendant une lecture du passage, les rubriques qu'elle a changées sont gardées ; le reste (statut, changements d'une autre session) vient de la lecture (`keepConfirmed`).
2. **Champ caché par le clavier** : le clavier d'un téléphone réduit seulement la surface visible, pas la fenêtre ; la règle précédente, fondée sur la hauteur de la fenêtre, ne se déclenchait donc pas. `useKeyboardArea` mesure la surface visible, y garde la décision, et replace le champ au focus, avec Tab et quand un message s'ajoute. Champs de texte à 16 px sur écran tactile, pour éviter le zoom automatique de l'iPhone.
3. **Navigation d'une petite fenêtre d'ordinateur** (constat 5) : elle ne se masque que si la place manque vraiment pour le champ.

Vérifications :

- Frontend : lint, types, build et 630 tests passés.
- Mutations sur le constat 1 : 2 sur 2 détectées.
- Navigateur (environnement isolé, données fictives) : surface visible réduite sans toucher à la fenêtre, à 375 px (quatre décalages, deux messages affichés, Tab, trois champs du formulaire recruteur) et sur tablette ; fenêtres d'ordinateur de 720 × 382, 375 × 382 et 1 280 × 720. Aucun champ caché, aucun saut sur grand écran. Contrôles généraux de T-67 relancés, sans défaut. `useKeyboardArea` n'est couvert que par ces contrôles, pas par un test automatique du dépôt.
- Suite backend complète : **1 087 tests réussis sur 1 087** (7 283 assertions), en trois parties parallèles.
- E2E complet (`npm run e2e`) : réussi, avec le niveau relu après rechargement.
- **Non fait : clavier d'un vrai téléphone.**

### 2026-12-23 — Sécurité : OpenSpout 5.16.1

Contrôle `composer audit` de la PR de T-67 en échec : faille publiée le jour même (GHSA-84qc-g7hh-cwgg, gravité haute, mémoire épuisée par un fichier XLSX ou ODS piégé). Correction disponible seulement en 5.16 : contrainte `~5.15.3` → `~5.16.1`, version installée 5.16.1. Chez nous, seule la lecture du fichier des apprenants, réservée au personnel autorisé, passe par ce lecteur. **À livrer avec la prochaine mise à jour du serveur.**

## 2026-12-23 — T-42 (JD-34) : alertes et rappels de suivi

Branche `feature/T-42-alertes`, base `develop` (`bbb5a51`). Code écrit, **revue Codex à faire**, rien de commité.

**Serveur**
- Migration `2026_12_23_100000` : `alert_settings`, `alert_checks` (un créneau par événement, clé unique) ; `notification_messages` gagne la page à ouvrir et la liste visée.
- Six listes calculées sur les mêmes bases que « Statistiques » ; le nombre et les lignes partent de la même condition. Filtres campus et filière à plusieurs valeurs, comme « Statistiques ».
- `alerts:check`, toutes les cinq minutes : créneau réservé dans la transaction de l'envoi, à l'heure du Maroc. Un changement d'horaire ne rattrape pas un créneau déjà commencé.
- `follow-ups:reminders` notifie maintenant l'équipe CME. Aucun compte CME actif : rien n'est classé, nouvel essai le lendemain.
- Droits `alerts.notify` (administrateur, CME) et `alerts.settings` (administrateur). Réglages inscrits au journal d'audit.

**Écrans**
- Bloc « À surveiller » du tableau de bord, page « Alertes » (liste et filtres dans l'adresse), réglages, « Vérifier et prévenir l'équipe », « Écrire à ces apprenants », bouton dans les notifications.
- Bloc et page relus seuls toutes les 60 s, sans recharger ; pas de relecture pendant une saisie.

**Vérifications**
- Backend, tests ciblés (alertes, notifications, rappels, droits) : 256 passés. PHPStan : 0 erreur ; Pint : conforme. **Suite complète non relancée.**
- Frontend : lint, types, build et 660 tests passés.
- Défauts volontaires : 22 détectés sur 24 côté serveur ; les deux autres (liste d'évaluation, cible « équipe ») sont refusés deux fois, par la validation et par le service. Côté écran, 19 sur 19, après avoir renforcé deux tests.
- Navigateur (environnement isolé, données fictives) à 375, 820 et 1 280 px : envoi automatique unique, réponse perdue puis même envoi repris, refus des réglages, Direction en lecture seule, nombre mis à jour sans recharger, écran de la veille. Aucun débordement. **E2E complet non lancé.**

**À faire sur une base existante** : `php artisan migrate`, puis `php artisan db:seed --class=RolesAndPermissionsSeeder`. Seuils à montrer à la CME. Les filtres « Campus » et « Filière », repris de « Statistiques », font 36 px de haut (sous les 44 px visés), comme sur les autres pages.

### 2026-12-23 — T-42 : corrections après la revue de code

`docs/reviews/REVIEW-T-42-alertes.md` : 7 constats, tous confirmés et **corrigés**.

1. **Réponse perdue puis page rechargée** : l'envoi est gardé dans l'onglet (`sessionStorage`, par compte) avant la demande. La page propose « Reprendre cet envoi », sans nouvel aperçu et même hors du jour J. Aucun nouvel envoi n'est proposé entre-temps. Pour une reprise, seul un refus `409` efface l'envoi gardé.
2. **Retour de migration** : refusé, sans rien modifier, dès qu'un message T-42 existe. Avant tout envoi, il reste possible.
3. **Accès aux alertes retiré** : le comptage et l'envoi vers une liste d'alerte exigent aussi `dashboard.global`. Les autres cibles ne changent pas.
4. **Seuil ou événement changé après l'aperçu** : l'aperçu rend les deux, l'envoi les renvoie ; un écart est refusé (`alert_changed`) et les nouveaux nombres s'affichent. Un envoi déjà fait est toujours reconnu avant ces contrôles.
5. **Dernier créneau** : rattrapé 30 minutes au plus après l'heure de fin ; heure relue après l'attente du verrou.
6. **Bouton avant le premier passage** : aperçu et envoi refusés (`alert_not_started`), avec la raison.
7. **Alerte d'un autre événement** : l'événement est dans le lien ; la page signale l'écart au lieu de montrer les apprenants de l'événement courant.

Tests renforcés comme demandé : `NotificationSender` testé sans le contrôleur, ligne d'un rappel à une autre date encore présente à l'envoi, aller et retour de la migration.

Vérifications :

- Backend, tests ciblés : 270 passés (alertes, notifications, rappels, droits, concurrence, migration). PHPStan : 0 erreur ; Pint : conforme. **Suite complète non relancée.**
- Frontend : lint, types, build et 666 tests passés.
- Défauts volontaires sur ces corrections : 11 sur 11 côté serveur ; 12 sur 13 côté écran. Le dernier (clé de stockage commune à tous les comptes) a été suivi d'un test ajouté, sans relancer ce défaut.
- Navigateur (environnement isolé, données fictives, 375 et 1 280 px) : réponse perdue, rechargement, reprise (un seul message en base), seuil changé, autre événement, aucun passage commencé. **E2E complet non lancé.**

### 2026-12-23 — T-42 : corrections après la contre-revue n° 1

`docs/reviews/CONTRE-REVUE-T-42-alertes.md` : constats 2, 3, 4 et 6 de la revue confirmés corrigés ; 5 nouveaux constats, tous confirmés et **corrigés**.

1. **Stockage du navigateur refusé** : l'envoi est écrit puis relu avant la demande ; en cas d'échec, rien n'est envoyé et la raison s'affiche.
2. **Reprise pendant une panne de la page** : la fenêtre s'ouvre sans attendre la lecture des alertes.
3. **Attente du verrou de l'événement** : heure et réglages lus après les deux verrous (envois, puis événement).
4. **Ancienne alerte** : aucun nouvel envoi tant que l'événement courant n'est pas affiché, ni par le bouton, ni après une reprise refusée.
5. **Envoi gardé abîmé** : ignoré (UUID et numéros contrôlés). Corrigé tout de suite au lieu d'être reporté.

Vérifications :

- Backend, tests ciblés : 265 passés (alertes, notifications, rappels, droits, concurrence, migration). PHPStan : 0 erreur ; Pint : conforme. **Suite complète non relancée.**
- Frontend : lint, types, build et 673 tests passés.
- Défauts volontaires : 12 sur 12 détectés (3 serveur, 9 écran), dont la clé de stockage commune à tous les comptes, non détectée la fois précédente.
- Navigateur (environnement isolé, données fictives, 375 et 1 280 px) : stockage refusé, reprise pendant une panne (un seul message en base), ancienne alerte. **E2E complet non lancé.**

### 2026-12-23 — T-42 : corrections après la contre-revue n° 2 (la dernière)

`docs/reviews/CONTRE-REVUE-2-T-42-alertes.md` : 4 corrections sur 5 confirmées, 4 nouveaux constats, tous confirmés. Trois **corrigés** (écrans seulement), un **reporté** avec l'accord de l'utilisateur.

1. **Réponse de succès incomplète** : l'envoi gardé n'est effacé que si la réponse donne le nombre de personnes prévenues ; sinon la page propose de le reprendre.
2. **Page restée sur l'événement précédent** : un nouvel envoi est bloqué si l'aperçu concerne un autre événement que celui affiché ; « Actualiser » relit la page.
3. **Envoi gardé mais illisible** : effacé tout de suite, puisque rien n'est parti.
4. **Effacement refusé par le navigateur** : reporté en E-29 (aucun second message).

Vérifications :

- Frontend : lint, types, build et 678 tests passés ; 8 défauts volontaires sur 8 détectés.
- Backend : **suite complète, 1 148 tests passés sur 1 148** (3 parties en parallèle, environ 29 minutes).
- Navigateur (environnement isolé, données fictives, 375 et 1 280 px) : envoi illisible, réponse incomplète puis reprise (un seul message en base), aperçu d'un autre événement.
- **E2E : 1 parcours sur 1 passé** (entreprise le jour J, téléphone 375 px), avec la migration T-42. Il ne passe pas par l'écran « Alertes », vérifié à part au navigateur.

## 28/12/2026 — Correctif T-01 : connexion bloquée par le cookie d'un autre site (commit séparé de T-43)

- **Constat en recette** : « La page a expiré » à chaque connexion. Un autre site Laravel du même domaine parent pose `XSRF-TOKEN` pour tous les sous-domaines ; l'écran lisait ce cookie au lieu du nôtre. Reproduit au navigateur.
- **Correction** : cookie CSRF nommé `JOBDATING-XSRF` (`VerifyCsrfCookie`, `bootstrap/app.php`, `config/sanctum.php`, `frontend/src/lib/api.ts`, `loadtest/charge.mjs`). Le contrôle de Laravel et l'en-tête `X-XSRF-TOKEN` ne changent pas.
- **Tests exécutés** : 38 tests serveur de connexion (dont un nouveau, 3 fautes volontaires sur 3 détectées), 709 tests d'écran (dont un nouveau), PHPStan, Pint, types, lint ; E2E du parcours entreprise et essai avec les deux cookies ensemble. Suite serveur complète non relancée.
- **À la mise à jour** : recharger les pages déjà ouvertes (l'ancienne page lit l'ancien nom).

## 2026-12-28 — T-43 (JD-35) : régularisation d'un passage par l'administrateur

Branche `feature/T-43-regularisation`, base `develop` (`a6f5ca1`). Code écrit selon `docs/tasks/PLAN-T-43.md`, revue Codex et deux contre-revues (le maximum) faites et corrigées. E2E passé. Reste : commit et PR sur accord.

**Serveur**
- Migration `2026_12_28_100000` : `start_time_known`, `created_by_admin`, `cancelled_by_admin`, `admin_updated_at`, et une colonne de plus que le plan, `learner_changed_at` (reconnaître une page ouverte avant le changement d'apprenant).
- `PassageCorrectionService` et 7 routes `/passage-corrections` : rôle administrateur **et** permission propre à chaque action.
- Règles de la grille extraites dans une partie commune ; celles de l'entreprise ne changent pas.
- Chaque écriture envoie l'apprenant affiché (`shown_learner_id`) : refus s'il a été corrigé entre-temps.
- Heure inconnue : « heure non renseignée » dans les réponses et les exports, jamais minuit.

**Écrans**
- « Suivi des passages » : « Ajouter un passage » et « Corriger ce passage », administrateur seulement. Pages de création et de correction, fenêtre « Changer l'apprenant ».
- Entreprise : « Créé par l'administration » ou « Modifié par l'administration », et message si l'apprenant est corrigé pendant la saisie. L'apprenant ne voit jamais ces mentions.

**Vérifications**
- Backend, tests ciblés (passages, évaluations, suivi, statistiques, audit, exports, concurrence) : 244 passés. PHPStan : 0 erreur ; Pint : conforme. **Suite complète non relancée.**
- Frontend : lint, types, build et 708 tests passés. Dernière retouche d'affichage (heure coupée au téléphone) suivie des seuls 28 tests de « Mes passages ».
- Défauts volontaires côté serveur : 18 sur 18 détectés, après avoir renforcé un test (mention oubliée en marquant « évalué »). Aucun essai de ce type côté écran.
- Navigateur (environnement isolé, données fictives) à 375, 820 et 1 280 px : création, heure future refusée, heure inconnue, doublon confirmé, évaluation, changement d'apprenant, annulation, entreprise prévenue pendant sa saisie (rien d'enregistré pour le mauvais apprenant), écran de l'apprenant, refus pour la CME. Aucun débordement ; sept détails d'affichage corrigés. **E2E complet non lancé.**

**À savoir**
- Un compte d'apprenant désactivé est proposé et signalé ; un compte supprimé n'est ni proposé ni accepté (hypothèse).
- Des tests existants ont été adaptés : la grille ignore le nouveau champ technique ; les listes exactes de champs de « Mes passages » en ont deux de plus.
- **À faire sur une base existante** : `php artisan migrate`. Pas encore fait sur la base locale.

**Corrections après la revue Codex (28/12)** — constats 1 à 7 corrigés, n° 8 reporté (E-32)
- 1 : la question « Annuler ce passage ? » de l'entreprise se ferme si l'apprenant change.
- 2 : la tentative de création est gardée dans l'onglet ; après une réponse perdue et un rechargement, la même saisie ne crée pas de doublon.
- 3 et 4 : apprenant contrôlé avant de répondre à un renvoi ; réponses lues sous le verrou ; un passage réaffecté n'est jamais repris par le filet des dix secondes.
- 5 : la date du dernier changement d'apprenant est renvoyée ; une ancienne demande ne défait plus une correction plus récente.
- 6 : grille bloquée tant que le passage n'a pas pu être relu après une annulation incertaine.
- 7 : chaque bouton suit la permission de sa route ; inscrits lisibles avec « créer » ou « changer l'apprenant ».
- Test ajouté : alertes et statistiques recalculées après un changement d'apprenant et une annulation.
- Défaut créé par ces corrections, trouvé par les tests existants et corrigé : erreur 500 quand une grille entièrement vide était enregistrée.

**Vérifications après corrections**
- Backend (passages, évaluations, suivi, statistiques, alertes, exports, connexion) : 361 passés et 2 échecs au premier passage (l'erreur 500 ci-dessus, et un test à adapter). Tous les tests d'évaluation et de régularisation relancés après correction : 97 passés. PHPStan : 0 erreur ; Pint : conforme.
- Frontend : 719 tests, types, lint et build passés.
- Défauts volontaires : 8 sur 8 détectés côté serveur, 9 sur 9 côté écran.

**Corrections après la contre-revue n° 1 (28/12)** — constats 1, 2, 4 et 6 corrigés ; 3, 5, 7 et le cas « stockage refusé » du 1 reportés (E-33 à E-35)
- 1 et 2 : une tentative gardée par rencontre et par compte ; effacée seulement après une réponse complète ou un vrai refus (plus après une session finie ou trop de demandes).
- 4 : la date du changement d'apprenant avance toujours d'au moins une seconde ; un aller-retour dans la même seconde est reconnu.
- 6 : au démarrage renvoyé, première lecture simple après l'attente du passage ; page d'un passage (entreprise et administrateur) lue dans une seule transaction.

**Vérifications**
- Frontend : 724 tests, types, lint et build passés.
- Backend : régularisation (40, dont 5 à accès simultanés), passages, « Mes passages », évaluation et suivi (hors groupe lent) relancés : aucun échec. PHPStan : 0 erreur ; Pint : conforme.
- Défauts volontaires : 4 sur 4 détectés côté serveur, 5 sur 5 côté écran.

**Corrections après la contre-revue n° 2 (28/12)** — constats 1 et 3 corrigés, n° 2 reporté (E-36)
- 1 : une réponse qui arrive après avoir quitté le formulaire ne change plus de page, et n'efface que sa propre tentative.
- 3 : au démarrage, l'inscription est de nouveau contrôlée avant l'état du passage : un apprenant retiré de l'événement donne bien 404.

**Vérifications finales**
- Suite backend complète : 1 190 tests, 1 188 passés et 2 échecs dans `LearnerPassagesTest`. Ce test comparait la liste exacte des champs et ignorait `start_time_known`, prévu au plan ; test adapté, ses 6 tests rapides relancés et passés. Suite complète non relancée après cette seule retouche de test.
- Frontend : 725 tests, types, lint et build passés. PHPStan : 0 erreur ; Pint : conforme.
- Défauts volontaires : 5 sur 5 détectés.
- Navigateur (environnement isolé, données fictives) : parcours complet à 375, 820 et 1 280 px, sans débordement ni erreur. Second parcours : réponse perdue puis page rechargée (un seul passage), réponse tardive après avoir quitté le formulaire, annulation incertaine (grille bloquée puis rendue), question de l'entreprise fermée quand l'apprenant change.
- E2E du parcours entreprise sur téléphone : passé (28/12).
- Après la reprise de `develop` (cookie CSRF, carbon et commonmark) : tests de connexion et des passages, 725 tests d'écran, types, lint, build, PHPStan et Pint passés.

## 2026-12-29 — T-49 (JD-51) : erreurs connues corrigées avant le JobDating

Branche `fix/T-49-erreurs-connues` (base `develop` `4295ea8`), non commitée. Tri, fiche et plan validés le 29/12. Aucune migration, dépendance, route ni règle de droits modifiée.

**Tri de la liste** : 8 cas corrigés, 5 fermés sans code, 23 laissés (`ERREURS_A_CORRIGER.md`).

**Corrigé**
- E-30 : un seul module donne toutes les heures du Maroc ; elles restent justes sur un navigateur ancien.
- E-31 : un conteneur PHP arrêté pendant son démarrage s'arrête tout de suite.
- E-01 et E-03 : réponse tardive d'un ancien compte ignorée ; nouveau lien reçu par e-mail pris en compte sur une page déjà ouverte.
- E-16 et E-27 : ancien recruteur jamais présélectionné ; décision visible dans une fenêtre très basse et sur une tablette couchée.
- E-04 et E-06 : « Entreprises » en cartes sur téléphone ; retour et nouvel essai après une erreur de l'historique des imports.
- Hors liste, accord du 29/12 : ancien champ `opportunities` retiré de l'évaluation, comme prévu par le plan T-65. Celui de « Mes passages » reste (contrat définitif). Une grille ouverte avant T-65 est toujours refusée à l'enregistrement, avec demande de recharger la page.

**Vérifications**
- Frontend : 748 tests, types, lint et build passés.
- Backend : connexion et mots de passe, 94 tests passés ; après le retrait du champ, évaluation et passages (hors groupe lent), 122 tests passés, PHPStan et Pint conformes, 173 tests d'écran relancés.
- Défauts volontaires côté écran : 19. Deux n'étaient pas détectés (E-16) ; deux tests ajoutés, 19 sur 19 ensuite.
- Navigateur (données fictives) : « Entreprises » à 375, 820 et 1 280 px sans débordement ; grille à 375, 720, 820, 1 180 et 1 280 px, dont 1 280 × 382 ; page de correction. Clavier de tablette **simulé** : aucun essai sur une vraie tablette.
- Image de recette avec une base vide temporaire et l'option `init` : une tâche de 12 s se termine avant l'arrêt (aucune tâche perdue) ; `php-fpm` s'arrête proprement en 1 s. L'arrêt pendant le démarrage a été mesuré avec un démarrage simulé : 0,6 s au lieu de 15,7 s.
- Suite backend complète et E2E du parcours entreprise non lancés.

**Corrections après la revue Codex (29/12, 6 constats, verdict « À reprendre »)**
- 1 (E-16) : dès qu'une lecture réussie des options suit l'enregistrement du choix, quelle que soit son origine (« Recharger les choix » compris), le dernier recruteur donné par le serveur l'emporte. Options en échec ou dépassées : aucun recruteur présélectionné.
- 2 (E-03) : le succès tardif d'un ancien lien n'efface plus le formulaire ni le jeton du nouveau ; une vérification interrompue par ce changement de session est refaite.
- 3 (E-01) : une panne réseau d'une requête de l'ancienne session n'est plus une panne du compte courant.
- 4 (E-27) : décalage de la colonne retiré quand la fenêtre devient très basse pendant la saisie ; la barre d'actions, qui couvrait alors le commentaire, laisse aussi la place. Décision hors de l'écran quand il ne reste qu'environ 240 px visibles sur une tablette couchée : reportée, E-37.
- 5 (E-04) : confirmation commune aux deux onglets (`lib/InlineConfirm.tsx`) : focus sur « Annuler », rendu au bouton d'origine, puis au message du résultat. Sur une colonne, le focus entre aussi dans le formulaire ouvert.
- 6 (E-06) : « Précédent » reste disponible pendant un nouvel essai lent (`lib/HistoryStatus.tsx`, commun aux deux imports).
- Contrôles : tests ajoutés pour les constats 1, 2, 3, 5 et 6, en échec avant la correction (sauf celui de l'onglet « Participantes », ajouté après) ; constat 4 vérifié au navigateur seulement. 759 tests frontend, types, lint et build passés. 13 défauts volontaires : un n'était pas détecté (focus dans le formulaire), test resserré, 13 sur 13 ensuite. Navigateur (données fictives, clavier simulé) : toutes les tailles précédentes, fenêtre abaissée à 490 px, confirmations au clavier à 375 et 1 280 px. Aucun fichier backend modifié depuis la revue.

**Corrections après la contre-revue Codex n° 1 (29/12, 4 constats, verdict « À reprendre »)**
- 1 (E-16) : dès qu'un recruteur est confirmé (ou refusé), toute lecture des options déjà partie est abandonnée avant la relecture, même la toute première. Une réponse plus ancienne que le choix ne compte plus.
- 2 (« Entreprises ») : une réponse tardive ne ferme plus que le formulaire envoyé. Réinitialisation, création ou modification de A terminée pendant la saisie de B : le formulaire de B, sa saisie et le focus restent. La fiche de connexion s'affiche sous le formulaire, avec un nouveau message « Mot de passe de … réinitialisé ». Le cas de la création et de la modification a été trouvé en vérifiant le constat.
- 3 et 4 : reportés à la demande de l'utilisateur, E-38 et E-39. Le nouveau message règle au passage le focus après une réinitialisation sur ordinateur (constat 3, en partie).
- Contrôles : 5 tests ajoutés, dont 4 en échec avant la correction (le 5e, reclic sur « Nouvelle entreprise », ajouté après). 6 défauts volontaires, tous détectés. 764 tests frontend, types, lint et build passés. Navigateur à 375 et 1 280 px, données fictives et réponse simulée : saisie et focus gardés ; à 1 280 px, le message ajouté en haut décale le champ de 58 px, accepté. Aucun fichier backend modifié.

**Corrections après la contre-revue Codex n° 2, la dernière (30/12, 6 constats, verdict « À reprendre »)**
- 1, 2 et 5 (« Entreprises ») : une seule opération à la fois sur la page (`companies/useOneAtATime.ts`). Pendant une création, une modification, un enregistrement des profils, une réinitialisation, une désactivation ou une réactivation, les autres commandes de compte et de formulaire sont désactivées, dans les deux onglets. Les réponses ne se croisent plus, la même entreprise ne peut plus être créée deux fois de cette façon, et un refus s'affiche toujours dans le formulaire envoyé. « Réinitialisation du mot de passe de … » s'affiche pendant l'attente.
- 1 : « Nouvelle entreprise » n'efface plus la fiche de connexion affichée. Une nouvelle fiche remplace toujours la précédente ; la liste garde « Non imprimée ».
- 3 : la fiche s'affiche dès la réponse du serveur, sans attendre la liste.
- 4 et 6 : reportés, E-40 et E-41.
- Test des notifications « confirmation avec le nombre » : échec ponctuel sous charge, il vérifiait le focus trop tôt (même sujet qu'E-08) ; il attend maintenant le focus, comme le test voisin.
- Contrôles : 9 tests en échec avant la correction. 10 défauts volontaires : un n'était pas détecté (double envoi), test resserré, 10 sur 10 ensuite. 769 tests frontend, types, lint et build passés. Navigateur à 375 et 1 280 px, base de test isolée, entreprises fictives, réponses retenues : commandes désactivées puis rendues, une seule création, fiche visible avant la liste et gardée. Aucun fichier backend modifié. Suite backend complète (30/12) : 1 190 tests passés. E2E du parcours entreprise (375 px) passé.

**Sécurité : OpenSpout 5.20.2 (30/12)**. Contrôle `composer audit` de la PR en échec : deux failles publiées le 29/12 (GHSA-7g7f-p94m-g5hm et GHSA-pq3h-25qj-3r5g, gravité moyenne, mémoire épuisée par un fichier Excel piégé). Contrainte `~5.16.1` → `~5.20.2`. 116 tests d'import et d'export, PHPStan et audit passés. Chez nous, ce lecteur ne sert qu'à l'import des apprenants, réservé au personnel autorisé. **À livrer avec la prochaine mise à jour du serveur.**

## 2026-12-30 — T-69 (JD-56) : conventions, une simple case à cocher (terminée le 31/12, PR 54)

- **Demande des CME (30/12)** : une case par entreprise, rien d'autre à saisir. Fiche et décision validées par l'utilisateur, sans attendre la Direction.
- **Écran « Conventions »** : toutes les entreprises de l'événement, par ordre alphabétique. Cocher enregistre tout de suite et montre qui et quand ; décocher demande une confirmation. Total et recherche gardés. Le formulaire, les brouillons et la correction sont retirés (`AgreementForm`, `Workspace`, `KeptDrafts`, `drafts`). Une entreprise retirée de l'événement garde sa convention, avec une mention.
- **Plusieurs cases à la suite** : les envois partent l'un après l'autre et la liste est relue à la fin. En cas de refus ou de panne, la liste est relue, la case revient à son état réel et le message nomme l'entreprise.
- **Serveur** : `POST /conventions` ne demande plus que l'événement et l'entreprise ; date du jour (heure du Maroc) mise par le serveur. Déjà cochée : convention existante rendue (200), sans nouvelle ligne d'audit. Route de correction retirée. Décocher vise l'identifiant affiché, jamais une convention recochée depuis. Droits et permission inchangés.
- **Données** : aucune migration. Les dates et remarques déjà saisies restent en base, sans être affichées.
- **Contrôles** : 19 tests backend des conventions passés, dont 4 avec deux connexions simultanées ; 185 tests des droits ; Pint et PHPStan. Frontend : 758 tests, types, lint et build. Défauts volontaires : 6 sur 6 détectés côté serveur, 11 sur 12 côté écran (deux tests ajoutés pour y arriver ; le 12e est une seconde protection contre le double clic, déjà bloqué par l'affichage). Navigateur à 375, 820 et 1 280 px sur la base de test isolée, entreprises fictives : coche, attente, confirmation au clavier, panne réseau, recherche, rechargement ; aucun débordement.

**Corrections après la revue Codex (30/12, 7 constats, verdict « À reprendre »)**
- 1 : la file des envois vit hors de la page (`agreements/useTicks.ts`), pour une session. Si on quitte la page puis qu'on y revient, la case montre « Enregistrement… » et refuse un second envoi ; un refus reçu entre-temps est affiché au retour. Après un changement de compte, rien de l'ancien compte n'est affiché ni envoyé.
- 2 : non corrigé, accord de l'utilisateur, noté E-42. **À l'installation, demander de recharger la page.**
- 3 : le serveur lit l'événement, les conventions et les entreprises dans une seule vue de la base (transaction).
- 4 : sans réponse et sans relecture, le message dit « Enregistrement non confirmé ». Toute relecture du même événement règle ensuite les messages. Si une convention décochée a été recochée, l'annonce le dit. Chaque message peut être fermé, et le focus va à la case de l'entreprise.
- 5 : les refus restent visibles même sans événement.
- 6 : une recherche ferme la confirmation. Corrigé aussi pour une confirmation ouverte quand l'événement passe en lecture seule (trouvé en vérifiant le constat).
- 7 : le total suit les cases dès le clic.
- Contrôles : 13 tests ajoutés (12 à l'écran, 1 côté serveur) ; les 8 premiers de l'écran étaient en échec avant correction. Défauts volontaires : le défaut serveur est détecté ; côté écran, 18 sur 20 (4 tests ajoutés pour y arriver) ; les 2 restants ne changent rien pour l'utilisateur (seconde protection contre le double clic, message réglé aussitôt par la relecture). 770 tests frontend, 20 tests backend des conventions, types, lint, build, Pint et PHPStan passés. Navigateur à 375 et 1 280 px, base isolée et données fictives : aller-retour pendant un envoi, réponse perdue puis « Réessayer », total immédiat.

**Corrections après la contre-revue Codex n° 1 (30/12, 5 constats, verdict « À reprendre »)** — les 5 sont corrigés, à l'écran seulement
- 1 : après chaque écriture à vérifier, une lecture neuve part toujours ; celle déjà en route est abandonnée. Hors connexion, cette lecture échoue au lieu d'attendre : le message reste « Enregistrement non confirmé » (`agreements/useTicks.ts`).
- 2 : un refus d'accès (403) reçu après avoir quitté la page ne ramène plus à l'accueil. La fin de session (401) ramène toujours à la connexion (`callApi`, `agreements/api.ts`).
- 3 : l'annonce d'une suppression suit la liste relue (« recochée par … »).
- 4 : une confirmation devenue impossible est oubliée et ne revient pas.
- 5 : après « Fermer », le focus va à la case du même événement si elle est utilisable, sinon au titre (`agreements/focus.ts`).
- Trouvé en relisant : la fin d'une ancienne file aurait mis en erreur la liste du compte suivant. Protégé et testé.
- Contrôles : 8 tests ajoutés, dont 7 en échec sans la correction (le 8e protège la fin de session, déjà bonne). 14 défauts volontaires : 13 détectés tout de suite, le 14e après l'ajout du dernier test. 778 tests frontend, types, lint et build passés. Côté serveur, rien n'a changé depuis les 20 tests des conventions. Navigateur à 375 et 1 280 px, vrai serveur, base isolée et données fictives : coupure du réseau, recoche par une autre session, focus au clavier, droit retiré pendant l'envoi (contrôle fait avant la dernière protection, vérifiée par son test).

**Corrections après la contre-revue Codex n° 2, la dernière (30/12, 4 constats, verdict « À reprendre »)** — constats 1 et 2 corrigés, 3 et 4 notés (E-43, E-44), accord de l'utilisateur
- 1 : après une réponse perdue ou une erreur 5xx, le message reste « Enregistrement non confirmé » tant que la liste ne montre pas le résultat : le serveur travaille peut-être encore. Il disparaît seul quand la liste le montre ; sinon on peut le fermer ou recocher (jamais de doublon). « Non enregistré » est réservé aux refus du serveur (`agreements/useTicks.ts`).
- 2 : une lecture abandonnée est vraiment annulée et son refus d'accès est ignoré (`agreements/useTicks.ts`, `agreements/api.ts`). Un refus actuel ramène toujours à l'accueil.
- Contrôles : 4 tests ajoutés, dont 3 en échec avant correction ; un test qui décrivait l'ancien message adapté. 9 défauts volontaires sur 9 détectés (le dernier après avoir rendu le faux serveur des tests plus fidèle : un appel déjà annulé ne part pas). 782 tests frontend, types, lint et build passés. Navigateur à 375 et 1 280 px, vrai serveur, base isolée et données fictives : les scénarios des deux contre-revues passent 3 fois de suite. Lors d'un premier passage, la page de connexion (non modifiée par T-69) est restée bloquée une fois ; non reproduit en 15 connexions, cause inconnue.

- Suite backend complète, lancée après les dernières corrections : **1 192 tests passés**, aucun échec, aucun test oublié.
- E2E du parcours entreprise (31/12) : passé.
- **Sécurité, openspout 5.21.0** (31/12) : l'audit de la CI refuse la 5.20.2 (GHSA-2fvc-2hc6-3v92, publiée le jour même : fichier Excel piégé très lent à lire). Seule cette bibliothèque est mise à jour, aucun code modifié.
- **Terminée le 31/12** : PR 54 fusionnée dans `develop`, PR 55 dans `main` ; version `0753c42dbc96` installée sur la recette par l'utilisateur le même jour. CME et Direction à prévenir de recharger la page (E-42).

## 2026-12-31 — T-70 (JD-57) : conventions, filtre Signées / Non signées (PR ouverte, fusion à faire)

- **Demande de l'utilisateur (31/12)** : environ 50 entreprises attendues, voir vite celles qui n'ont pas signé. Fiche et décision validées le même jour.
- **Écran « Conventions »** : trois boutons « Toutes », « Non signées », « Signées », avec leur nombre sur toute la liste. Le filtre s'ajoute à la recherche. Les nombres et la barre de progression utilisent le même calcul et changent dès le clic.
- **Lignes gardées** : une entreprise que l'on vient de cocher ou décocher reste à sa place jusqu'au prochain clic sur un filtre ou à la prochaine recherche. Une entreprise cochée par quelqu'un d'autre change de liste à l'actualisation automatique.
- **Fichiers** : `agreements/AgreementList.tsx`, `agreements/api.ts`, `pages/AgreementsPage.tsx` et leurs tests. Aucun changement du serveur, de la base, des droits ni des dépendances ; la file des envois (`useTicks.ts`) n'est pas modifiée.
- **Contrôles** : 12 tests ajoutés ; 794 tests frontend, types, lint et build passés. 16 défauts volontaires : 15 détectés ; le 16e ne change rien pour l'utilisateur (une recherche vide déjà la liste des lignes gardées). Navigateur, base isolée et 50 entreprises fictives, à 320, 375, 820 et 1 280 px : ligne cochée qui ne bouge pas, coche par une autre session, panne réseau, clavier, aucun débordement.
- **Cas rare noté** : E-45 (focus au clavier).

**Corrections après la revue Codex (31/12, 4 constats, verdict « À reprendre »)**
- 1 et 3 : une ligne n'est gardée que tant qu'elle montre le résultat du geste local. Un refus, un changement fait ensuite par quelqu'un d'autre ou un autre événement y met fin. Exception : après une réponse perdue, la ligne attend la relecture qui peut encore confirmer la coche (`agreements/AgreementList.tsx`).
- 2 : fond du nombre actif assombri, contraste mesuré à 4,88. Le même défaut existe sur « Alertes » et « Statistiques », hors périmètre : E-46.
- 4 : non corrigé, accord de l'utilisateur, ajouté à E-45.
- Contrôles : 4 tests ajoutés, dont 3 en échec avant la correction (le 4e protège la coche confirmée en retard) ; 2 tests renforcés. 12 défauts volontaires sur 12 détectés, dont les deux que Codex avait vus passer. 798 tests frontend, types, lint et build passés. Navigateur, deux sessions, base isolée et données fictives : constats 1 et 2 vérifiés ; le constat 3 l'est par les tests seulement.

**Contre-revue Codex n° 1 (31/12, 1 constat, verdict « À reprendre »)** — noté E-47, accord de l'utilisateur, code du filtre inchangé
- Deux cas très rares laissent une ligne signée en trop dans « Non signées » ; convention, nombres et progression justes, un clic sur le filtre la retire. Les corrections 2 et 3 sont confirmées.
- 2 tests ajoutés (décoche changée ensuite par quelqu'un d'autre, message fermé à la main), vérifiés par 2 défauts volontaires. 800 tests frontend, types et lint passés. Pas de deuxième contre-revue : seuls des tests et des documents ont changé.

- E2E du parcours entreprise (31/12) : passé.
- **Reste à faire** : fusion de la PR, puis installation sur la recette. Suite backend non relancée : aucun fichier backend modifié, la CI de la PR la passera.
