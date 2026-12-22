<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json([
        'service' => 'PensionSetu API',
        'tagline' => 'Your retirement journey, simplified.',
        'developer' => 'Qyverix Software Solutions',
        'notice' => 'Independent demonstration prototype. API endpoints live under /api/*.',
        'health' => url('/api/public/health'),
    ]);
});
