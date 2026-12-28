#!/usr/bin/env bash
# Recette joignable par son NOM DE DOMAINE (T-01), derrière le relais HTTPS de l'établissement. En root sur le serveur.
#
#   bash deploy/acces-domaine.sh ouvrir <domaine> <adresse IP du serveur> <adresse IP du relais>
#   bash deploy/acces-domaine.sh fermer
#
# RECETTE SEULEMENT (données fictives). Parcours : visiteur → Cloudflare (HTTPS) → relais → port 80 du serveur.
# Seuls le relais et le serveur lui-même obtiennent une réponse ; tout autre appelant voit sa connexion fermée.
# L'adresse du visiteur vient de CF-Connecting-IP, accepté seulement depuis le relais : sans elle, tous les
# visiteurs partageraient la même limite d'essais de connexion.
# Le trajet relais → serveur n'est pas chiffré : à valider avec le responsable avant la production.
#
# « fermer » remet les réglages précédents. Un seul accès à la fois avec deploy/acces-interne.sh.
source "$(dirname "$0")/lib.sh"

ACTION="${1:-}"
use_instance recette
[ -s "$DIR/compose.env" ] || die "recette non installée."
OVERRIDE="$DIR/compose.override.yml"
CONF="$DIR/domaine.conf"
BEFORE="$DIR/domaine.avant"
KEYS="APP_URL FRONTEND_URL SANCTUM_STATEFUL_DOMAINS SESSION_SECURE_COOKIE"

# Remplace des lignes « CLÉ=valeur » de app.env, en une seule écriture (aucune autre ligne modifiée).
set_env_values() { # CLÉ=valeur…
    local tmp="$DIR/.app.env.domaine" line pair out
    ( umask 077
      while IFS= read -r line || [ -n "$line" ]; do
          out="$line"
          for pair in "$@"; do case "$line" in "${pair%%=*}="*) out="$pair" ;; esac; done
          printf '%s\n' "$out"
      done < "$DIR/app.env" > "$tmp" ) || return 1
    check_app_env "$tmp" staging || { rm -f "$tmp"; return 1; }
    for pair in "$@"; do grep -qxF -- "$pair" "$tmp" || { rm -f "$tmp"; echo "Ligne ${pair%%=*} absente de app.env." >&2; return 1; }; done
    mv "$tmp" "$DIR/app.env"
}
restore_env() { local lines; mapfile -t lines < "$BEFORE"; set_env_values "${lines[@]}"; }
# Le site d'abord, puis les tâches de fond (elles écrivent les liens des e-mails) : si un import est en cours,
# son arrêt est attendu (11 minutes au plus) sans couper le site.
apply() {
    dc up -d --force-recreate --no-deps php web >/dev/null && wait_ready 120 || return 1
    dc up -d --force-recreate --no-deps worker-default worker-imports scheduler >/dev/null
}

case "$ACTION" in
ouvrir)
    DOMAIN="${2:-}"; IP="${3:-}"; RELAY="${4:-}"
    USAGE="usage : acces-domaine.sh ouvrir <domaine> <IP du serveur> <IP du relais>"
    [[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die "$USAGE"
    for a in "$IP" "$RELAY"; do [[ "$a" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die "$USAGE"; done
    [ "$IP" != "$RELAY" ] || die "le relais et le serveur ont la même adresse."
    ip -4 -o addr show 2>/dev/null | grep -qF " $IP/" || die "l'adresse $IP n'est pas celle de cette machine."
    [ ! -e "$OVERRIDE" ] && [ ! -e "$BEFORE" ] || die "un accès est déjà ouvert : le fermer d'abord (acces-interne.sh fermer, ou acces-domaine.sh fermer)."
    [ -z "$(ss -tln "sport = :80" | tail -n +2)" ] || die "le port 80 est déjà utilisé sur cette machine."
    survive_disconnect
    take_lock
    no_pending_restore
    [ ! -e "$STATE/maintenance.on" ] || die "le site est fermé : le rouvrir d'abord (reopen.sh)."
    sed -e "s|@DOMAINE@|$DOMAIN|g" -e "s|@SERVEUR@|$IP|g" -e "s|@RELAIS@|$RELAY|g" -e "s|@PASSERELLE@|$(compose_value NETWORK_GATEWAY)|g" > "$CONF" <<'NGINX'
# Écrit par deploy/acces-domaine.sh : domaine public derrière le relais, recette seulement.
# $realip_remote_addr : adresse RÉELLE de la connexion, avant lecture de CF-Connecting-IP.
geo $realip_remote_addr $jd_relais { default 0; @RELAIS@ 1; @SERVEUR@ 1; @PASSERELLE@ 1; }
server { listen 82 default_server; server_name _; return 444; }
server {
    listen 82;
    server_name @DOMAINE@;
    if ($jd_relais = 0) { return 444; }
    set_real_ip_from @RELAIS@;
    real_ip_header CF-Connecting-IP;
    root /usr/share/nginx/html;
    client_max_body_size 8m;
    set $jd_php php:9000;
    # Le visiteur est toujours en HTTPS (redirection faite par Cloudflare).
    set $jd_https on;
    set $jd_port 443;
    set $jd_hsts "";
    include /etc/nginx/conf.d/jobdating-common.inc;
}
NGINX
    chmod 644 "$CONF"
    ( umask 077; for k in $KEYS; do printf '%s=%s\n' "$k" "$(env_value "$DIR/app.env" "$k" || true)"; done > "$BEFORE" )
    cat > "$OVERRIDE" <<YAML
# Écrit par deploy/acces-domaine.sh ; supprimé par « fermer ».
services:
  web:
    ports:
      - "$IP:80:82"
    volumes:
      - $CONF:/etc/nginx/conf.d/domaine.conf:ro
YAML
    if ! set_env_values "APP_URL=https://$DOMAIN" "FRONTEND_URL=https://$DOMAIN" "SANCTUM_STATEFUL_DOMAINS=$DOMAIN,localhost:$(compose_value PORT_SSH)" "SESSION_SECURE_COOKIE=true" \
        || ! apply || ! curl -fs -o /dev/null -m 10 -H "Host: $DOMAIN" "http://$IP/up"; then
        rm -f "$OVERRIDE"; restore_env || true; apply || true
        rm -f "$CONF" "$BEFORE"
        die "ouverture en échec : configuration précédente remise."
    fi
    say "Domaine ACCEPTÉ : https://$DOMAIN (relais $RELAY)."
    code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$DOMAIN/up" || true)"
    if [ "$code" = 200 ]; then say "Essai par Internet : RÉUSSI."; else say "Essai par Internet depuis ce serveur : code $code. Essayer depuis un téléphone."; fi
    say "Fermer : bash $BASE/deploy/acces-domaine.sh fermer"
    ;;
fermer)
    [ -e "$BEFORE" ] || { echo "Le domaine n'est pas ouvert."; exit 0; }
    survive_disconnect
    take_lock
    rm -f "$OVERRIDE"
    restore_env || die "réglages de app.env non remis : voir $BEFORE."
    apply || die "domaine fermé, mais tous les services ne sont pas revenus : bash $BASE/deploy/jd.sh recette ps"
    rm -f "$CONF" "$BEFORE"
    [ -z "$(ss -tln "sport = :80" | tail -n +2)" ] || die "le port 80 est ENCORE ouvert."
    say "Domaine FERMÉ."
    ;;
*) die "usage : acces-domaine.sh ouvrir <domaine> <IP du serveur> <IP du relais> | fermer" ;;
esac
