#!/bin/sh
# Point d'entrée des conteneurs PHP (T-01, plan v1.2, § 2.1) : caches Laravel refaits DANS ce conteneur,
# avec la configuration effective reçue, puis la commande demandée (php-fpm, worker, scheduler, artisan).
# En cas d'échec, la sortie d'Artisan est affichée (docker logs) et le conteneur s'arrête.
set -eu
cd /var/www/html
if [ "${JOBDATING_SKIP_OPTIMIZE:-0}" != "1" ]; then
    # `artisan optimize` inclut view:cache, qui échoue sans dossier resources/views (écran React).
    commands="config:cache route:cache event:cache"
    if [ -d resources/views ]; then commands="$commands view:cache"; fi
    for command in $commands; do
        if ! output="$(php artisan "$command" --no-interaction 2>&1)"; then
            echo "Démarrage impossible : php artisan $command" >&2
            echo "$output" >&2
            exit 1
        fi
    done
fi
exec "$@"
