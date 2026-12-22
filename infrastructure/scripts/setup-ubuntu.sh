#!/usr/bin/env bash
set -euo pipefail

# PensionSetu Ubuntu Server Setup Script
# Does NOT modify existing system Caddy or MariaDB configurations.

echo "== PensionSetu Ubuntu Setup =="

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker is not installed. Install Docker Engine and Compose plugin first." >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. Edit database passwords, APP_KEY, and domain settings before starting."
fi

if ! grep -q "^APP_KEY=base64:" .env; then
  RANDOM_KEY=$(openssl rand -base64 32)
  sed -i "s|^APP_KEY=.*|APP_KEY=base64:${RANDOM_KEY}|" .env
  echo "Generated APP_KEY in .env"
fi

if [ "${1:-local}" = "prod" ]; then
  echo "Starting production stack (without overwriting external Caddy/MariaDB)..."
  docker compose -f docker-compose.prod.yml build
  docker compose -f docker-compose.prod.yml up -d
  echo "Review infrastructure/Caddyfile.prod and safely merge the site block into your existing Caddy config."
else
  echo "Starting local Docker Compose stack..."
  docker compose up --build -d
  echo "App available at http://localhost:8080 (Mailpit: http://localhost:8025)"
fi
