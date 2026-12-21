#!/usr/bin/env bash
# Restauration d'une sauvegarde (T-01, plan v1.2, § 2.7), en root sur le serveur.
#
#   bash deploy/restore.sh <dossier> --cle <fichier laravel_key> --passphrase <fichier>
#        → instance SÉPARÉE « restore » (port 8091), sans envoi ni tâche de fond : vérification. Ne dépend
#          PAS de l'instance d'origine : la copie hors serveur et les deux secrets suffisent.
#   bash deploy/restore.sh <dossier> --cle <fichier> --passphrase <fichier> --cible recette|prod --je-confirme
#        [--vider-taches] [--incident]
#        → instance ACTIVE. Une NOUVELLE paire base + fichiers est créée À CÔTÉ de l'ancienne, chargée et
#          vérifiée ; l'ancienne reste intacte. Au moindre échec, retour à l'ancienne paire. Le site reste
#          FERMÉ et les tâches de fond arrêtées jusqu'à deploy/reopen.sh.
#          --vider-taches : supprime les tâches de fond restaurées (mails déjà partis…).
#          VPN coupé : la restauration continue seule (state/sortie.log). Ctrl+C : retour automatique à
#          l'ancienne paire. Après un arrêt brutal, reopen.sh, deploy.sh et backup.sh refusent d'agir jusqu'à :
#   bash deploy/restore.sh --annuler recette|prod
#        → remet en place la paire d'avant la restauration ; le site reste FERMÉ jusqu'à reopen.sh.
#          --incident : obligatoire un jour d'événement (décision du responsable, docs/DEPLOIEMENT.md, § 6).
#
# Avant toute action : empreintes ET authenticité (gpg) vérifiées ; une archive altérée est refusée.
source "$(dirname "$0")/lib.sh"

[ $# -ge 1 ] || die "usage : restore.sh <dossier> --cle <fichier> --passphrase <fichier> [--cible recette|prod --je-confirme]"

# Remet la paire d'avant : arrêt, configuration en une seule écriture, MySQL sur l'ancien volume vérifié. L'état
# n'est effacé qu'à la fin : en cas d'échec, reopen.sh continue de refuser.
undo_restore() {
    local old_suffix old_release file="$1"
    old_suffix="$(grep '^ancienne_paire=' "$file" | cut -d= -f2-)" || return 1
    old_release="$(grep '^ancienne_version=' "$file" | cut -d= -f2-)" || return 1
    [ -n "$old_release" ] || return 1
    docker rm -f "$PROJECT-copie" >/dev/null 2>&1 || true
    stop_writers || return 1
    dc stop mysql >/dev/null || return 1
    set_compose_values "DATA_SUFFIX=$old_suffix" "RELEASE=$old_release" || return 1
    dc up -d mysql web >/dev/null || return 1
    wait_healthy mysql 300 || return 1
    mysql_volume_ok || return 1
    mv "$file" "$STATE/restauration.annulee" || return 1
}

if [ "$1" = "--annuler" ]; then
    [ $# -eq 2 ] || die "usage : restore.sh --annuler recette|prod"
    [ "$2" != restore ] || die "l'instance restore se supprime : bash $BASE/deploy/jd.sh restore down -v"
    use_instance "$2"
    survive_disconnect
    take_lock
    FILE="$STATE/restauration.en-cours"
    if [ ! -s "$FILE" ]; then
        FILE="$STATE/restauration.terminee"
        [ -s "$FILE" ] || die "aucune restauration à annuler sur $INSTANCE."
        maintenance_allowed || die "annulation refusée aujourd'hui."
        read -r -p "Restauration déjà remise en service : tout ce qui a été saisi depuis sera hors service. Tapez le nom de l'instance : " answer || die "aucune réponse."
        [ "$answer" = "$INSTANCE" ] || die "annulation abandonnée."
    fi
    maintenance_on || die "rien n'a été modifié."
    undo_restore "$FILE" || die "retour incomplet, site FERMÉ : corriger puis relancer la même commande."
    say "Données d'avant la restauration remises en place. Site encore FERMÉ : bash $BASE/deploy/reopen.sh $INSTANCE."
    exit 0
fi

SRC="$1"; shift
KEYFILE=""; PASSFILE=""; TARGET="restore"; CONFIRM=0; CLEAR_JOBS=0; INCIDENT=0
while [ $# -gt 0 ]; do
    case "$1" in
        --cle) KEYFILE="${2:-}"; shift 2 ;;
        --passphrase) PASSFILE="${2:-}"; shift 2 ;;
        --cible) TARGET="${2:-}"; shift 2 ;;
        --je-confirme) CONFIRM=1; shift ;;
        --vider-taches) CLEAR_JOBS=1; shift ;;
        --incident) INCIDENT=1; shift ;;
        *) die "option inconnue : $1" ;;
    esac
