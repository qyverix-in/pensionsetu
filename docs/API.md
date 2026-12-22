# REST API Reference

Base URL: `/api` (proxied in Vite dev server and Caddy). All authenticated endpoints require Sanctum session cookies or `Authorization: Bearer <token>`.

## Public Endpoints
| Method | Path | Description |
|---|---|---|
| `GET` | `/public/config` | Public app metadata & `demo_mode_enabled` flag |
| `GET` | `/public/health` | Health & DB connectivity check |
| `GET` | `/public/ifsc` | Fictional demo IFSC directory |
| `GET` | `/public/ifsc/{code}` | Lookup demo IFSC bank & branch |
| `GET` | `/public/evaluation/latest` | Sanitized latest 24-case synthetic evaluation run |

## Authentication (Rate Limited)
| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/register` | Register citizen account |
| `POST` | `/auth/login` | Email/password login |
| `POST` | `/auth/otp/request` | Generate simulated 6-digit OTP (hashed in DB) |
| `POST` | `/auth/otp/verify` | Verify simulated OTP |
| `POST` | `/auth/forgot-password` | Non-enumerating password reset request (Mailpit in Docker) |
| `GET` | `/auth/me` | Current authenticated user |
| `PATCH` | `/auth/preferences` | Update preferred language & accessibility settings |
| `GET` | `/auth/login-history` | Recent login activity |
| `POST` | `/auth/logout` | Revoke current token |
| `POST` | `/auth/logout-all` | Revoke all user tokens |

## Isolated Demo Endpoints (`DEMO_MODE_ENABLED=true` only; returns `403` otherwise)
| Method | Path | Description |
|---|---|---|
| `POST` | `/demo/session` | Authenticate isolated `citizen`, `officer`, or `admin` demo user |
| `GET` | `/demo/scenarios` | List the 8 guided demo scenarios + seeded UUIDs |
| `POST` | `/demo/reset` | Reset ONLY `is_demo=true` demo scenario applications |

## Citizen & Onboarding
| Method | Path | Description |
|---|---|---|
| `GET` | `/citizen/dashboard` | Live dashboard apps, notifications, consents |
| `POST` | `/applications` | Create new draft application |
| `GET` | `/applications/{uuid}` | Fetch full masked application (owner / assigned officer / admin) |
| `PUT` | `/applications/{uuid}/step` | Idempotent step save + server validation |
| `POST` | `/applications/{uuid}/validate` | Re-run cross-document validation engine |
| `POST` | `/applications/{uuid}/verify-identity` | Simulated KYC provider (consent required) |
| `POST` | `/applications/{uuid}/verify-bank` | Demo IFSC + holder name similarity check |
| `POST` | `/applications/{uuid}/documents` | Upload validated image into private storage |
| `POST` | `/applications/{uuid}/documents/{docUuid}/extraction` | Save local OCR results & explicit user confirmation |
| `GET` | `/documents/{docUuid}/content` | Authorized private document stream |
| `POST` | `/applications/{uuid}/request-human-review` | Escalate application to assigned officer |
| `POST` | `/applications/{uuid}/submit` | Simulated e-sign + payment (idempotent) + DEMO-PRAN |
| `GET` | `/applications/{uuid}/acknowledgement` | Download DomPDF acknowledgement PDF |
| `POST` | `/notifications/read-all` | Mark notifications read |
| `PATCH` | `/consents/{id}/toggle` | Grant or revoke consent record |

## Verification Officer (`role:officer,admin`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/officer/cases` | Search/filter assigned cases only (for officers) |
| `GET` | `/officer/cases/{uuid}` | Detailed case view with internal comments & doc metadata |
| `POST` | `/officer/cases/{uuid}/action` | `request_correction`, `request_replacement`, `approve_demo`, `return_clarification`, `resolve_flag`, `add_comment` |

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
| `GET` | `/admin/evaluation/runs` | List historical evaluation runs |
