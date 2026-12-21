#!/usr/bin/env bash
# Fonctions communes des scripts du serveur (T-01, plan v1.2, § 2.7). Chargé par « source ».
# Arborescence : /opt/jobdating/{docker-compose.prod.yml,deploy/,releases/,<instance>/}
# Instance : recette | prod | restore ; dossier /opt/jobdating/<instance>/ :
#   compose.env (sans secret), app.env (600), secrets/ (700), state/ (maintenance.on, ops.lock,
#   install.state, derniere-version-saine, operations.log), backups/.
set -euo pipefail
# Fenêtre fermée ou sortie coupée : un message impossible à afficher ne doit pas tuer l'opération en cours.
trap '' PIPE

# La configuration de l'instance (compose.env) est la SEULE source : une variable du même nom restée dans la
# session passerait devant et pourrait viser une autre version, d'autres volumes ou un autre projet.
unset RELEASE DATA_SUFFIX INSTANCE_DIR NETWORK_SUBNET NETWORK_GATEWAY PORT_CLOUDFLARE PORT_SSH PUBLIC_HOST
unset COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_PROFILES COMPOSE_ENV_FILES

BASE="${JOBDATING_BASE:-/opt/jobdating}"
# Marge minimale d'espace libre (Mo) avant toute opération, fixée après la mesure du pic (plan § 4).
MIN_FREE_MB="${JOBDATING_MIN_FREE_MB:-2500}"

die() { echo "ERREUR : $*" >&2; exit 1; }
# Journal d'abord, écran ensuite ; ne fait jamais échouer l'opération (écran perdu si le VPN coupe).
say() {
    local line="[$(date '+%F %T')] $*"
    echo "$line" >> "${STATE:-/tmp}/operations.log" || true
    echo "$line" >&2 || true
}

use_instance() {
    INSTANCE="$1"
    case "$INSTANCE" in recette|prod|restore) ;; *) die "instance inconnue : $INSTANCE (recette, prod, restore)";; esac
    DIR="$BASE/$INSTANCE"
    STATE="$DIR/state"
    PROJECT="jobdating-$INSTANCE"
    mkdir -p "$STATE"
}

dc() {
    local files=(-f "$BASE/docker-compose.prod.yml")
    # Accès interne temporaire de la recette (deploy/acces-interne.sh) ; ignoré partout ailleurs.
    if [ "$INSTANCE" = recette ] && [ -e "$DIR/compose.override.yml" ]; then files+=(-f "$DIR/compose.override.yml"); fi
    docker compose -p "$PROJECT" --env-file "$DIR/compose.env" "${files[@]}" "$@"
}

compose_value() { { grep -E "^$1=" "$DIR/compose.env" || true; } | tail -1 | cut -d= -f2-; }

# Nom réel d'un volume de l'instance (DATA_SUFFIX : paire base + fichiers en service).
volume_name() { echo "${PROJECT}_$1$(compose_value DATA_SUFFIX)"; }

# Une ou plusieurs valeurs « CLÉ=valeur » publiées EN UNE FOIS (fichier temporaire puis renommage).
set_compose_values() {
    local tmp="$DIR/.compose.env.en-cours" pair
    cp "$DIR/compose.env" "$tmp" || return 1
    for pair in "$@"; do
        { grep -v "^${pair%%=*}=" "$tmp" || true; } > "$tmp.2" && echo "$pair" >> "$tmp.2" && mv "$tmp.2" "$tmp" || return 1
    done
    mv "$tmp" "$DIR/compose.env"
}
set_compose_value() { set_compose_values "$1=$2"; }

# Verrou de l'instance (descripteur 9). Une sous-opération HÉRITE du descripteur de l'appelant ; toute autre
# commande ouvre le sien et est refusée si une opération est en cours. Aucune variable ne peut le contourner.
lock_inherited() { [ "$(readlink "/proc/$$/fd/9" 2>/dev/null)" = "$(readlink -f "$STATE")/ops.lock" ]; }
take_lock() {
    lock_inherited || exec 9>"$STATE/ops.lock"
    flock -n 9 || die "une autre opération est en cours sur l'instance $INSTANCE."
}

