# syntax=docker/dockerfile:1
# Image PHP de production (T-01, plan v1.2, § 2.1). Contexte : backend/ d'une COPIE PROPRE du commit
# (deploy/build.sh) et backend/.dockerignore en liste blanche. Même image pour php-fpm, les deux workers
# et le scheduler (seule la commande change). Ne contient aucun secret : la configuration arrive par
# l'environnement du conteneur.

FROM php:8.4-fpm-bookworm AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends libicu-dev libzip-dev unzip \
    && docker-php-ext-install pdo_mysql intl zip pcntl opcache \
    && apt-get purge -y --auto-remove libicu-dev libzip-dev \
    && apt-get install -y --no-install-recommends libicu72 libzip4 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=jobdating-config php.ini /usr/local/etc/php/conf.d/zz-jobdating.ini
COPY --from=jobdating-config www.conf /usr/local/etc/php-fpm.d/zz-jobdating.conf
WORKDIR /var/www/html

# Dépendances et chargeur de classes, avec le vrai PHP et ses extensions (scripts Composer compris).
FROM base AS build
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
ENV COMPOSER_HOME=/tmp/composer
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction --no-progress
COPY . .
RUN mkdir -p bootstrap/cache storage/app/private storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs \
    && composer dump-autoload --optimize --no-dev --no-interaction \
    && composer check-platform-reqs --no-dev \
    && php -m | grep -qiE '^(intl|pdo_mysql|zip|pcntl|Zend OPcache)$' \
    && rm -rf /tmp/composer

FROM base
COPY --from=build --chown=www-data:www-data /var/www/html /var/www/html
COPY --from=jobdating-config --chmod=755 entrypoint.sh /usr/local/bin/jobdating-entrypoint
USER www-data
ENTRYPOINT ["jobdating-entrypoint"]
CMD ["php-fpm"]
