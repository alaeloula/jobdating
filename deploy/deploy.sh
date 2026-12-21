#!/usr/bin/env bash
# Mise à jour d'une instance (T-01, plan v1.2, § 2.7), en root sur le serveur.
#
#   bash deploy/deploy.sh recette|prod <commit>
#
# Fermeture persistante (Nginx → 503) ; réouverture seulement si tout a réussi.
#   1. verrou ; refus un jour d'événement (ou si la vérification est impossible) ; images présentes ;
#   2. confirmation : CI et E2E du commit réussies sur main ;
#   3. fermeture ; arrêt GRACIEUX de php (requêtes en cours terminées), des workers et du scheduler ;
#   4. sauvegarde complète (sous-opération : le site reste fermé) ;
#   5. migrations, puis droits des rôles, par un conteneur ponctuel de la NOUVELLE image, avec le compte propriétaire ;
#   6. php et web recréés, santé vérifiée, PUIS tâches de fond ;
#   7. réouverture.
# Échec avant 5 : dernière version saine relancée. Échec à 5 ou après : SITE LAISSÉ FERMÉ et tâches de fond
# arrêtées, décision de l'opérateur (docs/DEPLOIEMENT.md, § 5).
source "$(dirname "$0")/lib.sh"

[ $# -eq 2 ] || die "usage : deploy.sh recette|prod <commit>"
use_instance "$1"
NEW="$2"
[ -s "$DIR/compose.env" ] || die "instance $INSTANCE non installée (install.sh)."
survive_disconnect
take_lock
no_pending_restore
check_space
images_exist "$NEW" || die "images jobdating-php/web:$NEW absentes (deploy/load.sh d'abord)."
CURRENT="$(compose_value RELEASE)"
OLD="$(cat "$STATE/derniere-version-saine" 2>/dev/null || echo "$CURRENT")"
WAS_CLOSED=0; [ ! -e "$STATE/maintenance.on" ] || WAS_CLOSED=1
[ "$NEW" != "$CURRENT" ] || [ "$WAS_CLOSED" = 1 ] || die "la version $NEW est déjà en service."

maintenance_allowed || die "mise à jour refusée (voir le message ci-dessus)."

read -r -p "La CI et l'E2E du commit $NEW ont-elles réussi sur main ? Tapez « oui » : " answer || die "aucune réponse : mise à jour annulée."
[ "$answer" = "oui" ] || die "mise à jour annulée."

say "Mise à jour de $INSTANCE : $CURRENT → $NEW."
back_to_old() {
    set_compose_value RELEASE "$CURRENT"
    if [ "$WAS_CLOSED" = 1 ]; then
        say "Échec avant la migration ($1). Le site était déjà fermé : il le RESTE, rien n'a été relancé."
        exit 1
    fi
    say "Échec avant la migration ($1) : retour à la version $CURRENT."
    if dc up -d >/dev/null 2>&1 && wait_ready 180 && maintenance_off; then :; else say "Version $CURRENT non saine ou réouverture impossible : site laissé FERMÉ."; fi
    exit 1
}
stay_closed() {
    stop_writers || say "ALERTE : des services tournent encore (deploy/jd.sh $INSTANCE ps)."
    say "ÉCHEC À LA MIGRATION OU APRÈS ($1). Site laissé FERMÉ, tâches de fond arrêtées. Dernière version saine : $OLD. Voir docs/DEPLOIEMENT.md, § 5."
    exit 1
}

maintenance_on || die "mise à jour annulée, rien n'a changé."
# Ensemble, chacun avec son délai (stop_grace_period) : requêtes et tâches en cours terminées.
stop_writers || back_to_old "arrêt des services"
bash "$BASE/deploy/backup.sh" "$INSTANCE" --complet --sous-operation || back_to_old "sauvegarde"

set_compose_value RELEASE "$NEW"
ensure_app_account || back_to_old "compte de l'application"
owner_artisan migrate --force || stay_closed "migration en échec ou partielle"
# Rôles et permissions du code (relançable) : sans cela, un nouvel écran resterait interdit à tous.
owner_artisan db:seed --class=RolesAndPermissionsSeeder --force || stay_closed "droits des rôles"

dc up -d --remove-orphans php web >/dev/null || stay_closed "démarrage"
wait_ready 180 || stay_closed "contrôle complet (santé, migrations, audit)"
dc up -d --remove-orphans >/dev/null || stay_closed "démarrage des tâches de fond"
echo "$NEW" > "$STATE/derniere-version-saine"
maintenance_off || die "version $NEW saine, mais site toujours FERMÉ : bash $BASE/deploy/reopen.sh $INSTANCE."
say "Mise à jour réussie : $INSTANCE en version $NEW."

# Nettoyage : jamais une version en service (toutes instances), la précédente, ni celle d'une sauvegarde gardée.
KEEP="$(protected_releases; echo "$OLD"; echo "$NEW")"
for repo in jobdating-php jobdating-web; do
    { docker image ls "$repo" --format '{{.Tag}}' || true; } | while read -r tag; do
        echo "$KEEP" | grep -qxF "$tag" || docker image rm "$repo:$tag" >/dev/null 2>&1 || true
    done
done