# Connexion perdue (VPN coupé, fenêtre fermée) : l'opération CONTINUE jusqu'au bout. Sa sortie passe par un
# relais qui survit à l'écran et la garde dans state/sortie.log. Une sous-opération utilise celui de l'appelant.
survive_disconnect() {
    lock_inherited && return 0
    trap '' HUP
    exec > >(trap '' HUP INT TERM PIPE; exec tee -a --output-error=warn-nopipe "$STATE/sortie.log" 2>/dev/null) 2>&1
    echo "--- $(date '+%F %T') $(basename "$0") $INSTANCE"
}

check_space() {
    local free
    for path in /var/lib/docker "$BASE"; do
        [ -d "$path" ] || continue
        free=$(df -Pm "$path" | awk 'NR==2 {print $4}')
        [ "$free" -ge "$MIN_FREE_MB" ] || die "espace libre insuffisant sur $path : ${free} Mo (minimum ${MIN_FREE_MB} Mo)."
    done
}

maintenance_on() {
    touch "$STATE/maintenance.on" && [ -e "$STATE/maintenance.on" ] || { say "ALERTE : fermeture du site impossible."; return 1; }
    say "Site FERMÉ (maintenance)."
}
# N'annonce la réouverture qu'après avoir constaté le retrait du marqueur.
maintenance_off() {
    rm -f "$STATE/maintenance.on" || true
    if [ -e "$STATE/maintenance.on" ]; then say "ALERTE : marqueur de maintenance non supprimé, site toujours FERMÉ."; return 1; fi
    say "Site rouvert."
}

# Services qui peuvent écrire, encore actifs (vide : base et fichiers immobiles).
WRITERS='^(php|worker-default|worker-imports|scheduler)$'
writers_running() {
    local running
    running="$(dc ps --services --status running)" || return 1
    echo "$running" | { grep -E "$WRITERS" || true; } | tr '\n' ' '
}
stop_writers() {
    local left
    dc stop php worker-default worker-imports scheduler >/dev/null || return 1
    left="$(writers_running)" || return 1
    [ -z "$left" ] || { say "ALERTE : encore actifs après l'arrêt : $left"; return 1; }
}

# --- Restauration de l'instance active : état durable (restore.sh, reopen.sh) --------------------------
restore_state() { [ -s "$STATE/restauration.en-cours" ] || return 0; { grep "^$1=" "$STATE/restauration.en-cours" || true; } | cut -d= -f2-; }
# Refuse toute opération tant qu'une restauration n'est pas vérifiée ou annulée.
no_pending_restore() {
    [ ! -e "$STATE/restauration.en-cours" ] || [ "$(restore_state etat)" = verifiee ] \
        || die "restauration NON VÉRIFIÉE en cours sur $INSTANCE : bash $BASE/deploy/restore.sh --annuler $INSTANCE (retour aux données d'avant)."
}

# Le conteneur utilise-t-il bien les volumes désignés par compose.env ?
mounted_volume() { # service chemin
    local id
    id="$(dc ps -q "$1")" && [ -n "$id" ] || return 1
    docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$2\"}}{{.Name}}{{end}}{{end}}" "$id"
}
mysql_volume_ok() { [ "$(mounted_volume mysql /var/lib/mysql)" = "$(volume_name mysql-data)" ]; }

images_exist() {
    docker image inspect "jobdating-php:$1" "jobdating-web:$1" >/dev/null 2>&1
}

# Attend qu'un service soit « healthy » (délai en secondes).
wait_healthy() {
    local service="$1" timeout="${2:-180}" id status waited=0
    while [ "$waited" -lt "$timeout" ]; do
        id=$(dc ps -q "$service" 2>/dev/null || true)
        if [ -n "$id" ]; then
            status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)
            [ "$status" = "healthy" ] && return 0
            # Redémarrages en boucle : inutile d'attendre la fin du délai ; les derniers messages sont affichés.
            if [ "$(docker inspect -f '{{.RestartCount}}' "$id" 2>/dev/null || echo 0)" -ge 3 ]; then
                echo "Le service $service redémarre en boucle. Derniers messages :" >&2
                docker logs --tail 20 "$id" >&2 || true
                return 1
            fi
        fi
        sleep 3; waited=$((waited + 3))
    done
    return 1
}