done
for file in manifest.txt SHA256SUMS db.sql.gpg storage.tar.gpg; do [ -s "$SRC/$file" ] || die "sauvegarde incomplète : $file absent de $SRC."; done
[ -s "$KEYFILE" ] || die "fichier de la clé Laravel absent (--cle)."
[ -s "$PASSFILE" ] || die "fichier de la phrase de sauvegarde absent (--passphrase)."
APP_KEY_VALUE="$(read_app_key "$KEYFILE")" || die "la clé fournie n'a pas le format attendu (base64:…)."
manifest() { grep "^$1=" "$SRC/manifest.txt" | cut -d= -f2-; }
SRC_INSTANCE="$(manifest instance)"
SRC_RELEASE="$(manifest version)"
images_exist "$SRC_RELEASE" || die "images de la version sauvegardée ($SRC_RELEASE) absentes (deploy/load.sh)."

decrypt() { gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PASSFILE" --decrypt "$1"; }

echo "Vérification des empreintes et de l'authenticité…"
for file in db.sql.gpg storage.tar.gpg manifest.txt; do
    grep -qE "^[0-9a-f]{64} [ *]$file\$" "$SRC/SHA256SUMS" || die "empreinte de $file absente : sauvegarde refusée, rien n'a été modifié."
done
( cd "$SRC" && sha256sum -c --quiet SHA256SUMS ) || die "empreintes INCORRECTES : sauvegarde refusée, rien n'a été modifié."
decrypt "$SRC/db.sql.gpg" > /dev/null || die "base : déchiffrement ou authenticité en échec, rien n'a été modifié."
decrypt "$SRC/storage.tar.gpg" > /dev/null || die "fichiers : déchiffrement ou authenticité en échec, rien n'a été modifié."

# Charge base et fichiers dans les volumes NEUFS de l'instance courante, puis vérifie (tâches arrêtées).
load_and_verify() {
    local helper status=0
    dc up -d mysql || return 1
    wait_healthy mysql 300 || return 1
    # Contrôle AVANT la première écriture : MySQL est bien sur le volume neuf, pas sur celui à préserver.
    mysql_volume_ok || { say "MySQL n'utilise pas le volume prévu : rien n'est écrit."; return 1; }
    ensure_app_account || return 1
    say "Chargement de la base…"
    decrypt "$SRC/db.sql.gpg" | dc exec -T mysql sh -c 'MYSQL_PWD="$(cat /run/secrets/mysql_password)" exec mysql -ujobdating jobdating' || return 1
    say "Chargement des fichiers…"
    # Volume créé par Compose (droits de www-data repris de l'image), puis copie par « docker exec » : avec
    # « docker run -i », la fin de l'entrée se perdait et la copie ne finissait pas.
    dc create php >/dev/null 2>&1 || return 1
    docker rm -f "$PROJECT-copie" >/dev/null 2>&1 || true
    helper=$(docker run -d --rm --name "$PROJECT-copie" --entrypoint sleep -v "$(volume_name storage-app):/var/www/html/storage/app" "jobdating-php:$SRC_RELEASE" 3600) || return 1
    decrypt "$SRC/storage.tar.gpg" | docker exec -i "$helper" tar -xf - -C storage/app || status=1
    docker rm -f "$helper" >/dev/null 2>&1 || true
    [ "$status" = 0 ] || return 1
    # Seuls php et web : ni workers, ni scheduler (aucun envoi, aucune tâche restaurée exécutée).
    dc up -d php web || return 1
    [ "$(mounted_volume php /var/www/html/storage/app)" = "$(volume_name storage-app)" ] || return 1
    wait_ready 180 || return 1
    dc exec -T php php artisan restore:verify --fermer-sessions </dev/null || return 1
}

if [ "$TARGET" = "restore" ]; then
    use_instance restore
    survive_disconnect
    take_lock
    check_space
    if docker volume ls -q | grep -q "^${PROJECT}_mysql-data"; then
        die "une instance restore existe déjà : bash $BASE/deploy/jd.sh restore down -v, puis relancer."
    fi
    rm -rf "$DIR/secrets" "$DIR/app.env" "$DIR/compose.env"
    create_mysql_secrets
    ( umask 077; printf '%s\n' "$APP_KEY_VALUE" > "$DIR/secrets/laravel_key" )
    ENV_NAME=staging; [ "$SRC_INSTANCE" != prod ] || ENV_NAME=production
    write_app_env "$ENV_NAME" 8091 log || die "configuration de l'instance restore non écrite."
    cp "$BASE/deploy/compose.env.example" "$DIR/compose.env"
    set_compose_value RELEASE "$SRC_RELEASE"; set_compose_value INSTANCE_DIR "$DIR"
    set_compose_value NETWORK_SUBNET 172.30.30.0/24; set_compose_value NETWORK_GATEWAY 172.30.30.1
    set_compose_value PORT_CLOUDFLARE 8090; set_compose_value PORT_SSH 8091
    load_and_verify || die "restauration de vérification en échec (bash $BASE/deploy/jd.sh restore logs php mysql)."
    say "Sauvegarde $(basename "$SRC") VÉRIFIÉE dans l'instance restore (http://localhost:8091 par le tunnel SSH)."
    echo "Se connecter et ouvrir un CV, puis supprimer cette instance : bash $BASE/deploy/jd.sh restore down -v"
    exit 0
fi

# --- Instance ACTIVE ---------------------------------------------------------------------------------
case "$TARGET" in recette|prod) ;; *) die "cible inconnue : $TARGET" ;; esac
[ "$CONFIRM" = 1 ] || die "restauration d'une instance active : ajouter --je-confirme."
[ "$SRC_INSTANCE" = "$TARGET" ] || die "la sauvegarde vient de « $SRC_INSTANCE », pas de « $TARGET »."
use_instance "$TARGET"
[ ! -e "$STATE/restauration.en-cours" ] || die "une restauration est déjà en cours : bash $BASE/deploy/restore.sh --annuler $TARGET, ou reopen.sh si elle est vérifiée."
[ -s "$DIR/compose.env" ] || die "instance $TARGET non installée."
[ "$APP_KEY_VALUE" = "$(read_app_key "$DIR/secrets/laravel_key" || true)" ] || die "la clé fournie n'est pas celle de $TARGET : rien n'a été modifié."
survive_disconnect
take_lock
check_space
if ! maintenance_allowed; then
    [ "$INCIDENT" = 1 ] || die "jour d'événement (ou vérification impossible) : restauration refusée sans --incident."
    say "Restauration en mode INCIDENT, malgré le refus ci-dessus."
