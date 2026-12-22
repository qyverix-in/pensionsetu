<?php

return [
    // Legal notice shown in the UI, PDFs and the public config endpoint. Have it reviewed by counsel.
    'disclaimer' => env('PENSIONSETU_DISCLAIMER', 'PensionSetu is operated by Qyverix Software Solutions and is not affiliated with, endorsed by, or certified by PFRDA or any government authority.'),
    'upload_max_kb' => (int) env('PENSIONSETU_UPLOAD_MAX_MB', 5) * 1024,
    // Abandoned drafts (no activity) are purged after this many days, documents included.
    'draft_retention_days' => (int) env('PENSIONSETU_DRAFT_RETENTION_DAYS', 180),
    'audit_retention_days' => (int) env('PENSIONSETU_AUDIT_RETENTION_DAYS', 2555), // ~7 years
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),
    'consent_version' => '2026.1',
    'dataset_version' => 'ps-eval-v1.0-24cases',

    'auth' => [
        // Failed password attempts per account before a temporary lockout.
        'max_login_attempts' => (int) env('PENSIONSETU_MAX_LOGIN_ATTEMPTS', 5),
        'lockout_seconds' => (int) env('PENSIONSETU_LOCKOUT_SECONDS', 900),
        'otp_resend_cooldown_seconds' => (int) env('PENSIONSETU_OTP_COOLDOWN_SECONDS', 60),
        'otp_max_per_hour' => (int) env('PENSIONSETU_OTP_MAX_PER_HOUR', 5),
        // OTP login may create a citizen account for an unknown mobile number.
        'otp_auto_register' => filter_var(env('PENSIONSETU_OTP_AUTO_REGISTER', true), FILTER_VALIDATE_BOOLEAN),
    ],

    'providers' => [
        // 'mock' drivers simulate external systems for local development and automated tests.
        // Production must bind licensed adapters (UIDAI/DigiLocker/CKYC, bank penny-drop,
        // payment gateway, CRA). Mock drivers refuse to run in production unless explicitly allowed.
        'allow_simulated_in_production' => filter_var(env('PENSIONSETU_ALLOW_SIMULATED_PROVIDERS', false), FILTER_VALIDATE_BOOLEAN),
        'identity' => env('PENSIONSETU_IDENTITY_DRIVER', 'mock'),
        'bank' => env('PENSIONSETU_BANK_DRIVER', 'mock'),
        'payment' => env('PENSIONSETU_PAYMENT_DRIVER', 'mock'),
        'cra' => env('PENSIONSETU_CRA_DRIVER', 'mock'),
    ],

    // NPS Pension Fund Managers offered to applicants. VERIFY against PFRDA's current
    // registered PFM list before go-live; edit here (codes are stored on applications).
    'fund_managers' => [
        'SBI' => 'SBI Pension Funds Pvt. Ltd.',
        'LIC' => 'LIC Pension Fund Ltd.',
        'UTI' => 'UTI Retirement Solutions Ltd.',
        'HDFC' => 'HDFC Pension Fund Management Ltd.',
        'ICICI' => 'ICICI Prudential Pension Funds Management Co. Ltd.',
        'KOTAK' => 'Kotak Mahindra Pension Fund Ltd.',
        'ABSL' => 'Aditya Birla Sun Life Pension Management Ltd.',
        'TATA' => 'Tata Pension Management Ltd.',
        'AXIS' => 'Axis Pension Fund Management Ltd.',
        'DSP' => 'DSP Pension Fund Managers Pvt. Ltd.',
    ],

    'lifecycle_funds' => [
        'LC25_Conservative' => 'LC25 - Conservative',
        'LC50_Moderate' => 'LC50 - Moderate',
        'LC75_Aggressive' => 'LC75 - Aggressive',
    ],

    'ifsc' => [
        // Fall back to the public Razorpay IFSC API (open data; only the IFSC code is sent)
        // when a code is not in the imported directory. Results are cached in the directory.
        'remote_lookup' => filter_var(env('PENSIONSETU_IFSC_REMOTE_LOOKUP', true), FILTER_VALIDATE_BOOLEAN),
        'remote_url' => env('PENSIONSETU_IFSC_REMOTE_URL', 'https://ifsc.razorpay.com'),
    ],

    // Tatkal / existing-PRAN profile completion window (days from PRAN generation).
    'profile_completion_days' => 365,

    // Minimum initial Tier I contribution (INR).
    'min_contribution' => (int) env('PENSIONSETU_MIN_CONTRIBUTION', 500),

    'sms' => [
        // log: writes a masked record only (no SMS). qyverix: the Qyverix SMS Gateway.
        'driver' => env('PENSIONSETU_SMS_DRIVER', 'log'),
        'log_channel' => env('PENSIONSETU_SMS_LOG_CHANNEL', 'stack'),
        'qyverix' => [
            'url' => env('SMS_GATEWAY_URL', 'https://sms.qyverix.in/api/v1'),
            'key' => env('SMS_GATEWAY_KEY'),
            'timeout' => (int) env('SMS_GATEWAY_TIMEOUT', 8),
        ],
    ],

    'notifications' => [
        'email_enabled' => filter_var(env('PENSIONSETU_EMAIL_NOTIFICATIONS', true), FILTER_VALIDATE_BOOLEAN),
        // Short SMS for status changes and reminders (fixed texts, no personal data).
        'sms_enabled' => filter_var(env('PENSIONSETU_SMS_NOTIFICATIONS', true), FILTER_VALIDATE_BOOLEAN),
        // Nudges for forms left unfinished: days of inactivity for each reminder.
        'draft_reminder_days' => [3, 7],
        // Forms untouched for longer than this get no reminders (avoids surprising old drafts).
        'draft_reminder_max_idle_days' => 14,
    ],

    // Read-aloud in a natural voice made on the Qyverix server (Qyverix AI API -> Kokoro).
    // English and Hindi via the AI API (off until a key is set); Telugu via voice-te.
    'voice' => [
        'enabled' => filter_var(env('PENSIONSETU_VOICE_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
        'url' => env('PENSIONSETU_VOICE_URL', 'https://omnifrontier.qyverix.in/api/v1'),
        'key' => env('PENSIONSETU_VOICE_KEY'),
        'timeout' => (int) env('PENSIONSETU_VOICE_TIMEOUT', 20),
        // Written by the voice-te container (Telugu, Piper) into a volume only `web` mounts.
        'te_endpoint_file' => env('PENSIONSETU_VOICE_TE_FILE', '/run/pensionsetu-voice/endpoint.json'),
        'max_chars' => 400,
        'cache_days' => 30,
    ],

    'ollama' => [
        'enabled' => filter_var(env('OLLAMA_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'base_url' => env('OLLAMA_BASE_URL', 'http://127.0.0.1:11434'),
        'model' => env('OLLAMA_MODEL', 'llama3.2:3b'),
    ],
];
