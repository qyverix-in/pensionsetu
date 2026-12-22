# Application Workflow

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> correction_required : Validation rule flags issue
    draft --> ready_to_submit : Readiness >= 90% and zero blockers
    correction_required --> ready_to_submit : Citizen fixes field or document
    correction_required --> under_officer_review : Citizen requests human review
    ready_to_submit --> under_officer_review : Optional officer check
    ready_to_submit --> payment_pending : Simulated payment fails
    payment_pending --> demo_registration_completed : Retry payment succeeds + DEMO-PRAN issued
    ready_to_submit --> demo_registration_completed : Simulated payment succeeds + DEMO-PRAN issued
    under_officer_review --> correction_required : Officer requests correction or replacement
    under_officer_review --> returned_for_clarification : Officer returns for clarification
    returned_for_clarification --> under_officer_review : Citizen resubmits clarification
    under_officer_review --> demo_registration_completed : Officer approves demo verification
```

## End-to-End Guarantees

- **Backward Navigation & Server Autosave:** Every step persists server-side checkpoints with idempotency keys.
- **Offline Recovery:** Disconnected clients hold edits strictly in React memory (never writing KYC data to browser storage), display the last confirmed server checkpoint timestamp, and automatically retry when back online.
- **Officer Collaboration:** Status transitions automatically record `application_status_history`, write redacted `audit_logs`, and push trilingual citizen `notifications`.
