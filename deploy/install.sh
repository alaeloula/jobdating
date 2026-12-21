#!/usr/bin/env bash
# Première installation d'une instance (T-01, plan v1.2, § 2.7), en root sur le serveur.
#
#   deploy/install.sh recette|prod <commit>
#
# Par ÉTATS consignés dans state/install.state : secrets → mysql → migrations → peuplement → marquage →
# démarrage → santé. Relancé après une panne, il reprend au dernier état réussi : les secrets existants ne
# sont JAMAIS régénérés et aucun volume n'est supprimé. Ne crée AUCUN compte : ensuite, `admin:create`
# (et `recette:seed` pour la recette), lancés à la main.
source "$(dirname "$0")/lib.sh"

[ $# -eq 2 ] || die "usage : install.sh recette|prod <commit>"
[ "$1" != "restore" ] || die "l'instance restore se crée avec restore.sh."
use_instance "$1"
RELEASE="$2"
survive_disconnect
take_lock
check_space
images_exist "$RELEASE" || die "images jobdating-php/web:$RELEASE absentes (deploy/load.sh d'abord)."

done_step() { grep -qx "$1" "$STATE/install.state" 2>/dev/null; }
mark_step() { echo "$1" >> "$STATE/install.state"; say "Étape réussie : $1"; }

if done_step sante; then
    say "Instance $INSTANCE déjà installée (état « sante »). Pour une mise à jour : deploy.sh."
    exit 0
fi

case "$INSTANCE" in
    recette) APP_ENV_VALUE=staging;    SUBNET=172.30.10; PORT_CF=8080; PORT_SSH=8081 ;;
    prod)    APP_ENV_VALUE=production; SUBNET=172.30.20; PORT_CF=8080; PORT_SSH=8081 ;;
esac

# --- 1. Secrets et configuration (jamais affichés, jamais régénérés, écrits en une seule fois) --------
if ! done_step secrets; then
    create_mysql_secrets
    new_secret "$DIR/secrets/backup_passphrase" 600
    if [ ! -s "$DIR/secrets/laravel_key" ]; then
        ( umask 077; { printf 'base64:'; openssl rand -base64 32; } > "$DIR/secrets/laravel_key.en-cours" )
        read_app_key "$DIR/secrets/laravel_key.en-cours" >/dev/null || die "création de la clé Laravel en échec."
        mv "$DIR/secrets/laravel_key.en-cours" "$DIR/secrets/laravel_key"
    fi
    [ -s "$DIR/app.env" ] || write_app_env "$APP_ENV_VALUE" "$PORT_SSH" || die "configuration non écrite."
    [ -s "$DIR/compose.env" ] || cp "$BASE/deploy/compose.env.example" "$DIR/compose.env"
    set_compose_value INSTANCE_DIR "$DIR"
    set_compose_value NETWORK_SUBNET "$SUBNET.0/24"
    set_compose_value NETWORK_GATEWAY "$SUBNET.1"
    set_compose_value PORT_CLOUDFLARE "$PORT_CF"
    set_compose_value PORT_SSH "$PORT_SSH"
    check_app_env "$DIR/app.env" "$APP_ENV_VALUE" || die "app.env incomplet : le renommer (app.env.ancien) puis relancer install.sh, qui le recrée avec les mêmes secrets."
    mark_step secrets
    say "Secrets créés dans $DIR/secrets (non affichés). COPIE DE SECOURS à faire hors du serveur : laravel_key et backup_passphrase."
fi
[ -s "$DIR/app.env" ] || write_app_env "$APP_ENV_VALUE" "$PORT_SSH" || die "configuration non écrite."
# Vérifié aussi à chaque reprise : jamais d'installation avec une configuration incomplète.
check_app_env "$DIR/app.env" "$APP_ENV_VALUE" || die "app.env incomplet : le renommer (app.env.ancien) puis relancer install.sh, qui le recrée avec les mêmes secrets."
set_compose_value RELEASE "$RELEASE"

# Une seule instance publie un port donné.
for port in "$(compose_value PORT_CLOUDFLARE)" "$(compose_value PORT_SSH)"; do
    other=$(docker ps --filter "publish=$port" --format '{{.Label "com.docker.compose.project"}}' | grep -v "^$PROJECT$" || true)
    [ -z "$other" ] || die "le port $port est déjà publié par $other : arrêtez d'abord cette instance."
done

# --- 2. MySQL prêt (requête authentifiée) et compte restreint de l'application ------------------------
dc up -d mysql
wait_healthy mysql 300 || die "MySQL n'accepte pas la connexion du compte propriétaire (deploy/jd.sh $INSTANCE logs mysql)."
ensure_app_account || die "compte restreint de l'application non créé, ou droits inattendus."
done_step mysql || mark_step mysql

# --- 3. Migrations (idempotentes) ------------------------------------------------------------------
if ! done_step migrations; then
    owner_artisan migrate --force || die "migration en échec : corriger puis relancer install.sh (reprise à cette étape)."
    mark_step migrations
fi

# --- 4. Rôles et référentiels de production (idempotents) -----------------------------------------
if ! done_step peuplement; then
    owner_artisan db:seed --class=DatabaseSeeder --force || die "peuplement en échec : relancer install.sh."
    mark_step peuplement
fi

# --- 5. Marquage de l'instance (une seule fois) ------------------------------------------------------
if ! done_step marquage; then
    owner_artisan instance:init "$INSTANCE" || die "marquage refusé (base déjà marquée autrement ?)."
    mark_step marquage
fi

# --- 6. Démarrage et santé --------------------------------------------------------------------------
dc up -d
wait_ready 180 || die "contrôle de santé en échec (deploy/jd.sh $INSTANCE exec php php artisan health:check)."
echo "$RELEASE" > "$STATE/derniere-version-saine"
mark_step sante

say "Instance $INSTANCE installée (version $RELEASE), accessible en local sur le port $(compose_value PORT_SSH)."
echo "Étapes suivantes (à la main) :"
echo "  bash $BASE/deploy/jd.sh $INSTANCE exec php php artisan admin:create"
if [ "$INSTANCE" = "recette" ]; then echo "  bash $BASE/deploy/jd.sh recette exec php php artisan recette:seed --date=<jour de la recette, AAAA-MM-JJ>"; fi