# Santé avec le compte de l'application : base, schéma, stockage (health:check), puis /up par le port local.
app_healthy() {
    # « </dev/null » : docker compose exec lirait sinon l'entrée du script (réponses aux questions).
    dc exec -T php php artisan health:check >/dev/null 2>&1 </dev/null || return 1
    curl -fs -o /dev/null -H 'Host: localhost' "http://127.0.0.1:$(compose_value PORT_SSH)/up" || return 1
}

# Attend que l'application réponde sainement (délai en secondes).
wait_app() {
    local end=$(( $(date +%s) + ${1:-120} ))
    until app_healthy; do
        [ "$(date +%s)" -lt "$end" ] || return 1
        sleep 1
    done
}

# Artisan avec le compte PROPRIÉTAIRE de la base (migrations, contrôle des déclencheurs d'audit) : le mot de
# passe passe par l'environnement, jamais par les arguments (visibles des autres comptes du serveur).
owner_artisan() {
    local password
    password="$(< "$DIR/secrets/mysql_password")"
    DB_USERNAME=jobdating DB_PASSWORD="$password" \
        dc run --rm -T -e JOBDATING_SKIP_OPTIMIZE=1 -e DB_USERNAME -e DB_PASSWORD php php artisan "$@" </dev/null
}

# Santé COMPLÈTE, exigée avant toute réouverture : application, puis migrations et déclencheurs d'audit avec
# le compte propriétaire (le compte de l'application ne peut pas les voir).
wait_ready() {
    wait_app "${1:-120}" || return 1
    mysql_volume_ok || { say "ALERTE : MySQL n'utilise pas le volume prévu."; return 1; }
    owner_artisan health:check --audit-obligatoire || return 1
}

# Compte RESTREINT de l'application : lignes seulement, aucun droit sur la structure ni les déclencheurs.
ensure_app_account() {
    local password grants
    password="$(< "$DIR/secrets/mysql_app_password")"
    printf "CREATE USER IF NOT EXISTS 'jobdating_app'@'%%' IDENTIFIED BY '%s';\nALTER USER 'jobdating_app'@'%%' IDENTIFIED BY '%s';\nREVOKE ALL PRIVILEGES, GRANT OPTION FROM 'jobdating_app'@'%%';\nGRANT SELECT, INSERT, UPDATE, DELETE ON jobdating.* TO 'jobdating_app'@'%%';\n" "$password" "$password" \
        | dc exec -T mysql sh -c 'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" exec mysql -uroot' || return 1
    grants="$(echo "SHOW GRANTS FOR 'jobdating_app'@'%';" | dc exec -T mysql sh -c 'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" exec mysql -N -uroot')" || return 1
    [ "$(echo "$grants" | grep -vc 'GRANT USAGE ON')" = 1 ] \
        && echo "$grants" | grep -q '^GRANT SELECT, INSERT, UPDATE, DELETE ON `jobdating`\.\* TO'
}

# --- Fichier d'environnement de l'application ---------------------------------------------------------
env_value() { # fichier clé (lecture par le shell : aucune valeur dans les arguments d'un processus)
    local line
    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in "$2="*) printf '%s' "${line#*=}"; return 0 ;; esac
    done < "$1"
    return 1
}

read_app_key() { # fichier → clé, ou échec si le format n'est pas celui d'APP_KEY
    local key
    key="$(tr -d '\r\n' < "$1")"
    [[ "$key" =~ ^base64:[A-Za-z0-9+/]{43}=$ ]] || return 1
    printf '%s' "$key"
}

