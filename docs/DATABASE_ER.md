# Database ER Diagram

PensionSetu uses a normalized relational schema compatible with **MariaDB 10.4+/11.4**, **MySQL 8+**, **phpMyAdmin**, and **SQLite** (39 total tables across RBAC, onboarding domain, workflow, security audit, and synthetic evaluation).

```mermaid
erDiagram
    roles ||--o{ users : assigns
    roles ||--o{ role_permission : grants
    permissions ||--o{ role_permission : belongs
    users ||--o{ applications : owns
    users ||--o{ login_histories : logs
    users ||--o{ consents : grants
    users ||--o{ notifications : receives
    users ||--o{ officer_assignments : assigned

    applications ||--|| applicant_profiles : has
    applications ||--o{ addresses : has
    applications ||--o{ identity_verifications : tracks
    applications ||--o{ documents : stores
    documents ||--o| document_extractions : extracts
    applications ||--o{ validation_results : flags
    applications ||--|| bank_details : verifies
    applications ||--o{ nominees : designates
    nominees ||--o| guardian_details : requires_if_minor
    applications ||--|| pension_preferences : configures
    applications ||--o{ contributions : records
    contributions ||--o{ payment_transactions : settles
    applications ||--o{ application_status_history : audits
    applications ||--o{ officer_assignments : routes
    applications ||--o{ review_comments : discusses
    applications ||--o{ correction_requests : requests
    applications ||--o{ application_checkpoints : saves

    evaluation_runs ||--o{ evaluation_results : produces
    evaluation_cases ||--o{ evaluation_results : tested_by
```

## Key Integrity & Privacy Features

- Sensitive columns (`mobile_encrypted`, `email_encrypted`, `pan_reference_encrypted`, `reference_encrypted`, `fetched_payload_encrypted`, `raw_text_encrypted`, `account_number_encrypted`) use Laravel `encrypted` casts.
- Non-sensitive masked display columns (`mobile_masked`, `email_masked`, `account_masked`) power API responses so raw PII is never leaked.
- Idempotency uniqueness constraints on `payment_transactions.idempotency_key`, `application_checkpoints.idempotency_key`, and `applications.demo_pran`.
- Evaluation dataset (`evaluation_cases`, `evaluation_runs`, `evaluation_results`) is stored strictly separate from the 102 synthetic dashboard applications.
