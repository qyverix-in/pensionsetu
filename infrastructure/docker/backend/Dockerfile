# PensionSetu Laravel API — production image.
# FrankenPHP (Caddy + embedded PHP) replaces `php artisan serve`, which is a single-threaded
# development server. It still listens on plain HTTP :8000, so upstream Caddy config is unchanged.
FROM dunglas/frankenphp:1-php8.4-alpine AS base

RUN apk add --no-cache bash curl mariadb-client \
    && install-php-extensions pdo_mysql pdo_sqlite mbstring exif pcntl bcmath gd zip intl opcache

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Production PHP settings: OPcache on, no error display, sane upload limits.
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && { \
        echo 'opcache.enable=1'; \
        echo 'opcache.memory_consumption=192'; \
        echo 'opcache.max_accelerated_files=20000'; \
        echo 'opcache.validate_timestamps=0'; \
        echo 'expose_php=Off'; \
        echo 'upload_max_filesize=8M'; \
        echo 'post_max_size=10M'; \
        echo 'memory_limit=256M'; \
    } > "$PHP_INI_DIR/conf.d/zz-pensionsetu.ini"

WORKDIR /var/www/html

COPY backend/composer.json backend/composer.lock* ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction

COPY backend/ ./
RUN rm -f .env database/database.sqlite \
    && composer dump-autoload --optimize --no-dev \
    && mkdir -p storage/app/private/documents storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && addgroup -g 1000 appgroup \
    && adduser -D -u 1000 -G appgroup appuser \
    && mkdir -p /tmp/caddy-data /tmp/caddy-config \
    && chown -R appuser:appgroup storage bootstrap/cache /tmp/caddy-data /tmp/caddy-config

COPY infrastructure/docker/backend/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

# Non-root Caddy needs writable state directories.
ENV XDG_DATA_HOME=/tmp/caddy-data \
    XDG_CONFIG_HOME=/tmp/caddy-config

USER appuser

EXPOSE 8000

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
# Web role. Worker / scheduler containers override CMD (see docker-compose.prod.yml).
CMD ["frankenphp", "php-server", "--root", "public/", "--listen", ":8000"]
