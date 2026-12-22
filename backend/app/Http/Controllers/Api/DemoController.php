<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Services\Demo\DemoScenarioService;
use App\Services\Security\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class DemoController extends Controller
{
    private function guardDemoMode(): ?JsonResponse
    {
        if (!config('pensionsetu.demo_mode')) {
            return response()->json([
                'message' => 'Demo quick-access endpoints are disabled in this environment.',
            ], 403);
        }
        return null;
    }

    public function session(Request $request, DemoScenarioService $demo): JsonResponse
    {
        if ($blocked = $this->guardDemoMode()) {
            return $blocked;
        }

        $data = $request->validate([
            'role' => ['required', 'in:citizen,officer,admin'],
        ]);

        $accounts = $demo->ensureDemoAccounts();
        $user = $accounts[$data['role']];
        $user->update(['last_login_at' => now()]);

        if ($request->hasSession()) {
            Auth::guard('web')->login($user);
            $request->session()->regenerate();
        }

        $ttl = max(15, (int) config('pensionsetu.demo_session_ttl_minutes', 60));
        $token = $user->createToken('demo-session-' . $data['role'], ['*'], now()->addMinutes($ttl))->plainTextToken;

        AuditLogger::log('demo_session_started', $user, 'demo', $data['role'], ['isolated' => true], $request);

        return response()->json([
            'user' => $user->load('role')->toSafeArray(),
            'token' => $token,
            'isolated_demo' => true,
        ]);
    }

    public function reset(Request $request, DemoScenarioService $demo): JsonResponse
    {
        if ($blocked = $this->guardDemoMode()) {
            return $blocked;
        }

        $result = $demo->resetDemoData();
        AuditLogger::log('demo_dataset_reset', $request->user(), 'demo', 'sandbox', $result, $request);

        return response()->json([
            'message' => 'Isolated demonstration dataset reset cleanly.',
            'scenarios' => $result,
        ]);
    }

    public function scenarios(DemoScenarioService $demo): JsonResponse
    {
        if ($blocked = $this->guardDemoMode()) {
            return $blocked;
        }

        $lakshmi = Application::where('reference_number', 'PS-DEMO-LAKSHMI')->first();
        $minor = Application::where('reference_number', 'PS-DEMO-GUARDIAN')->first();

        return response()->json([
            'lakshmi_uuid' => $lakshmi?->uuid,
            'minor_uuid' => $minor?->uuid,
            'scenarios' => [
                ['id' => 1, 'key' => 'successful-onboarding', 'role' => 'citizen', 'lang' => 'en', 'title' => 'Successful Onboarding Flow', 'desc' => 'Start a fresh simulated Aadhaar OTP onboarding and finish with a DEMO-PRAN and PDF acknowledgement.', 'path' => '/onboarding'],
                ['id' => 2, 'key' => 'dob-mismatch-lakshmi', 'role' => 'citizen', 'lang' => 'te', 'title' => 'DOB Mismatch (Lakshmi — 1986 vs 1985)', 'desc' => 'Flagship demo: inspect Lakshmi’s fictional specimen ID, detect the conflicting birth year in Telugu, fix it, and submit.', 'path' => $lakshmi ? "/fix-before-submit/{$lakshmi->uuid}" : '/onboarding'],
                ['id' => 3, 'key' => 'missing-guardian', 'role' => 'citizen', 'lang' => 'en', 'title' => 'Missing Minor Guardian', 'desc' => 'Minor nominee age is calculated automatically and guardian details are enforced before submission.', 'path' => $minor ? "/fix-before-submit/{$minor->uuid}" : '/onboarding'],
                ['id' => 4, 'key' => 'blurry-document', 'role' => 'citizen', 'lang' => 'en', 'title' => 'Blurry / Glared Document Detection', 'desc' => 'Run our real browser Web Worker Laplacian blur, glare, dark lighting, and crop heuristics on sample PNG fixtures.', 'path' => $lakshmi ? "/onboarding/{$lakshmi->uuid}?step=5&specimen=blurry" : '/onboarding?step=5'],
                ['id' => 5, 'key' => 'telugu-voice', 'role' => 'citizen', 'lang' => 'te', 'title' => 'Telugu Voice-Assisted Guidance', 'desc' => 'Switch the entire app to Telugu with assisted onboarding mode, read-aloud bar, and graceful text fallback.', 'path' => $lakshmi ? "/onboarding/{$lakshmi->uuid}?step=1" : '/onboarding?step=1'],
                ['id' => 6, 'key' => 'offline-recovery', 'role' => 'citizen', 'lang' => 'en', 'title' => 'Network Interruption & Recovery', 'desc' => 'Simulate connection drop during onboarding, hold unsaved edits safely in memory, and sync idempotently on reconnect.', 'path' => $lakshmi ? "/onboarding/{$lakshmi->uuid}?step=3&simulateOffline=1" : '/onboarding?step=3'],
                ['id' => 7, 'key' => 'officer-review', 'role' => 'officer', 'lang' => 'en', 'title' => 'Officer Correction & Resubmission', 'desc' => 'Switch to the Verification Officer portal to compare documents side-by-side, request a correction, or approve demo verification.', 'path' => '/officer'],
                ['id' => 8, 'key' => 'validation-benchmark', 'role' => 'admin', 'lang' => 'en', 'title' => 'Validation Performance Comparison', 'desc' => 'Inspect the live 24-case synthetic rule-engine benchmark comparing the 5-field baseline against PensionSetu.', 'path' => '/evaluation'],
            ],
        ]);
    }
}
