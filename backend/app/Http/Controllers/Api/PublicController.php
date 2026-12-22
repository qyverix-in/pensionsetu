<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BankIfscDirectory;
use App\Models\EvaluationRun;
use App\Services\Evaluation\EvaluationEngine;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class PublicController extends Controller
{
    public function config(): JsonResponse
    {
        return response()->json([
            'app_name' => 'PensionSetu',
            'tagline' => 'Your retirement journey, simplified.',
            'developer' => 'Qyverix Software Solutions',
            'demo_mode_enabled' => (bool) config('pensionsetu.demo_mode'),
            'consent_version' => config('pensionsetu.consent_version', '2026.1'),
            'disclaimer' => 'Independent demonstration prototype. Not affiliated with, endorsed by, or certified by PFRDA or any government authority.',
            'supported_languages' => ['en', 'te', 'hi'],
        ]);
    }

    public function health(): JsonResponse
    {
        $dbOk = true;
        try {
            DB::connection()->getPdo();
        } catch (\Throwable) {
            $dbOk = false;
        }
        return response()->json([
            'status' => $dbOk ? 'ok' : 'degraded',
            'database' => $dbOk ? 'connected' : 'unreachable',
            'demo_mode' => (bool) config('pensionsetu.demo_mode'),
            'timestamp' => now()->toIso8601String(),
        ], $dbOk ? 200 : 503);
    }

    public function ifscLookup(string $code): JsonResponse
    {
        $entry = BankIfscDirectory::where('ifsc_code', strtoupper(trim($code)))->first();
        if (!$entry) {
            return response()->json([
                'found' => false,
                'message' => 'IFSC not found in demo directory. Try DEMO0001024, DEMO0002048, DEMO0003096, DEMO0004128, or DEMO0005256.',
            ], 404);
        }
        return response()->json([
            'found' => true,
            'bank' => $entry,
        ]);
    }

    public function ifscDirectory(): JsonResponse
    {
        return response()->json([
            'banks' => BankIfscDirectory::orderBy('ifsc_code')->get(),
        ]);
    }

    public function evaluationLatest(EvaluationEngine $engine): JsonResponse
    {
        $run = EvaluationRun::latest('ran_at')->first();
        if (!$run) {
            $run = $engine->run();
        }
        return response()->json($engine->formatRun($run));
    }
}
