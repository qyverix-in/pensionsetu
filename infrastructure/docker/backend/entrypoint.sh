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

# Only the primary web container migrates/seeds; worker & scheduler containers skip it.
if [ "${CONTAINER_ROLE:-app}" = "app" ]; then
  # --isolated takes a cache lock, so scaled-out web replicas never migrate concurrently.
  # On a brand-new database the lock table (cache_locks) is itself created by the
  # migrations, so the first boot runs them once without the lock.
  HAS_LOCKS=$(php artisan tinker --execute='echo Schema::hasTable("cache_locks") ? "HAS_LOCK_TABLE" : "NO_LOCK_TABLE";' 2>/dev/null || true)
  if echo "$HAS_LOCKS" | grep -q HAS_LOCK_TABLE; then
    php artisan migrate --force --isolated --no-interaction
  else
    php artisan migrate --force --no-interaction
  fi

  # Reference data (roles, settings, evaluation dataset) is required in every environment.
  php artisan db:seed --class='Database\Seeders\BaselineSeeder' --force --no-interaction

  # Load / refresh the IFSC directory when a CSV is mounted (e.g. the RBI bank-branch master).
  if [ -n "${PENSIONSETU_IFSC_CSV:-}" ] && [ -f "$PENSIONSETU_IFSC_CSV" ]; then
    php artisan pensionsetu:import-ifsc "$PENSIONSETU_IFSC_CSV" --no-interaction || true
  fi

  # Bootstrap the first administrator from secrets, if provided and not yet created.
  if [ -n "${PENSIONSETU_ADMIN_EMAIL:-}" ] && [ -n "${PENSIONSETU_ADMIN_PASSWORD:-}" ]; then
    php artisan pensionsetu:create-admin "$PENSIONSETU_ADMIN_EMAIL" --password="$PENSIONSETU_ADMIN_PASSWORD" --no-interaction || true
  fi
fi

if [ "${APP_ENV:-production}" = "production" ]; then
  php artisan config:cache
  php artisan route:cache
  php artisan view:cache
fi

exec "$@"
