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
            'consent_version' => config('pensionsetu.consent_version', '2026.1'),
            'disclaimer' => (string) config('pensionsetu.disclaimer'),
            'supported_languages' => ['en', 'te', 'hi'],
            'fund_managers' => collect(config('pensionsetu.fund_managers', []))->map(fn ($name, $code) => ['code' => $code, 'name' => $name])->values(),
            'lifecycle_funds' => collect(config('pensionsetu.lifecycle_funds', []))->map(fn ($name, $code) => ['code' => $code, 'name' => $name])->values(),
            'min_contribution' => (int) config('pensionsetu.min_contribution', 500),
            'profile_completion_days' => (int) config('pensionsetu.profile_completion_days', 365),
            // Sign in with an SMS code only when SMS really goes out (the log driver sends nothing).
            'sms_sign_in' => config('pensionsetu.sms.driver') !== 'log' || !app()->environment('production'),
            // Verification services that are simulated in this deployment; the UI labels them.
            'simulated_providers' => array_keys(array_filter(
                array_intersect_key(config('pensionsetu.providers', []), array_flip(['identity', 'bank', 'payment', 'cra'])),
                fn ($driver) => $driver === 'mock'
            )),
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
        $providers = config('pensionsetu.providers', []);
        $simulated = array_keys(array_filter($providers, fn ($driver) => $driver === 'mock'));
        $warnings = [];
        if (app()->environment('production') && $simulated) {
            // Not a hard failure (keeps the container healthy), but must be visible to operators.
            $warnings[] = 'Simulated providers active in production: ' . implode(', ', $simulated);
        }
        if ($dbOk && !config('pensionsetu.ifsc.remote_lookup') && !\App\Models\BankIfscDirectory::query()->exists()) {
            $warnings[] = 'IFSC directory is empty: run php artisan pensionsetu:import-ifsc <csv>.';
        }

        return response()->json([
            'status' => $dbOk ? ($warnings ? 'warning' : 'ok') : 'degraded',
            'database' => $dbOk ? 'connected' : 'unreachable',
            'simulated_providers' => $simulated,
            'warnings' => $warnings,
            'timestamp' => now()->toIso8601String(),
        ], $dbOk ? 200 : 503);
    }

    public function ifscLookup(string $code): JsonResponse
    {
        $entry = app(\App\Services\Banking\IfscResolver::class)->find($code);
        if (!$entry) {
            return response()->json([
                'found' => false,
                'message' => 'IFSC code not found. Check the code printed on your cheque book or passbook.',
            ], 404);
        }
        return response()->json([
            'found' => true,
            'bank' => $entry,
        ]);
    }

    public function ifscDirectory(\Illuminate\Http\Request $request): JsonResponse
    {
        // Search, never dump: the RBI master holds ~170k branches.
        $q = strtoupper(trim((string) $request->query('q', '')));
        $query = BankIfscDirectory::query();
        if ($q !== '') {
            $query->where(fn ($w) => $w->where('ifsc_code', 'like', $q . '%')->orWhere('bank_name', 'like', '%' . $q . '%'));
        }
        return response()->json([
            'banks' => $query->orderBy('ifsc_code')->limit(50)->get(),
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
