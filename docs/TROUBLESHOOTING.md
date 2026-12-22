# Troubleshooting Guide

- **`POST /api/demo/session` returns `403`:** `DEMO_MODE_ENABLED` is `false` in `backend/.env`. Set `DEMO_MODE_ENABLED=true` only in isolated local/demo environments and clear config cache (`php artisan config:clear`).
- **Tesseract.js OCR fails to initialize:** Ensure `frontend/public/tesseract/worker.min.js`, `core/*`, and `lang-data/eng.traineddata.gz` exist. Re-run `node frontend/scripts/copy-tesseract-assets.mjs`.
- **Telugu or Hindi voice unavailable in speech synthesis:** Windows/Linux browsers may omit `te-IN` / `hi-IN` TTS voices. PensionSetu gracefully detects this and displays the readable text fallback bar automatically.
- **CORS or cookie errors in native dev:** Open the frontend at `http://127.0.0.1:5173` (matching `FRONTEND_URL` and Vite proxy) so `/api` requests are same-origin.
- **PDF download fails:** Confirm PHP `gd` and `mbstring` extensions are enabled (present in XAMPP PHP 8.2 and our Docker PHP 8.4 image).
- **Database locked in SQLite dev:** Use MariaDB (`docker compose up --build`) for concurrent multi-user demos.
- **Laravel 13 vs Laravel 12:** Laravel 13 requires PHP 8.3+. This repo uses Laravel 12 (`^8.2`) so native Windows XAMPP PHP 8.2.12 runs smoothly alongside Docker PHP 8.4.
