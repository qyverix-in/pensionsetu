# Deployment Guide (Local Docker & Ubuntu / Qyverix Cloud)

## 1. Local Full-Stack Deployment

```bash
cp .env.example .env
# Edit passwords and set DEMO_MODE_ENABLED=true only for local demo
docker compose up --build
```

Access:
- Web app + API (Caddy): `http://localhost:8080`
- Mailpit inbox: `http://localhost:8025`
- MariaDB host port: `127.0.0.1:3307`

## 2. Ubuntu Server Production Deployment (`pensionsetu.qyverix.in`)

`docker-compose.prod.yml` is designed for an existing Ubuntu server running Docker, Caddy, and MariaDB **without overwriting existing server configs**.

1. Copy `.env.example` to `.env`, set:
   - `APP_ENV=production`
   - `APP_DEBUG=false`
   - `DEMO_MODE_ENABLED=false` (unless launching an explicitly isolated public hackathon sandbox)
   - `VITE_DEMO_MODE_ENABLED=false`
   - Strong `APP_KEY` (`openssl rand -base64 32` prefixed with `base64:`), `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
   - `EXTERNAL_PROXY_NETWORK=<existing_caddy_network>`
2. Run:
   ```bash
   ./infrastructure/scripts/setup-ubuntu.sh prod
   ```
   (Add `--profile bundled-db` only if you want Compose to run a dedicated MariaDB container.)
3. **Merge** the site block from `infrastructure/Caddyfile.prod` into your existing server Caddyfile (do NOT replace the entire file), then reload Caddy cleanly: `caddy reload --config /etc/caddy/Caddyfile`.
4. Optional manual GitHub Actions deploy workflow: `.github/workflows/deploy.yml` runs ONLY on manual `workflow_dispatch` with confirmation string `DEPLOY` and secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, `DEPLOY_SSH_KEY`.