fi
read -r -p "Remettre $TARGET à l'état du $(manifest date) ? Tout ce qui a été saisi depuis sera hors service. Tapez le nom de l'instance : " answer || die "aucune réponse : restauration annulée."
[ "$answer" = "$TARGET" ] || die "restauration annulée."

OLD_SUFFIX="$(compose_value DATA_SUFFIX)"
OLD_RELEASE="$(compose_value RELEASE)"
NEW_SUFFIX="-r$(date +%Y%m%d%H%M%S)"
PENDING="$STATE/restauration.en-cours"
# La nouvelle paire doit être distincte de l'ancienne et ne pas exister.
[ "$NEW_SUFFIX" != "$OLD_SUFFIX" ] || die "nom de paire déjà utilisé : relancer."
for volume in mysql-data storage-app; do
    ! docker volume inspect "${PROJECT}_$volume$NEW_SUFFIX" >/dev/null 2>&1 || die "le volume ${PROJECT}_$volume$NEW_SUFFIX existe déjà : rien n'a été modifié."
done
write_pending() { # état ; écrit en une fois
    printf 'etat=%s\nancienne_paire=%s\nancienne_version=%s\nnouvelle_paire=%s\nnouvelle_version=%s\nsauvegarde=%s\n' \
        "$1" "$OLD_SUFFIX" "$OLD_RELEASE" "$NEW_SUFFIX" "$SRC_RELEASE" "$(basename "$SRC")" > "$PENDING.tmp" && mv "$PENDING.tmp" "$PENDING"
}

