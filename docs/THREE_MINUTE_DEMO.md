# Three-Minute Hackathon Demo Guide & Pitch Script

## Setup Before Presenting
- Local app running (`docker compose up --build` or native `php artisan serve` + `npm run dev`).
- Open `/demo` and click **Reset Demo Data** if re-running the walkthrough.

## Timed 3-Minute Flow

1. **0:00 – 0:25 | Landing & Trust (`/`):**
   Show the deep-teal/ivory editorial design, prominent independent demo disclaimer, and switch the language toggle to **తెలుగు**.
2. **0:25 – 1:15 | Lakshmi’s DOB Mismatch Flow (`/demo` → Scenario 2):**
   Open Lakshmi’s application (`PS-DEMO-LAKSHMI`). Explain that her fictional specimen ID (`DEMO-ID-0001`, watermarked) lists `15/08/1985` while the form holds `1986-08-15`. Open Step 5 to demonstrate the real Web Worker quality checks and local **Tesseract.js** OCR scan (plus optionally click **Blurry ID Sample** to show live blur rejection).
3. **1:15 – 1:50 | Telugu Guidance, Fix & Submission (`/fix-before-submit` → Step 3 → Step 10):**
   Show the exact Telugu message (*"మీ పుట్టిన సంవత్సరం సరిపోలడం లేదు. దయచేసి ఫారమ్‌లో సరిచూసుకోండి."*), tap **Read instructions aloud**, click **Go to Field**, fix DOB to `1985-08-15`, watch the Readiness Score jump, simulate e-sign + payment, generate `DEMO-PRAN-XXXXXX`, and download the **PDF acknowledgement**.
4. **1:50 – 2:30 | Verification Officer Portal (`/officer`):**
   Quick-switch to Officer demo view. Show assigned-only RBAC queue, side-by-side private specimen preview, conflicting field highlights, request correction / approve demo action, and show the citizen notification created automatically.
5. **2:30 – 3:00 | Admin Analytics & 24-Case Evaluation (`/admin` → `/evaluation`):**
   Show live Recharts metrics across 104 records, then open `/evaluation` to present the live calculated comparison (**Baseline 4/16 vs PensionSetu 14/16**, `8/8` valid passed, `0` false positives, and honest discussion of the `2` matching-wrong-OCR limitation cases).
