# PensionSetu Hackathon Pitch Deck Summary

## Problem
Millions of first-time citizens enrolling in digital pension systems struggle with confusing forms, blurry mobile document scans, silent cross-document mismatches (name, DOB, bank holder), and missing minor-nominee guardian details — causing avoidable drop-offs and rejections.

## Solution: PensionSetu
An independent, mobile-first, trilingual (English · Telugu · Hindi) onboarding prototype that catches errors **before** submission:
1. **Consent-First Guided KYC:** Supports simulated Aadhaar OTP, DigiLocker, CKYC, Bank KYC, and Manual Specimen Upload without requesting duplicate documents.
2. **On-Device Document Intelligence:** Web Worker quality checks (sharpness/blur, brightness, glare, framing) + locally hosted **Tesseract.js** OCR — zero external AI uploads, zero paid APIs.
3. **"Fix Before Submitting" Engine:** Structured server-side rules with clear EN/TE/HI guidance, conservative fuzzy matching, and a transparent `0–100` completeness Readiness Score.
4. **Full Multi-Role Workflow & Resilience:** Offline-friendly in-memory recovery with idempotent checkpoints, Verification Officer side-by-side review portal, and Administrator live analytics.

## Reproducible Synthetic Evaluation (24 Cases)
- **5-Field Baseline:** `4 / 16` problematic cases flagged (`8 / 8` valid passed) — Recall `25.0%`
- **PensionSetu Rules:** `14 / 16` problematic cases flagged (`8 / 8` valid passed, `0` false positives) — Recall `87.5%`
- **Honest Limitation:** `2` cases where an incorrect high-confidence simulated OCR reading accidentally matches an incorrect form entry pass both rule engines — underscoring why human oversight remains essential.

## Privacy & Cost Efficiency
- Zero paid APIs, zero LLM subscriptions, zero GPU requirements.
- Encrypted DB fields, private storage outside web root, redacted audit logs, and zero KYC data in browser caches.
- Deployable via Docker Compose + Caddy + MariaDB on standard Ubuntu cloud VMs (`pensionsetu.qyverix.in`).
