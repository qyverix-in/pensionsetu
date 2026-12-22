<?php

return [
    'demo_mode' => filter_var(env('DEMO_MODE_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
    'demo_session_ttl_minutes' => (int) env('DEMO_SESSION_TTL_MINUTES', 60),
    'upload_max_kb' => (int) env('PENSIONSETU_UPLOAD_MAX_MB', 5) * 1024,
    'retention_days' => (int) env('PENSIONSETU_DEMO_RETENTION_DAYS', 30),
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),
    'consent_version' => '2026.1',
    'dataset_version' => 'ps-eval-v1.0-24cases',
    'ollama' => [
        'enabled' => filter_var(env('OLLAMA_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'base_url' => env('OLLAMA_BASE_URL', 'http://127.0.0.1:11434'),
        'model' => env('OLLAMA_MODEL', 'llama3.2:3b'),
    ],
];
