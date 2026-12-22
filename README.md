# PensionSetu

**Your retirement journey, simplified.**

*Developed by Qyverix Software Solutions · Proposed domain: `pensionsetu.qyverix.in`*

> PensionSetu is operated by Qyverix Software Solutions and is **not** affiliated with, endorsed by, approved by, or certified by PFRDA or any government authority. Before onboarding real applicants, complete the [go-live checklist](docs/DEPLOYMENT.md#3-go-live-checklist): the bundled identity, bank, payment and CRA integrations are simulators that refuse to run in production until licensed adapters are bound.

---

## Key Highlights

- **10-Step Guided Digital Pension Onboarding:** Language/accessibility, consent-first KYC (Aadhaar, DigiLocker, CKYC, Bank KYC, or document upload with officer review), personal profile, address, dynamic document verification, bank IFSC & holder match, nominee with automatic minor-guardian detection, Pension Fund Manager & investment choice, masked review + declaration, and idempotent payment → CRA PRAN issuance + PDF acknowledgement.
- **On-Device Document Intelligence (Zero External AI):** Browser Web Worker image quality analysis (Laplacian blur sharpness, brightness, central glare hotspots, resolution, framing/completeness) paired with **locally hosted Tesseract.js** OCR assets (no CDN, no paid APIs, no external uploads).
- **Cross-Document Validation Engine ("Fix Before Submitting"):** Server-side structured rules with EN/TE/HI explanations, conservative fuzzy name matching, DOB conflict detection between the form and the KYC record or ID document, minor nominee guardian enforcement, OCR confidence warnings, allocation sum = 100%, and transparent `0–100` completeness Readiness Score.
- **Full Trilingual Experience (English · తెలుగు · हिन्दी):** Complete translations across landing, dashboards, wizard, validation messages, notifications, and contextual read-aloud guidance via browser speech synthesis with speed control and text fallback.
- **Three Role-Based Portals:** Citizen Dashboard, Verification Officer Portal (strictly assigned cases only, side-by-side comparison, private document streaming), and Administrator Portal (live analytics, user & officer management, IFSC import, consent & redacted audit logs, CSV/PDF exports).
- **Rule-Engine Regression Benchmark (admin-only):** A fixed 24-case synthetic test set comparing a 5-field Baseline (`4/16` detected, `8/8` valid passed) against PensionSetu rules (`14/16` detected, `8/8` valid passed, `0` false positives, with `2` documented matching-wrong-OCR limitation cases).
- **Offline-Friendly PWA & Privacy-First Security:** Zero sensitive KYC stored in `localStorage`, `IndexedDB`, or Service Worker caches; in-memory pending edits sync idempotently on reconnect.

---

## Quick Start (Docker Compose)

```bash
cp .env.example .env
# Edit .env values; set PENSIONSETU_ADMIN_EMAIL / PENSIONSETU_ADMIN_PASSWORD for the first admin
docker compose -f docker-compose.dev.yml up --build
```

- Application (via Caddy): `http://localhost:8080`
- Mailpit local inbox: `http://localhost:8025`
- MariaDB (local port): `127.0.0.1:3307`

## Quick Start (Native Windows / Linux)

Windows PowerShell:
```powershell
.\infrastructure\scripts\setup-windows.ps1
```

Manual native servers:
```powershell
# Terminal 1 — Laravel API (SQLite or MariaDB)
cd backend
php artisan serve --host=127.0.0.1 --port=8000

# Terminal 2 — Vite Frontend
cd frontend
npm run dev
```

Frontend: `http://127.0.0.1:5173` (proxies `/api` to `http://127.0.0.1:8000`).

---

## Accounts & Reference Data

- **Citizens** register at `/register` or sign in with a mobile OTP.
- **First administrator:** `php artisan pensionsetu:create-admin admin@example.org` (prompts for a strong password), or set `PENSIONSETU_ADMIN_EMAIL` / `PENSIONSETU_ADMIN_PASSWORD` for Docker. Admins promote officers from the Admin portal.
- **IFSC directory:** `php artisan pensionsetu:import-ifsc /path/to/ifsc.csv` (columns `IFSC, BANK, BRANCH, CITY, STATE`), or upload it in the Admin portal.
- **Upgrading an old sandbox database:** `php artisan pensionsetu:purge-demo-data --force` removes leftover sandbox users, applications and fictional banks.

## Repository Layout

- `/frontend` — React 19, TypeScript (strict), Vite, Tailwind CSS, i18next, Recharts, PWA, local Tesseract.js OCR & Web Worker
- `/backend` — Laravel 12 REST API, Sanctum, DomPDF, Eloquent ORM, Policies, Mock Providers, Validation & Evaluation Engines
- `/infrastructure` — Dockerfiles (`docker/web` is the production image), local Caddy config, MariaDB init SQL
- `compose.yaml` — production stack for the Qyverix panel (push to `main` deploys); `docker-compose.dev.yml` — local stack
- `/docs` — Architecture, ER Diagram, Workflow, API Reference, Security/Privacy, Deployment, Troubleshooting, Evaluation Methodology
- `/tests/e2e` — Playwright end-to-end verification tests

## Documentation Index

- [System Architecture](docs/ARCHITECTURE.md)
- [Database ER Diagram](docs/DATABASE_ER.md)
- [Application Workflow](docs/WORKFLOW.md)
- [API Reference](docs/API.md)
- [Security & Privacy](docs/SECURITY_PRIVACY.md)
- [Deployment Guide (Qyverix panel)](docs/DEPLOYMENT.md)
- [Offline use (PWA)](docs/OFFLINE.md)
- [Evaluation Methodology & Results](docs/EVALUATION_METHODOLOGY.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
