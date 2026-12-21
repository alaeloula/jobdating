#!/usr/bin/env bash
# Commande Docker Compose d'une instance NOMMÉE (T-01) : évite d'agir sur la mauvaise installation.
#   bash /opt/jobdating/deploy/jd.sh recette|prod|restore <commande compose…>     ex. : jd.sh prod ps
source "$(dirname "$0")/lib.sh"
[ $# -ge 2 ] || die "usage : jd.sh recette|prod|restore <commande docker compose>"
use_instance "$1"; shift
[ -s "$DIR/compose.env" ] || die "instance $INSTANCE non installée."
dc "$@"