check_app_env() { # fichier APP_ENV attendu : valeurs indispensables présentes et cohérentes
    [ "$(env_value "$1" APP_ENV || true)" = "$2" ] || { echo "APP_ENV absent ou différent de « $2 »." >&2; return 1; }
    [ "$(env_value "$1" APP_KEY || true)" = "$(read_app_key "$DIR/secrets/laravel_key" || echo invalide)" ] || { echo "APP_KEY absente ou différente de secrets/laravel_key." >&2; return 1; }
    [ "$(env_value "$1" DB_USERNAME || true)" = jobdating_app ] || { echo "DB_USERNAME doit être jobdating_app." >&2; return 1; }
    [ -s "$DIR/secrets/mysql_app_password" ] && [ "$(env_value "$1" DB_PASSWORD || true)" = "$(< "$DIR/secrets/mysql_app_password")" ] || { echo "DB_PASSWORD absent ou différent de secrets/mysql_app_password." >&2; return 1; }
    [ "$(env_value "$1" SESSION_LIFETIME || true)" = 720 ] || { echo "Fichier incomplet (SESSION_LIFETIME)." >&2; return 1; }
    [ -n "$(env_value "$1" CME_CV_IMPORT_ENABLED || true)" ] || { echo "Fichier incomplet (fin absente)." >&2; return 1; }
}

# Écrit app.env EN UNE FOIS depuis le modèle : fichier temporaire protégé, vérifié, puis renommé.
write_app_env() { # APP_ENV port_local [mail]
    local key password line tmp="$DIR/.app.env.en-cours"
    key="$(read_app_key "$DIR/secrets/laravel_key")" || { echo "Clé Laravel invalide." >&2; return 1; }
    password="$(< "$DIR/secrets/mysql_app_password")"
    rm -f "$tmp"
    ( umask 077
      while IFS= read -r line || [ -n "$line" ]; do
          case "$line" in
              APP_ENV=*) printf 'APP_ENV=%s\n' "$1" ;;
              APP_KEY=*) printf 'APP_KEY=%s\n' "$key" ;;
              APP_URL=*) printf 'APP_URL=http://localhost:%s\n' "$2" ;;
              FRONTEND_URL=*) printf 'FRONTEND_URL=http://localhost:%s\n' "$2" ;;
              SANCTUM_STATEFUL_DOMAINS=*) printf 'SANCTUM_STATEFUL_DOMAINS=localhost:%s\n' "$2" ;;
              DB_PASSWORD=*) printf 'DB_PASSWORD=%s\n' "$password" ;;
              MAIL_MAILER=*) printf 'MAIL_MAILER=%s\n' "${3:-smtp}" ;;
              *) printf '%s\n' "$line" ;;
          esac
      done < "$BASE/deploy/env.production.example" > "$tmp" )
    check_app_env "$tmp" "$1" || { rm -f "$tmp"; return 1; }
    mv "$tmp" "$DIR/app.env"
}

# Secret créé en une fois, jamais régénéré.
new_secret() { # fichier droits
    [ -s "$1" ] && return 0
    ( umask 077; openssl rand -base64 48 | tr -d '/+=\n' | cut -c1-40 > "$1.en-cours" )
    [ "$(wc -c < "$1.en-cours")" -ge 41 ] || die "création d'un secret en échec."
    chmod "$2" "$1.en-cours"
    mv "$1.en-cours" "$1"
}

create_mysql_secrets() {
    mkdir -p "$DIR/secrets" "$DIR/backups"
    chmod 700 "$DIR/secrets" "$DIR/backups"
    # 644 : lus par l'utilisateur mysql du conteneur ; le dossier (700) les cache aux autres comptes.
    new_secret "$DIR/secrets/mysql_password" 644
    new_secret "$DIR/secrets/mysql_root_password" 644
    new_secret "$DIR/secrets/mysql_app_password" 600
}

# Versions à NE PAS supprimer : en service, dernière saine, et celles de toutes les sauvegardes gardées.
protected_releases() {
    { grep -hs '^RELEASE=' "$BASE"/*/compose.env | cut -d= -f2-
      cat "$BASE"/*/state/derniere-version-saine 2>/dev/null
      grep -hs '^version=' "$BASE"/*/backups/*/manifest.txt | cut -d= -f2-; } | grep -v '^$' | sort -u || true
}

# Refuse si un événement a lieu aujourd'hui (Maroc) ou si la vérification est impossible.
maintenance_allowed() {
    if [ -n "$(dc ps -q php 2>/dev/null)" ]; then
        dc exec -T php php artisan deploy:allowed </dev/null
    else
        dc run --rm -T -e JOBDATING_SKIP_OPTIMIZE=1 php php artisan deploy:allowed </dev/null
    fi
}
