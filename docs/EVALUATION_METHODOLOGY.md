# Synthetic Evaluation Methodology & Results

> **Disclaimer:** This evaluation is a **synthetic rule-engine benchmark with simulated OCR readings**. It does **not** measure real-world OCR accuracy, production KYC effectiveness, or government approval probability.

## Dataset (`ps-eval-v1.0-24cases`)

Stored strictly separately in `evaluation_cases` from the 102 synthetic dashboard applications:

| Category | Count | Expected Outcome |
|---|---|---|
| Complete & consistent (adult nominee) | 4 | Valid (Pass) |
| Complete & consistent (minor nominee + valid guardian) | 4 | Valid (Pass) |
| Missing core required fields | 4 | Problematic (Flag) |
| Conflicting birth years (form vs simulated OCR) | 4 | Problematic (Flag) |
| Minor nominees missing guardian details | 4 | Problematic (Flag) |
| Uncertain simulated OCR readings (<75% conf.) | 2 | Problematic (Flag) |
| Incorrect simulated OCR matching incorrect form entry (known limitation) | 2 | Problematic (Missed by both) |

## Engines Compared

1. **5-Field Baseline:** Checks only `applicant_name`, `applicant_dob`, `nominee_name`, `nominee_relationship`, and `nominee_dob`.
2. **PensionSetu Rules:** Baseline + cross-document DOB check + deterministic minor guardian check (anchored to `2026-12-22`) + OCR confidence threshold check (`< 75%`).

## Measured Live Results (Calculated by `EvaluationEngine`)

| Metric | 5-Field Baseline | PensionSetu Rules |
|---|---|---|
| Total Cases | 24 | 24 |
| Valid Cases Passed (TN / 8) | 8 / 8 | 8 / 8 |
| Problems Detected (TP / 16) | **4 / 16** | **14 / 16** |
| Problems Missed (FN) | 12 | 2 |
| False Positives (FP) | 0 | 0 |
| Precision | 100.0% | 100.0% |
| Recall | 25.0% | 87.5% |
| Accuracy | 50.0% | 91.7% |
| F1 Score | 0.400 | 0.933 |

## Known Limitation Analysis

Two cases (`EV-23`, `EV-24`) deliberately store an incorrect form DOB (`1987-01-01`) alongside a high-confidence (`94%`) simulated OCR reading that coincidentally contains the same wrong date (`1987-01-01`). Because no internal discrepancy or low-confidence signal exists, **both** rule engines miss them — highlighting why authoritative external verification and human oversight remain essential in real deployments.
