#!/bin/sh
set -e

mkdir -p storage/app/private/documents storage/framework/cache storage/framework/sessions storage/framework/views storage/logs

if [ -z "$APP_KEY" ] && [ -f .env ]; then
  if ! grep -q "^APP_KEY=base64:" .env; then
    php artisan key:generate --force --no-interaction || true
  fi
fi

if [ "${DB_CONNECTION:-mariadb}" = "mariadb" ] || [ "${DB_CONNECTION}" = "mysql" ]; then
  echo "Waiting for database ${DB_HOST}:${DB_PORT}..."
  for i in $(seq 1 30); do
    if php -r "try { new PDO('mysql:host=' . getenv('DB_HOST') . ';port=' . (getenv('DB_PORT') ?: 3306) . ';dbname=' . getenv('DB_DATABASE'), getenv('DB_USERNAME'), getenv('DB_PASSWORD')); echo 'ok'; } catch (Throwable \$e) { exit(1); }" >/dev/null 2>&1; then
      break
    fi
    sleep 2
  done
fi

php artisan migrate --force --no-interaction

if [ "${DEMO_MODE_ENABLED:-false}" = "true" ] || [ "${RUN_SEED_ON_BOOT:-false}" = "true" ]; then
  php artisan db:seed --force --no-interaction
fi

if [ "${APP_ENV:-production}" = "production" ]; then
  php artisan config:cache
  php artisan route:cache
  php artisan view:cache
fi

exec "$@"
