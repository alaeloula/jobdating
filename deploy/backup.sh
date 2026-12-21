#!/usr/bin/env bash
# Sauvegarde d'une instance (T-01, plan v1.2, § 2.7), en root sur le serveur.
#
#   bash deploy/backup.sh recette|prod [--complet|--sans-interruption] [--sous-operation]
#
# --complet (défaut, chaque nuit) : site FERMÉ, php, workers et scheduler arrêtés, base et fichiers capturés
#   au même instant, puis redémarrage. RÉOUVERTURE SEULEMENT si l'application est de nouveau saine. Un JOUR
#   D'ÉVÉNEMENT (ou si la vérification est impossible), bascule d'office en --sans-interruption.
# --sans-interruption (le jour J) : aucune fermeture ; base cohérente, fichiers copiés juste après.
# --sous-operation (appel par deploy.sh) : l'appelant a déjà fermé le site et arrêté les services.
#
# Site DÉJÀ fermé par une autre opération (mise à jour en échec, restauration) : la capture a lieu, mais ni la
# fermeture ni l'état des services ne sont modifiés. Une sauvegarde ne rouvre jamais ce qu'elle n'a pas fermé.
#
# Sortie : backups/<horodatage>/ (db.sql.gpg, storage.tar.gpg, manifest.txt, SHA256SUMS), chiffrée et
# authentifiée par gpg, en flux (aucune copie en clair), publiée seulement si tout a réussi.
source "$(dirname "$0")/lib.sh"

[ $# -ge 1 ] || die "usage : backup.sh recette|prod [--complet|--sans-interruption] [--sous-operation]"
use_instance "$1"; shift
MODE=complet; SUB=0
for arg in "$@"; do
    case "$arg" in
        --complet) MODE=complet ;;
        --sans-interruption) MODE=sans-interruption ;;
        --sous-operation) SUB=1 ;;
        *) die "option inconnue : $arg" ;;
    esac
done
if [ "$SUB" = 1 ]; then
    lock_inherited || die "--sous-operation est réservé à deploy.sh (verrou de l'instance non hérité)."
fi
survive_disconnect
take_lock
no_pending_restore
check_space
PASS="$DIR/secrets/backup_passphrase"
[ -s "$PASS" ] || die "phrase de sauvegarde absente ($PASS)."
RELEASE="$(compose_value RELEASE)"

INHERITED=0
NOTE=""
if [ "$SUB" = 1 ]; then
    # Vérifié, pas supposé : site fermé et plus aucun service capable d'écrire.
    [ -e "$STATE/maintenance.on" ] || die "sous-opération refusée : le site n'est pas fermé."
    ACTIVE="$(writers_running)" || die "état des services illisible : sauvegarde refusée."
    [ -z "$ACTIVE" ] || die "sous-opération refusée, services encore actifs : $ACTIVE"
elif [ -e "$STATE/maintenance.on" ]; then
    INHERITED=1
    say "Site déjà FERMÉ par une autre opération : capture sans rien rouvrir ni redémarrer."
    ACTIVE="$(writers_running)" || die "état des services illisible : sauvegarde refusée."
    if [ -n "$ACTIVE" ]; then
        MODE=sans-interruption
        NOTE=" (site fermé mais services actifs : fichiers et base non garantis au même instant)"
        say "Services encore actifs ($ACTIVE) : capture en mode sans interruption."
    else
        NOTE=" (site déjà fermé)"
    fi
elif [ "$MODE" = complet ] && [ "$SUB" = 0 ] && ! maintenance_allowed >/dev/null 2>&1; then
    say "Jour d'événement (ou vérification impossible) : sauvegarde SANS interruption."
    MODE=sans-interruption
fi

STAMP="$(TZ=Africa/Casablanca date +%Y%m%d-%H%M%S)"
TMP="$DIR/backups/.en-cours-$STAMP"
OUT="$DIR/backups/$STAMP"
OWN=0          # 1 : fermeture prise par CETTE sauvegarde
RUNNING=""
mkdir -p "$TMP"; chmod 700 "$TMP"
encrypt() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASS" --symmetric --cipher-algo AES256 --output "$1"; }

