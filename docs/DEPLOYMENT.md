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
3. **First administrator.** Either with a password:
   ```bash
   docker exec -it qyx-pensionsetu-web-1 php artisan pensionsetu:create-admin you@example.org --name="Your Name"
   ```
   or, once SMS works, sign-in by code only (no password exists until one is set through "Forgot password"):
   ```bash
   docker exec qyx-pensionsetu-web-1 php artisan pensionsetu:create-admin you@example.org --name="Your Name" --mobile=9XXXXXXXXX --code-only
   ```
4. **Officers.** In the Admin Portal → Users & Roles → *Add staff member*: name, work e-mail, their own mobile, role. They get one SMS and sign in with "Sign-in code". Someone who already has an account is promoted with the role selector in the list instead.

### SMS

Sign-in codes, status updates and reminders all go through the Qyverix SMS Gateway (`PENSIONSETU_SMS_DRIVER=qyverix`, `SMS_GATEWAY_KEY` in the site `.env` only). Gateway priority: sign-in codes 1, staff welcome 3, status updates 5, reminders 8.

- **Status updates** (`StatusSms`): officer asks for a change, officer has a question, officer approved, PRAN ready, registration complete, profile reminder, unfinished form. Fixed texts in the citizen's language with only the site address: never the officer's comment, a name, PRAN or reference number. Citizens can switch them off in Settings; `PENSIONSETU_SMS_NOTIFICATIONS=false` turns them off for everyone. Sign-in codes are unaffected.
- **Unfinished forms** (`pensionsetu:draft-reminders`, daily 10:30): one reminder after 3 idle days and one after 7, restarting if the citizen comes back; forms idle over 14 days are left alone. Dry run: `php artisan pensionsetu:draft-reminders --dry-run`.
- English texts fit one SMS; Telugu and Hindi use two parts each. The gateway's daily limit for the product applies to all of these together.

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
2. **SMS and email.** `PENSIONSETU_SMS_DRIVER=qyverix` with a live gateway key (see *SMS* above; the `log` driver delivers nothing). For citizen volume, move the gateway to a DLT-registered sender. Configure `MAIL_*`.
3. **IFSC directory.** Import the RBI/NPCI bank-branch master: `php artisan pensionsetu:import-ifsc /path/ifsc.csv`, the admin upload (`POST /api/admin/ifsc/import`), or mount the file and set `PENSIONSETU_IFSC_CSV`. Refresh it monthly.
4. **Fund managers.** Check `config/pensionsetu.php` → `fund_managers` against PFRDA's current list of registered Pension Fund Managers.
5. **Legal.** Have `PENSIONSETU_DISCLAIMER`, the consent text and the declaration wording reviewed by counsel (DPDP Act 2023, Aadhaar Act, PFRDA regulations).
6. **Old sandbox data.** On databases created by earlier versions, run `php artisan pensionsetu:purge-demo-data` (dry run), then add `--force`.
7. **Health.** `GET /api/public/health` must report `status: ok` with no `warnings`.

## Server voice (read-aloud)

English and Hindi read-aloud use the Qyverix server voice: Kokoro-82M in the `ai-model`
stack, reached through the Qyverix AI API (`POST {PENSIONSETU_VOICE_URL}/voice/speech`).
Nothing goes to a third party. Telugu, offline use and any failure fall back to the
device's own voices.

1. The AI API must point at Kokoro: `QYVERIX_TTS_ENDPOINT_URL=http://tts:8880` in
   `~/apps/ai-model/.env` (then redeploy ai-model).
2. Create an API key in the Qyverix AI console with the `conversation:read` scope and put it
   in `~/apps/pensionsetu/.env` as `PENSIONSETU_VOICE_KEY=qv_...` (never in git).
3. Apply with the panel's `docker compose ... up -d` for pensionsetu.
   `curl https://pensionsetu.qyverix.in/api/voice` then shows `"available": true`.

Telugu has its own voice in this stack: the `voice-te` service runs Piper (open source,
GPL-3.0 engine) with two CC-BY-4.0 Telugu voices, Padmavathi and Venkatesh (trained by
PravalX on AI4Bharat IndicVoices-R; credited in the voice picker). Models are fetched at a
pinned Hugging Face revision and checked by SHA-256 at build time. The container is on the
default bridge like the others; at start it writes its address and a fresh random token to
the `voice-run` volume, which only `web` mounts (read-only), so no other container can use it
and no port is published. If it is down, Telugu simply falls back to the device voice.
Limits: 2 CPUs, 768 MB; about one second per sentence.

Spoken sentences are cached in the web container (`storage/framework/cache/voice`), keyed
by language, voice, speed and text. Only on-screen instructions are sent, never what a
citizen typed. The text is not logged.
