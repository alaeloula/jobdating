#!/usr/bin/env bash
# Réouverture d'une instance laissée FERMÉE (mise à jour en échec, restauration), après vérification.
#   bash /opt/jobdating/deploy/reopen.sh recette|prod
# Contrôle la santé AVANT de relancer les tâches de fond et de rouvrir ; reste fermé au moindre échec.
source "$(dirname "$0")/lib.sh"
[ $# -eq 1 ] || die "usage : reopen.sh recette|prod"
use_instance "$1"
[ -e "$STATE/maintenance.on" ] || { echo "Le site $INSTANCE n'est pas fermé."; exit 0; }
survive_disconnect
take_lock
no_pending_restore
[ ! -e "$STATE/restauration.en-cours" ] || [ "$(compose_value DATA_SUFFIX)" = "$(restore_state nouvelle_paire)" ] \
    || die "la paire en service n'est pas celle qui a été vérifiée : bash $BASE/deploy/restore.sh --annuler $INSTANCE."
# D'abord sans rien démarrer : une version qui ne correspond pas à la base est refusée tout de suite.
owner_artisan health:check --audit-obligatoire || die "contrôle complet en échec (migrations, audit, fichiers) : site laissé FERMÉ."
dc up -d php web >/dev/null
wait_ready 180 || die "application non saine : site laissé FERMÉ."
dc up -d >/dev/null
wait_app 60 || die "application non saine après le démarrage des tâches : site laissé FERMÉ."
compose_value RELEASE > "$STATE/derniere-version-saine"
maintenance_off || die "site toujours FERMÉ."
# Garde la trace de la paire précédente (retour possible : restore.sh --annuler).
[ ! -e "$STATE/restauration.en-cours" ] || mv "$STATE/restauration.en-cours" "$STATE/restauration.terminee"