# Redémarre ce que cette sauvegarde a arrêté ; rouvre seulement si l'application est saine.
reopen_own() {
    [ "$OWN" = 1 ] || return 0
    OWN=0
    # shellcheck disable=SC2086
    if dc start $RUNNING >/dev/null 2>&1 && wait_ready 120 && maintenance_off; then return 0; fi
    say "ALERTE : redémarrage non sain après la sauvegarde. Site laissé FERMÉ (deploy/reopen.sh $INSTANCE après correction)."
    return 1
}
on_exit() { local code=$?; rm -rf "$TMP"; reopen_own || code=1; exit "$code"; }
trap on_exit EXIT
trap 'exit 143' INT TERM

START=$(date +%s)
if [ "$MODE" = complet ] && [ "$SUB" = 0 ] && [ "$INHERITED" = 0 ]; then
    RUNNING="$(writers_running)" || die "état des services illisible : sauvegarde annulée."
    maintenance_on || die "sauvegarde annulée."
    OWN=1
    # Ensemble, chacun avec son délai (stop_grace_period) : requêtes et tâches en cours terminées.
    stop_writers || die "arrêt des services en échec : sauvegarde annulée."
fi

say "Sauvegarde $MODE de $INSTANCE (version $RELEASE)…"
dc exec -T mysql sh -c 'MYSQL_PWD="$(cat /run/secrets/mysql_password)" exec mysqldump -ujobdating --single-transaction --routines --triggers --no-tablespaces --hex-blob jobdating' </dev/null \
    | encrypt "$TMP/db.sql.gpg" || die "export de la base en échec."

# Fichiers privés (CV chiffrés, logos, imports), lus depuis le volume par un conteneur ponctuel.
docker run --rm --entrypoint tar -v "$(volume_name storage-app):/data:ro" "jobdating-php:$RELEASE" -C /data -cf - private \
    | encrypt "$TMP/storage.tar.gpg" || die "archive des fichiers en échec."

REOPENED=1
reopen_own || REOPENED=0
DURATION=$(( $(date +%s) - START ))
MODE="$MODE$NOTE"

cat > "$TMP/manifest.txt" <<MANIFEST
instance=$INSTANCE
version=$RELEASE
date=$STAMP (Africa/Casablanca)
mode=$MODE
duree_secondes=$DURATION
contenu=db.sql.gpg (mysqldump --single-transaction), storage.tar.gpg (storage/app/private)
cle_laravel=NON incluse : secrets/laravel_key de l'instance, gardée hors serveur, nécessaire pour lire les CV
MANIFEST
( cd "$TMP" && sha256sum db.sql.gpg storage.tar.gpg manifest.txt > SHA256SUMS )
mv "$TMP" "$OUT"
say "Sauvegarde publiée : $OUT ($DURATION s, mode $MODE)."

# Garde locale : 3 jours. Seuls les dossiers terminés, au nom conforme, sont concernés ; la plus récente
# sauvegarde n'est jamais supprimée, même ancienne.
LIMIT="$(TZ=Africa/Casablanca date -d '3 days ago' +%Y%m%d-%H%M%S)"
mapfile -t DONE < <(cd "$DIR/backups" && for d in */; do d="${d%/}"; if [[ "$d" =~ ^20[0-9]{6}-[0-9]{6}$ ]] && [ -s "$d/SHA256SUMS" ]; then echo "$d"; fi; done | sort)
LATEST="${DONE[${#DONE[@]}-1]}"
for d in "${DONE[@]}"; do
    if [[ "$d" < "$LIMIT" ]] && [ "$d" != "$LATEST" ]; then rm -rf "$DIR/backups/$d"; say "Sauvegarde expirée supprimée : $d"; fi
done

[ "$REOPENED" = 1 ] || die "sauvegarde publiée, mais le site est resté FERMÉ (voir l'alerte ci-dessus)."
