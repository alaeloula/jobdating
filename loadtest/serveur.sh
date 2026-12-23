#!/usr/bin/env bash
# Serveur simulé du test de charge (T-51), sur le PC (Git Bash + Docker Desktop). Données fictives.
#
#   bash loadtest/serveur.sh installer <version>   images jobdating-php/web:<version> et deploy/out/jobdating-scripts-<version>.tar
#   bash loadtest/serveur.sh lancer <scénario> <n° d'essai>
#   bash loadtest/serveur.sh sql "<requête>"
#   bash loadtest/serveur.sh supprimer
#
# Mêmes images, mêmes scripts et mêmes limites de mémoire que le vrai serveur, bridés à 6 processeurs (comme lui).
# Le programme de charge tourne sur les 6 autres. Images : bash deploy/build.sh (voir docs/DEPLOIEMENT.md).
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."
B=/opt/jobdating-charge
SRV=jobdating-charge-serveur
OUT=loadtest/resultats
SERVEUR_CPU=0-5
CHARGE_CPU=6-11
dans() { docker exec -i "$SRV" bash -c "$1"; }
jd() { dans "bash $B/deploy/jd.sh recette $1"; }
brider() { docker update --cpuset-cpus "$SERVEUR_CPU" $(docker ps -q --filter label=com.docker.compose.project=jobdating-recette) >/dev/null; }

case "${1:-}" in
installer)
    [ -z "$(docker volume ls -q | grep '^jobdating-recette' || true)" ] || { echo "Une installation « recette » existe déjà sur ce PC : supprimer d'abord."; exit 1; }
    docker run -d --name "$SRV" --network host -v /var/run/docker.sock:/var/run/docker.sock -v "$B:$B" -e "JOBDATING_BASE=$B" -e JOBDATING_MIN_FREE_MB=500 jobdating-qualif sleep infinity >/dev/null
    dans "tar -xf - -C $B" < "deploy/out/jobdating-scripts-$2.tar"
    dans "bash $B/deploy/install.sh recette $2 > /tmp/installation.log 2>&1 || { tail -20 /tmp/installation.log; exit 1; }"
    # Entrée publique fictive : même chemin que derrière le tunnel (HTTPS, cookies sécurisés, adresse du visiteur).
    dans "sed -i 's|^PUBLIC_HOST=.*|PUBLIC_HOST=charge.test|' $B/recette/compose.env
          sed -i 's|^APP_URL=.*|APP_URL=https://charge.test|; s|^FRONTEND_URL=.*|FRONTEND_URL=https://charge.test|; s|^SANCTUM_STATEFUL_DOMAINS=.*|SANCTUM_STATEFUL_DOMAINS=charge.test|; s|^SESSION_SECURE_COOKIE=.*|SESSION_SECURE_COOKIE=true|' $B/recette/app.env
          head -c 24 /dev/urandom | base64 | tr -d '/+=\n' > /tmp/mot-de-passe"
    jd "up -d --force-recreate --wait" >/dev/null 2>&1
    brider
    dans "bash $B/deploy/jd.sh recette exec -T -e CHARGE_MOT_DE_PASSE=\"\$(cat /tmp/mot-de-passe)\" php php" < loadtest/donnees.php
    ;;
lancer)
    mkdir -p "$OUT"
    name="$2-$3"
    brider
    jd "exec -T php php artisan cache:clear" >/dev/null </dev/null
    since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    ( while sleep 5; do docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' 2>/dev/null | grep jobdating-recette || true; done > "$OUT/$name.ressources" ) & sampler=$!
    trap 'kill $sampler 2>/dev/null || true' EXIT
    docker run --rm -i --network host --cpuset-cpus "$CHARGE_CPU" -e "CHARGE_MOT_DE_PASSE=$(dans 'cat /tmp/mot-de-passe')" -e "CHARGE_DUREE=${CHARGE_DUREE:-300}" \
        -v "$(pwd -W 2>/dev/null || pwd)/loadtest:/charge" node:24-alpine node /charge/charge.mjs "$2" "/charge/resultats/$name.json" | tee "$OUT/$name.txt"
    kill $sampler 2>/dev/null || true
    echo "--- ressources (maximum)"
    awk '{ gsub("%","",$2); if ($2+0 > cpu[$1]+0) cpu[$1]=$2; split($3,m,/[A-Z]/); v=$3; if (v ~ /GiB/) x=v*1024; else x=v+0; if (x > mem[$1]) mem[$1]=x } END { for (n in cpu) printf "%-36s %6.0f %% CPU  %6.0f Mio\n", n, cpu[n], mem[n] }' "$OUT/$name.ressources" | sort | tee -a "$OUT/$name.txt"
    echo "--- saturation PHP : $(docker logs --since "$since" jobdating-recette-php-1 2>&1 | grep -c 'max_children' || true) avertissement(s) max_children" | tee -a "$OUT/$name.txt"
    ;;
sql) echo "$2" | dans "bash $B/deploy/jd.sh recette exec -T mysql sh -c 'MYSQL_PWD=\"\$(cat /run/secrets/mysql_password)\" mysql -N -ujobdating jobdating'" ;;
supprimer)
    jd "down -v" >/dev/null 2>&1 </dev/null || true
    dans "rm -rf $B/recette $B/deploy $B/docker-compose.prod.yml" || true
    docker rm -f "$SRV" >/dev/null
    docker volume ls -q | grep '^jobdating-recette' || echo "serveur simulé supprimé"
    ;;
*) sed -n 2,12p "$0"; exit 1 ;;
esac
