#!/usr/bin/env bash
# Accès TEMPORAIRE à la recette par l'adresse interne du serveur, ports 80 et 443 (T-01), en root sur le serveur.
#
#   bash deploy/acces-interne.sh ouvrir <adresse IP du serveur>     → http://<adresse IP> et https://<adresse IP>
#   bash deploy/acces-interne.sh fermer
#
# RECETTE SEULEMENT (données fictives). HTTP : les mots de passe circulent en clair sur le réseau interne. HTTPS :
# chiffré, avec un certificat AUTO-SIGNÉ (30 jours) : aucune autorité ne certifie une adresse privée, donc le
# navigateur affiche un avertissement ; l'empreinte affichée permet de vérifier que c'est bien notre serveur.
# Docker publie ces ports SANS passer par le pare-feu du serveur : tout réseau qui atteint la machine y accède.
# À fermer avant la bascule en production.
#
# Écrit compose.override.yml, interne.conf, un certificat et sa clé dans le dossier de l'instance (lus par deploy/lib.sh et Nginx) et
# ajoute l'adresse aux origines acceptées par l'application. « fermer » remet tout comme avant.
source "$(dirname "$0")/lib.sh"

ACTION="${1:-}"
use_instance recette
[ -s "$DIR/compose.env" ] || die "recette non installée."
OVERRIDE="$DIR/compose.override.yml"
CONF="$DIR/interne.conf"
CERT="$DIR/interne.crt"
KEY="$DIR/secrets/interne.key"
port_free() { [ -z "$(ss -tln "sport = :$1" | tail -n +2)" ]; }

# Remplace la liste des origines acceptées, en une seule écriture (aucune autre ligne modifiée).
set_origins() {
    local tmp="$DIR/.app.env.origines" line
    ( umask 077
      while IFS= read -r line || [ -n "$line" ]; do
          case "$line" in SANCTUM_STATEFUL_DOMAINS=*) printf 'SANCTUM_STATEFUL_DOMAINS=%s\n' "$1" ;; *) printf '%s\n' "$line" ;; esac
      done < "$DIR/app.env" > "$tmp" ) || return 1
    check_app_env "$tmp" staging || { rm -f "$tmp"; return 1; }
    mv "$tmp" "$DIR/app.env"
}
apply() { dc up -d --force-recreate php web >/dev/null && wait_ready 120; }
origins_without() { env_value "$DIR/app.env" SANCTUM_STATEFUL_DOMAINS | tr ',' '\n' | { grep -vxF "$1" || true; } | paste -sd, -; }

case "$ACTION" in
ouvrir)
    IP="${2:-}"
    [[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die "usage : acces-interne.sh ouvrir <adresse IP>"
    ip -4 -o addr show 2>/dev/null | grep -qF " $IP/" || die "l'adresse $IP n'est pas celle de cette machine."
    [ ! -e "$OVERRIDE" ] || die "déjà ouvert : fermer d'abord."
    for port in 80 443; do port_free $port || die "le port $port est déjà utilisé sur cette machine."; done
    [ "$(env_value "$DIR/app.env" SESSION_SECURE_COOKIE || true)" = false ] || die "cookies réservés au HTTPS (domaine déjà en service) : la connexion en HTTP serait impossible."
    survive_disconnect
    take_lock
    no_pending_restore
    [ ! -e "$STATE/maintenance.on" ] || die "le site est fermé : le rouvrir d'abord (reopen.sh)."
    ( umask 077; openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 30 -subj "/CN=JobDating recette" \
        -addext "subjectAltName=IP:$IP" -keyout "$KEY" -out "$CERT" 2>/dev/null ) || die "création du certificat en échec."
    chmod 644 "$CERT"
    sed "s|@ADRESSE@|$IP|g" > "$CONF" <<'NGINX'
# Écrit par deploy/acces-interne.sh : accès temporaire en HTTP (82) et HTTPS (83), recette seulement.
ssl_certificate /etc/nginx/interne.crt;
ssl_certificate_key /etc/nginx/interne.key;
ssl_protocols TLSv1.2 TLSv1.3;
server { listen 82 default_server; listen 83 ssl default_server; server_name _; return 444; }
server {
    listen 82;
    server_name @ADRESSE@;
    # Aucun en-tête de visiteur pris en compte : l'adresse est celle de la connexion.
    root /usr/share/nginx/html;
    client_max_body_size 8m;
    set $jd_php php:9000;
    set $jd_https "";
    set $jd_port 80;
    set $jd_hsts "";
    include /etc/nginx/conf.d/jobdating-common.inc;
}
server {
    listen 83 ssl;
    server_name @ADRESSE@;
    root /usr/share/nginx/html;
    client_max_body_size 8m;
    set $jd_php php:9000;
    set $jd_https on;
    set $jd_port 443;
    # Jamais de HSTS ici : avec un certificat auto-signé, il rendrait l'adresse inaccessible.
    set $jd_hsts "";
    include /etc/nginx/conf.d/jobdating-common.inc;
}
NGINX
    chmod 644 "$CONF"
    cat > "$OVERRIDE" <<YAML
# Écrit par deploy/acces-interne.sh ; supprimé par « fermer ».
services:
  web:
    ports:
      - "$IP:80:82"
      - "$IP:443:83"
    volumes:
      - $CONF:/etc/nginx/conf.d/interne.conf:ro
      - $CERT:/etc/nginx/interne.crt:ro
      - $KEY:/etc/nginx/interne.key:ro
YAML
    REST="$(origins_without "$IP")"
    set_origins "${REST:+$REST,}$IP" || { rm -f "$OVERRIDE" "$CONF" "$CERT" "$KEY"; die "origines non modifiées, accès non ouvert."; }
    # Le certificat est contrôlé pour de vrai (--cacert) : bonne adresse et bonne clé.
    if ! apply || ! curl -fs -o /dev/null -m 10 "http://$IP/" || ! curl -fs -o /dev/null -m 10 --cacert "$CERT" "https://$IP/"; then
        rm -f "$OVERRIDE"; set_origins "$REST" || true; apply || true
        rm -f "$CONF" "$CERT" "$KEY"
        die "accès interne en échec : configuration précédente remise."
    fi
    say "Accès interne OUVERT : https://$IP (avertissement du navigateur normal) et http://$IP (sans chiffrement)."
    say "Empreinte SHA-256 du certificat : $(openssl x509 -in "$CERT" -noout -fingerprint -sha256 | cut -d= -f2)"
    say "Fermer : bash $BASE/deploy/acces-interne.sh fermer"
    ;;
fermer)
    [ -e "$OVERRIDE" ] || { echo "L'accès interne n'est pas ouvert."; exit 0; }
    survive_disconnect
    take_lock
    IP="$(sed -n 's/^      - "\([0-9.]*\):80:82"$/\1/p' "$OVERRIDE")"
    rm -f "$OVERRIDE"
    [ -z "$IP" ] || set_origins "$(origins_without "$IP")" || say "Origine $IP à retirer à la main de app.env."
    apply || die "accès fermé, mais application non saine : bash $BASE/deploy/jd.sh recette ps"
    rm -f "$CONF" "$CERT" "$KEY"
    for port in 80 443; do port_free $port || die "le port $port est ENCORE ouvert."; done
    say "Accès interne FERMÉ."
    ;;
*) die "usage : acces-interne.sh ouvrir <adresse IP> | fermer" ;;
esac
