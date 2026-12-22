# Deployment Guide (Local Docker & Qyverix Panel)

## 1. Local Full-Stack Deployment

```bash
cp .env.example .env
# Edit passwords, then create the first admin (see below)
docker compose -f docker-compose.dev.yml up --build
```

Access:
- Web app + API (Caddy): `http://localhost:8080`
- Mailpit inbox: `http://localhost:8025`
- MariaDB host port: `127.0.0.1:3307`

## 2. Production on the Qyverix hosting panel (`pensionsetu.qyverix.in`)

Production is deployed by the Qyverix panel, not by hand. **Every push to `main` is a live deploy**: the GitHub webhook makes the panel fetch `main`, build `compose.yaml` and switch traffic once the new container is healthy.

How the panel runs the site:
- It uses `compose.yaml` (the dev stack lives in `docker-compose.dev.yml` so the panel never picks it up).
- The public service must be called `web`. It is one FrankenPHP image that serves the built SPA and the Laravel API on container port 8000. `worker` (queue) and `scheduler` use the same image with a different `CONTAINER_ROLE`.
- The panel adds `compose.override.yaml`, publishing `web` on `127.0.0.1:9600-9605`, health-checks it, then writes the host Caddy vhost (`/etc/caddy/sites/pensionsetu.qyverix.in.caddy`) with TLS. Do not edit host Caddy or that vhost by hand.
- Containers use `network_mode: bridge`, reaching host MariaDB and the mail relay at `172.17.0.1`.
- On boot the `web` container runs migrations (locked once `cache_locks` exists), seeds reference data and caches config.

### One-time setup (already done for pensionsetu.qyverix.in)

1. **Database.** Create `app_pensionsetu` with user `app_pensionsetu` granted on `localhost` and `172.17.%` (the panel's DB tool does this). Logins from the host's own LAN address are rejected by design; containers connect as `app_pensionsetu@172.17.%`.
2. **Site environment.** Copy `.env.production.example` to `~/apps/pensionsetu/.env` on the server, `chmod 600`, fill in `DB_PASSWORD` and generate `APP_KEY` there:
   ```bash
   echo "APP_KEY=base64:$(openssl rand -base64 32)"
   ```
   Never commit this file. If a `.env` ever appears at the repository root, the panel copies it over the site file on deploy.
3. **First administrator.**
   ```bash
   docker exec -it qyx-pensionsetu-web-1 php artisan pensionsetu:create-admin you@example.org --name="Your Name"
   ```

### Checking a deploy

```bash
tail -n 40 ~/apps/pensionsetu/deploy.log        # look for "==== SUCCESS" after the latest "==== deploy"
docker ps --filter name=qyx-pensionsetu          # web, worker, scheduler should be healthy
docker logs --tail 50 qyx-pensionsetu-web-1
```

## 3. Go-Live Checklist

Real applicants must not be onboarded until every item below is done.

1. **Licensed integrations.** All four external integrations ship as `mock` drivers that accept any input. In production they refuse to start (`RuntimeException` on first use) unless `PENSIONSETU_ALLOW_SIMULATED_PROVIDERS=true`. Implement and bind real adapters in `AppServiceProvider::DRIVERS`:
   - `IdentityProviderInterface`: Aadhaar e-KYC through a licensed KUA/AUA (two-step OTP), DigiLocker and CKYC (CERSAI).
   - `BankVerificationProviderInterface`: penny-drop or account-validation API.
   - `PaymentGatewayInterface`: payment aggregator with server-side verification and webhooks.
   - `CraProviderInterface`: Central Recordkeeping Agency subscriber registration (PRAN issuance), normally through a PFRDA-registered Point of Presence.
2. **SMS and email.** Set `PENSIONSETU_SMS_DRIVER` to a DLT-registered SMS provider (the `log` driver does not deliver OTPs) and configure `MAIL_*`.
3. **IFSC directory.** Import the RBI/NPCI bank-branch master: `php artisan pensionsetu:import-ifsc /path/ifsc.csv`, the admin upload (`POST /api/admin/ifsc/import`), or mount the file and set `PENSIONSETU_IFSC_CSV`. Refresh it monthly.
4. **Fund managers.** Check `config/pensionsetu.php` → `fund_managers` against PFRDA's current list of registered Pension Fund Managers.
5. **Legal.** Have `PENSIONSETU_DISCLAIMER`, the consent text and the declaration wording reviewed by counsel (DPDP Act 2023, Aadhaar Act, PFRDA regulations).
6. **Old sandbox data.** On databases created by earlier versions, run `php artisan pensionsetu:purge-demo-data` (dry run), then add `--force`.
7. **Health.** `GET /api/public/health` must report `status: ok` with no `warnings`.
