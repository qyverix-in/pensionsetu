# PensionSetu production image — one container serves the citizen web app (built SPA)
# AND the Laravel API on a single port, so it fits the Qyverix hosting panel's
# "compose stack" model: one public service called `web`, published by the panel on
# the site's 127.0.0.1 port block and fronted by the host Caddy (TLS, HSTS, logs).
#
# The same image runs the queue worker and the scheduler (CONTAINER_ROLE).

# ---------------------------------------------------------------- 1. web app (Vite)
FROM node:22-alpine AS spa
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json* ./
# postinstall copies the on-device OCR engine into public/tesseract, so it needs its script.
COPY frontend/scripts ./scripts
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ARG VITE_API_BASE_URL=/api
ARG VITE_APP_NAME=PensionSetu
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_APP_NAME=$VITE_APP_NAME
RUN npm run build

# ---------------------------------------------------------------- 2. PHP dependencies
FROM composer:2 AS vendor
WORKDIR /app
COPY backend/composer.json backend/composer.lock* ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction --ignore-platform-reqs

# ---------------------------------------------------------------- 3. runtime
FROM dunglas/frankenphp:1-php8.4-alpine

# libcap: strip FrankenPHP's cap_net_bind_service file capability — we listen on :8000 and the
# containers run with cap_drop: ALL, under which a file-capability binary cannot exec.
RUN apk add --no-cache bash curl libcap \
    && (setcap -r /usr/local/bin/frankenphp 2>/dev/null || true) \
    && install-php-extensions pdo_mysql mbstring exif pcntl bcmath gd zip intl opcache

RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && { \
        echo 'opcache.enable=1'; \
        echo 'opcache.enable_cli=0'; \
        echo 'opcache.memory_consumption=128'; \
        echo 'opcache.max_accelerated_files=20000'; \
        echo 'opcache.validate_timestamps=0'; \
        echo 'expose_php=Off'; \
        echo 'upload_max_filesize=8M'; \
        echo 'post_max_size=10M'; \
        echo 'memory_limit=256M'; \
    } > "$PHP_INI_DIR/conf.d/zz-pensionsetu.ini"

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html
COPY --from=vendor /app/vendor ./vendor
COPY backend/ ./
RUN rm -f .env database/database.sqlite \
    && composer dump-autoload --optimize --no-dev --classmap-authoritative \
    && mkdir -p storage/app/private/documents storage/framework/cache storage/framework/sessions \
                storage/framework/views storage/logs bootstrap/cache

# Built SPA lives outside Laravel's public/ so index.html never shadows index.php.
COPY --from=spa /app/dist /var/www/spa
COPY infrastructure/docker/web/Caddyfile /etc/caddy/Caddyfile
COPY infrastructure/docker/backend/entrypoint.sh /usr/local/bin/entrypoint.sh

RUN chmod +x /usr/local/bin/entrypoint.sh \
    && addgroup -g 1000 appgroup \
    && adduser -D -u 1000 -G appgroup appuser \
    && mkdir -p /tmp/caddy-data /tmp/caddy-config /run/pensionsetu-voice \
    && chown -R appuser:appgroup storage bootstrap/cache /tmp/caddy-data /tmp/caddy-config /run/pensionsetu-voice

ENV XDG_DATA_HOME=/tmp/caddy-data \
    XDG_CONFIG_HOME=/tmp/caddy-config \
    SERVER_NAME=:8000

USER appuser
EXPOSE 8000

# Worker / scheduler containers have no HTTP listener: they report healthy by role.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=5 \
    CMD sh -c 'if [ "${CONTAINER_ROLE:-app}" != "app" ]; then exit 0; fi; curl -fsS http://127.0.0.1:8000/up >/dev/null'

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["frankenphp", "run", "--config", "/etc/caddy/Caddyfile"]
