# System Architecture

PensionSetu uses a **modular monolith architecture** built for zero paid APIs, zero external AI dependencies, and straightforward Ubuntu Server deployment alongside Docker, Caddy, and MariaDB.

```mermaid
flowchart LR
    Citizen["Citizen / Officer / Admin Browser"] -->|HTTPS / PWA| Caddy["Caddy Reverse Proxy"]
    Caddy -->|Static Assets + OCR WASM| Frontend["React + TypeScript + Vite SPA"]
    Caddy -->|/api/* + /sanctum/*| Backend["Laravel 12 REST API (PHP 8.4)"]

    subgraph OnDevice["Browser On-Device Intelligence"]
        Worker["Web Worker (Blur, Glare, Brightness, Framing)"]
        Tess["Tesseract.js (Locally Hosted WASM + eng.traineddata)"]
    end
    Frontend --> Worker
    Frontend --> Tess

    subgraph Domain["Backend Modular Services"]
        Val["ValidationEngine (Cross-Document Rules)"]
        Eval["EvaluationEngine (24-Case Benchmark)"]
        Mock["Mock Provider Interfaces (KYC / Bank / Pay / CRA)"]
        Pdf["DomPDF Acknowledgement & Reports"]
        Sec["PiiMasker + AuditLogger + Policies"]
    end
    Backend --> Val
    Backend --> Eval
    Backend --> Mock
    Backend --> Pdf
    Backend --> Sec

    Backend --> DB["MariaDB 11.4 (SQLite for fast tests)"]
    Backend --> Storage["Private Storage (Outside Web Root)"]
    Backend --> Mailpit["Mailpit SMTP (Local Dev Mail Testing)"]
```

## Architectural Decisions

1. **No External AI or CDN Calls:** Tesseract.js worker, WASM core, and English language data are bundled locally into `/public/tesseract/`, ensuring stable offline-friendly scanning.
2. **Modular Mock Provider Contracts:** `IdentityProviderInterface`, `BankVerificationProviderInterface`, `PaymentGatewayInterface`, and `CraProviderInterface` isolate simulated KYC/payment flows so licensed integrations can replace them later without altering controllers or UI.
3. **Pure-TypeScript Image Quality Worker:** Instead of shipping a ~15 MB OpenCV.js WASM bundle, our Web Worker executes discrete Laplacian variance (blur), luminance stats (brightness), central flat-white blowout detection (glare), resolution checks, and edge strip cutoff heuristics directly on `ImageData` TypedArrays.
4. **Laravel 12 Compatibility:** Targets PHP `^8.2` (`Laravel 12.77.0`) for native Windows XAMPP compatibility (`PHP 8.2.12`) while production Docker containers run `PHP 8.4-cli-alpine`.
