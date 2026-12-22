# Security & Privacy Controls

## Implemented Controls

- **Authentication & Sessions:** Laravel Sanctum token & cookie support, bcrypt/Argon password hashing via Laravel `hashed` cast, session encryption enabled (`SESSION_ENCRYPT=true`), expiration, login history, logout from all sessions, and route rate limiting (`throttle:20,1` on auth, `30,1` on uploads/demo).
- **Authorization (RBAC + Ownership):** Role middleware (`role:officer,admin`, `role:admin`) and `ApplicationPolicy` strictly enforce that citizens access only their own applications and officers access only actively/previously assigned cases.
- **Database Field Encryption & Masking:** Sensitive identity, contact, bank account, and OCR raw text columns are encrypted at rest via Laravel `Crypt` (`encrypted` cast). API responses expose only masked references (`XXXXXX0001`, `XXXX XXXX 4821`).
- **Private Document Storage:** Uploaded specimen images are verified via `getimagesizefromstring()`, hashed with SHA-256, and stored outside `public/` on the `local` private disk (`storage/app/private/documents/`). Previews stream exclusively through authorized `/api/documents/{uuid}/content`.
- **Zero Sensitive Browser Storage:** Neither `localStorage`, `IndexedDB`, nor Workbox Service Worker caches store KYC payloads, OTPs, tokens, or `/api/*` responses. Only UI language (`ps_ui_lang`) and display accessibility flags (`ps_a11y`) are stored locally.
- **Redacted Audit Logging:** `AuditLogger::redact()` recursively scrubs `password`, `otp`, `token`, `account_number`, `raw_text`, `mobile`, `email`, `pan`, and `fetched_payload`.
- **Security Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, and `Cache-Control: no-store, private` on API responses.
- **Demo Mode Safety:** `DEMO_MODE_ENABLED=false` by default in `.env.example`. When disabled, `/api/demo/*` returns `403`. Never log raw OTPs or credentials.
- **Data Retention & Cleanup:** Configurable `PENSIONSETU_DEMO_RETENTION_DAYS` plus isolated `POST /api/demo/reset` clearing only `is_demo=true` records.
