# REST API Reference

Base URL: `/api` (proxied in Vite dev server and Caddy). All authenticated endpoints require Sanctum session cookies or `Authorization: Bearer <token>`.

## Public Endpoints
| Method | Path | Description |
|---|---|---|
| `GET` | `/public/config` | Public app metadata, Pension Fund Managers, minimum contribution, disclaimer |
| `GET` | `/public/health` | Health & DB connectivity check |
| `GET` | `/public/ifsc` | IFSC directory (imported with `pensionsetu:import-ifsc`) |
| `GET` | `/public/ifsc/{code}` | Look up bank & branch for an IFSC |

## Authentication (Rate Limited)
| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/register` | Register citizen account |
| `POST` | `/auth/login` | Email/password login |
| `POST` | `/auth/otp/request` | Send a random 6-digit OTP by SMS (hashed in DB; cooldown + hourly cap) |
| `POST` | `/auth/otp/verify` | Verify OTP (max 5 attempts) |
| `POST` | `/auth/forgot-password` | Non-enumerating password reset request (Mailpit in Docker) |
| `GET` | `/auth/me` | Current authenticated user |
| `PATCH` | `/auth/preferences` | Update preferred language & accessibility settings |
| `GET` | `/auth/login-history` | Recent login activity |
| `POST` | `/auth/logout` | Revoke current token |
| `POST` | `/auth/logout-all` | Revoke all user tokens |

## Citizen & Onboarding
| Method | Path | Description |
|---|---|---|
| `GET` | `/citizen/dashboard` | Live dashboard apps, notifications, consents |
| `POST` | `/applications` | Create new draft application |
| `GET` | `/applications/{uuid}` | Fetch full masked application (owner / assigned officer / admin) |
| `PUT` | `/applications/{uuid}/step` | Idempotent step save + server validation |
| `POST` | `/applications/{uuid}/validate` | Re-run cross-document validation engine |
| `POST` | `/applications/{uuid}/verify-identity` | KYC via configured identity provider: `provider`, `reference` (Aadhaar/VID or CKYC no.), `consent_granted` |
| `POST` | `/applications/{uuid}/verify-bank` | IFSC lookup + account holder name match via configured bank provider |
| `POST` | `/applications/{uuid}/documents` | Upload validated image into private storage |
| `POST` | `/applications/{uuid}/documents/{docUuid}/extraction` | Save local OCR results & explicit user confirmation |
| `GET` | `/documents/{docUuid}/content` | Authorized private document stream |
| `POST` | `/applications/{uuid}/request-human-review` | Escalate application to assigned officer |
| `POST` | `/applications/{uuid}/submit` | Declaration + payment (`upi`/`netbanking`/`card`, `Idempotency-Key` header) + CRA PRAN issuance |
| `GET` | `/applications/{uuid}/acknowledgement` | Download DomPDF acknowledgement PDF |
| `POST` | `/notifications/read-all` | Mark notifications read |
| `PATCH` | `/consents/{id}/toggle` | Grant or revoke consent record |

## Verification Officer (`role:officer,admin`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/officer/cases` | Search/filter assigned cases only (for officers) |
| `GET` | `/officer/cases/{uuid}` | Detailed case view with internal comments & doc metadata |
| `POST` | `/officer/cases/{uuid}/action` | `request_correction`, `request_replacement`, `approve`, `return_clarification`, `resolve_flag`, `add_comment` |

## Administrator (`role:admin`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/admin/analytics` | Live SQL KPIs, charts, officer workload, doc quality |
| `GET` | `/admin/users` | Users & roles list |
| `PATCH` | `/admin/users/{id}/role` | Update role |
| `POST` | `/admin/applications/{uuid}/assign` | Assign officer to application |
| `GET` | `/admin/consents` | Consent record ledger |
| `GET` | `/admin/audit-logs` | Redacted audit trail |
| `GET` / `PATCH` | `/admin/settings` / `/admin/settings/{key}` | System settings |
| `GET` | `/admin/export/csv` | Stream CSV export |
| `GET` | `/admin/export/pdf` | Download DomPDF summary report |
| `POST` | `/admin/evaluation/run` | Re-execute 24-case synthetic evaluation |
| `GET` | `/admin/evaluation/latest` | Latest rule-engine regression benchmark run |
| `POST` | `/admin/ifsc/import` | Upload an IFSC master CSV (`file`) |
| `GET` | `/admin/evaluation/runs` | List historical evaluation runs |