# Toute sortie avant la validation (erreur, Ctrl+C) remet l'ancienne paire.
DONE=0
on_exit() {
    local code=$?
    [ "$DONE" = 0 ] && [ -e "$PENDING" ] || exit "$code"
    trap '' INT TERM HUP PIPE
    say "Restauration interrompue ou en ÉCHEC : retour à l'ancienne paire base + fichiers, intacte."
    if undo_restore "$PENDING" >/dev/null 2>&1; then
        say "Rien n'a été perdu ; site FERMÉ. Après examen : bash $BASE/deploy/reopen.sh $TARGET."
        say "Copie incomplète à supprimer après examen : docker volume rm ${PROJECT}_mysql-data$NEW_SUFFIX ${PROJECT}_storage-app$NEW_SUFFIX"
    else
        say "ALERTE : retour automatique incomplet, site FERMÉ. Lancer : bash $BASE/deploy/restore.sh --annuler $TARGET."
    fi
    exit 1
}
trap on_exit EXIT
trap 'exit 143' INT TERM

maintenance_on || die "rien n'a été modifié."
stop_writers || die "arrêt des services en échec : rien n'a été remplacé, site FERMÉ."
dc stop mysql >/dev/null || die "arrêt de MySQL en échec : rien n'a été remplacé, site FERMÉ."

write_pending chargement || die "état de la restauration non enregistré : rien n'a été remplacé, site FERMÉ."
set_compose_values "DATA_SUFFIX=$NEW_SUFFIX" "RELEASE=$SRC_RELEASE" || die "configuration non écrite."
load_and_verify || die "chargement ou vérification en échec."
if [ "$CLEAR_JOBS" = 1 ]; then
    dc exec -T php php artisan queue:clear database --queue=default --force </dev/null || die "tâches restaurées non supprimées."
    dc exec -T php php artisan queue:clear database-imports --queue=imports --force </dev/null || die "tâches restaurées non supprimées."
fi
write_pending verifiee || die "validation non enregistrée."
DONE=1
say "Restauration de $TARGET vérifiée (version $SRC_RELEASE). Site encore FERMÉ, tâches de fond arrêtées."
say "Rouvrir : bash $BASE/deploy/reopen.sh $TARGET. Revenir aux données d'avant : bash $BASE/deploy/restore.sh --annuler $TARGET."
say "Ancienne paire conservée : ${PROJECT}_mysql-data$OLD_SUFFIX et ${PROJECT}_storage-app$OLD_SUFFIX (version $OLD_RELEASE). La supprimer seulement après le jour J."
