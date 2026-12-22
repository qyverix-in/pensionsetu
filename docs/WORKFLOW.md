# Application Workflow

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> correction_required : Validation rule flags issue
    draft --> ready_to_submit : Readiness >= 90% and zero blockers
    correction_required --> ready_to_submit : Citizen fixes field or document
    correction_required --> under_officer_review : Citizen requests human review
    ready_to_submit --> under_officer_review : Optional officer check
    ready_to_submit --> payment_pending : Payment declined
    payment_pending --> registration_completed : Retry payment succeeds + CRA issues PRAN
    ready_to_submit --> registration_completed : Payment succeeds + CRA issues PRAN
    under_officer_review --> correction_required : Officer requests correction or replacement
    under_officer_review --> returned_for_clarification : Officer returns for clarification
    returned_for_clarification --> under_officer_review : Citizen resubmits clarification
    under_officer_review --> ready_to_submit : Officer approves verification
    draft --> withdrawn : Applicant withdraws
    ready_to_submit --> withdrawn : Applicant withdraws
```

## End-to-End Guarantees

- **Backward Navigation & Server Autosave:** Every step persists server-side checkpoints with idempotency keys.
- **Offline Recovery:** Disconnected clients hold edits strictly in React memory (never writing KYC data to browser storage), display the last confirmed server checkpoint timestamp, and automatically retry when back online.
- **Officer Collaboration:** Status transitions automatically record `application_status_history`, write redacted `audit_logs`, and push trilingual citizen `notifications`.
