# PensionSetu

**Your retirement journey, simplified.**

*Developed by Qyverix Software Solutions · Proposed domain: `pensionsetu.qyverix.in`*

> **Independent Demonstration Prototype:** PensionSetu is an independent hackathon prototype inspired by **PFRDA Innovate4NPS Hackathon 2026 — Problem Statement 1 (Seamless Digital Pension Onboarding and KYC)**. It is **not** affiliated with, endorsed by, approved by, or certified by PFRDA or any government authority. All identities, documents, providers, and PRANs are fictional demonstration fixtures.

---

## Key Highlights

- **10-Step Guided Digital Pension Onboarding:** Language/accessibility, simulated consent-first KYC (Aadhaar OTP, DigiLocker, CKYC, Bank KYC, Manual), personal profile, address, dynamic document verification, bank IFSC & holder match, nominee with automatic minor-guardian detection, illustrative pension preferences, masked review + simulated e-sign, and idempotent payment + `DEMO-PRAN` + PDF acknowledgement.
- **On-Device Document Intelligence (Zero External AI):** Browser Web Worker image quality analysis (Laplacian blur sharpness, brightness, central glare hotspots, resolution, framing/completeness) paired with **locally hosted Tesseract.js** OCR assets (no CDN, no paid APIs, no external uploads).
- **Cross-Document Validation Engine ("Fix Before Submitting"):** Server-side structured rules with EN/TE/HI explanations, conservative fuzzy name matching, DOB year conflict detection (Lakshmi demo: `1986-08-15` vs `1985-08-15`), minor nominee guardian enforcement, OCR confidence warnings, allocation sum = 100%, and transparent `0–100` completeness Readiness Score.
- **Full Trilingual Experience (English · తెలుగు · हिन्दी):** Complete translations across landing, dashboards, wizard, validation messages, notifications, and contextual read-aloud guidance via browser speech synthesis with speed control and text fallback.
- **Three Role-Based Portals:** Citizen Dashboard, Verification Officer Portal (strictly assigned cases only, side-by-side comparison, private document streaming), and Administrator Portal (live DB analytics on 100+ synthetic records, officer assignment, consent & redacted audit logs, CSV/PDF exports).
- **Reproducible 24-Case Synthetic Rule-Engine Evaluation:** Live calculation comparing a 5-field Baseline (`4/16` detected, `8/8` valid passed) against PensionSetu rules (`14/16` detected, `8/8` valid passed, `0` false positives, with `2` documented matching-wrong-OCR limitation cases).
- **Offline-Friendly PWA & Privacy-First Security:** Zero sensitive KYC stored in `localStorage`, `IndexedDB`, or Service Worker caches; in-memory pending edits sync idempotently on reconnect.

---

## Quick Start (Docker Compose)

```bash
cp .env.example .env
# Edit .env values (set DEMO_MODE_ENABLED=true only for local demo)
docker compose up --build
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

## Demo Access

When `DEMO_MODE_ENABLED=true` in an isolated demo environment, dedicated one-click sandbox buttons on `/login` and `/demo` authenticate isolated demo accounts (`citizen`, `officer`, `admin`). No production credentials or bypasses exist. In production `.env.example`, `DEMO_MODE_ENABLED=false` by default and `/api/demo/*` returns `403`.

## Repository Layout

- `/frontend` — React 19, TypeScript (strict), Vite, Tailwind CSS, i18next, Recharts, PWA, local Tesseract.js OCR & Web Worker
- `/backend` — Laravel 12 REST API, Sanctum, DomPDF, Eloquent ORM, Policies, Mock Providers, Validation & Evaluation Engines
- `/demo-assets` — Python generator + watermarked fictional specimen PNGs (copied into `frontend/public/demo-assets`)
- `/infrastructure` — Dockerfiles, Caddy configs (`Caddyfile.local`, `Caddyfile.prod`), setup scripts, MariaDB init SQL
- `/docs` — Architecture, ER Diagram, Workflow, API Reference, Security/Privacy, Deployment, Troubleshooting, Evaluation Methodology, 3-Minute Demo Script
- `/tests/e2e` — Playwright end-to-end verification tests

## Documentation Index

- [System Architecture](docs/ARCHITECTURE.md)
- [Database ER Diagram](docs/DATABASE_ER.md)
- [Application Workflow](docs/WORKFLOW.md)
- [API Reference](docs/API.md)
- [Security & Privacy](docs/SECURITY_PRIVACY.md)
- [Deployment Guide (Ubuntu / Qyverix Cloud)](docs/DEPLOYMENT.md)
- [Evaluation Methodology & Results](docs/EVALUATION_METHODOLOGY.md)
- [3-Minute Hackathon Demo Guide](docs/THREE_MINUTE_DEMO.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
