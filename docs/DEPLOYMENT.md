# Deployment Guide (Local Docker & Ubuntu / Qyverix Cloud)

## 1. Local Full-Stack Deployment

```bash
cp .env.example .env
# Edit passwords, then create the first admin (see below)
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
   - `PENSIONSETU_ADMIN_EMAIL` / `PENSIONSETU_ADMIN_PASSWORD` for the first administrator (remove after first boot)
   - Strong `APP_KEY` (`openssl rand -base64 32` prefixed with `base64:`), `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
   - `EXTERNAL_PROXY_NETWORK=<existing_caddy_network>`
2. Run:
   ```bash
   ./infrastructure/scripts/setup-ubuntu.sh prod
   ```
   (Add `--profile bundled-db` only if you want Compose to run a dedicated MariaDB container.)
3. **Merge** the site block from `infrastructure/Caddyfile.prod` into your existing server Caddyfile (do NOT replace the entire file), then reload Caddy cleanly: `caddy reload --config /etc/caddy/Caddyfile`.
4. Optional manual GitHub Actions deploy workflow: `.github/workflows/deploy.yml` runs ONLY on manual `workflow_dispatch` with confirmation string `DEPLOY` and secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, `DEPLOY_SSH_KEY`.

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
