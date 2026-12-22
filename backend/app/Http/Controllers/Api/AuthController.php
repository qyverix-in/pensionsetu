<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LoginHistory;
use App\Models\OtpVerification;
use App\Models\Role;
use App\Models\User;
use App\Services\Security\AuditLogger;
use App\Services\Security\PiiMasker;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:150', 'unique:users,email'],
            'mobile' => ['required', 'regex:/^[6-9]\d{9}$/'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)],
            'preferred_language' => ['nullable', 'in:en,te,hi'],
        ]);

        $citizenRole = Role::where('slug', 'citizen')->firstOrFail();

        $user = User::create([
            'name' => trim($data['name']),
            'email' => strtolower(trim($data['email'])),
            'mobile_hash' => PiiMasker::hashIdentifier($data['mobile']),
            'mobile_encrypted' => $data['mobile'],
            'mobile_masked' => PiiMasker::maskMobile($data['mobile']),
            'password' => Hash::make($data['password']),
            'role_id' => $citizenRole->id,
            'preferred_language' => $data['preferred_language'] ?? 'en',
            'is_demo' => false,
            'is_active' => true,
            'last_login_at' => now(),
        ]);

        $this->establishWebSession($request, $user);
        $token = $user->createToken('web-session', ['*'], now()->addMinutes(config('session.lifetime', 60)))->plainTextToken;
        $this->recordLogin($user, 'register', $request);
        AuditLogger::log('user_registered', $user, 'user', $user->id, ['language' => $user->preferred_language], $request);

        return response()->json([
            'user' => $user->load('role')->toSafeArray(),
            'token' => $token,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::with('role')->where('email', strtolower(trim($data['email'])))->first();

        if (!$user || !$user->is_active || !Hash::check($data['password'], $user->password)) {
            AuditLogger::log('login_failed', null, 'auth', null, ['reason' => 'invalid_credentials'], $request);
            return response()->json(['message' => 'Invalid email or password.'], 401);
        }

        $user->update(['last_login_at' => now()]);
        $this->establishWebSession($request, $user);
        $token = $user->createToken('web-session', ['*'], now()->addMinutes(config('session.lifetime', 60)))->plainTextToken;
        $this->recordLogin($user, 'password_login', $request);
        AuditLogger::log('login_success', $user, 'user', $user->id, ['method' => 'password'], $request);

        return response()->json([
            'user' => $user->toSafeArray(),
            'token' => $token,
        ]);
    }

    public function requestOtp(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mobile' => ['required', 'regex:/^[6-9]\d{9}$/'],
            'purpose' => ['nullable', 'in:login,verify'],
        ]);

        $hash = PiiMasker::hashIdentifier($data['mobile']);
        $code = config('pensionsetu.demo_mode') ? '123456' : (string) random_int(100000, 999999);

        $user = User::where('mobile_hash', $hash)->first();

        OtpVerification::create([
            'user_id' => $user?->id,
            'identifier_hash' => $hash,
            'purpose' => $data['purpose'] ?? 'login',
            'code_hash' => Hash::make($code),
            'expires_at' => now()->addMinutes(5),
        ]);

        AuditLogger::log('otp_requested', $user, 'auth', null, ['purpose' => $data['purpose'] ?? 'login'], $request);

        $payload = [
            'message' => 'Simulated OTP generated (expires in 5 minutes). Never use real OTPs.',
            'expires_in_seconds' => 300,
        ];
        if (config('pensionsetu.demo_mode')) {
            // Shown ONLY in isolated demo mode for local testing
            $payload['demo_otp_preview'] = $code;
        }
        return response()->json($payload);
    }

    public function verifyOtp(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mobile' => ['required', 'regex:/^[6-9]\d{9}$/'],
            'code' => ['required', 'digits:6'],
            'purpose' => ['nullable', 'in:login,verify'],
        ]);

        $hash = PiiMasker::hashIdentifier($data['mobile']);
        $otp = OtpVerification::where('identifier_hash', $hash)
            ->where('purpose', $data['purpose'] ?? 'login')
            ->whereNull('verified_at')
            ->where('expires_at', '>', now())
            ->latest()
            ->first();

        if (!$otp || $otp->attempts >= 5) {
            return response()->json(['message' => 'OTP expired or too many attempts. Request a new code.'], 422);
        }

        $otp->increment('attempts');

        if (!Hash::check($data['code'], $otp->code_hash)) {
            return response()->json(['message' => 'Invalid simulated OTP code.'], 422);
        }

        $otp->update(['verified_at' => now()]);

        $user = User::with('role')->where('mobile_hash', $hash)->first();
        if (!$user) {
            $citizenRole = Role::where('slug', 'citizen')->firstOrFail();
            $masked = PiiMasker::maskMobile($data['mobile']);
            $user = User::create([
                'name' => 'Demo Citizen ' . substr($data['mobile'], -4),
                'email' => 'otp-' . substr(md5($hash), 0, 8) . '@pensionsetu.local',
                'mobile_hash' => $hash,
                'mobile_encrypted' => $data['mobile'],
                'mobile_masked' => $masked,
                'password' => Hash::make(bin2hex(random_bytes(16))),
                'role_id' => $citizenRole->id,
                'preferred_language' => 'en',
                'is_demo' => (bool) config('pensionsetu.demo_mode'),
                'is_active' => true,
                'mobile_verified_at' => now(),
                'last_login_at' => now(),
            ]);
            $user->load('role');
        } else {
            $user->update(['mobile_verified_at' => now(), 'last_login_at' => now()]);
        }

        $this->establishWebSession($request, $user);
        $token = $user->createToken('otp-session', ['*'], now()->addMinutes(config('session.lifetime', 60)))->plainTextToken;
        $this->recordLogin($user, 'otp_login', $request);
        AuditLogger::log('login_success', $user, 'user', $user->id, ['method' => 'simulated_otp'], $request);

        return response()->json([
            'user' => $user->toSafeArray(),
            'token' => $token,
        ]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email']]);

        // Always return non-enumerating success message.
        try {
            Password::sendResetLink($request->only('email'));
        } catch (\Throwable) {
            // In local environments without Mailpit running, log silently without leaking account existence.
        }

        AuditLogger::log('password_reset_requested', null, 'auth', null, [], $request);

        return response()->json([
            'message' => 'If an account matches that email, a reset link has been queued (check Mailpit at http://localhost:8025 in Docker local mode).',
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json([
            'user' => $request->user()->load('role')->toSafeArray(),
        ]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'preferred_language' => ['nullable', 'in:en,te,hi'],
            'accessibility_settings' => ['nullable', 'array'],
        ]);

        $user = $request->user();
        $user->update(array_filter([
            'preferred_language' => $data['preferred_language'] ?? $user->preferred_language,
            'accessibility_settings' => $data['accessibility_settings'] ?? $user->accessibility_settings,
        ], fn ($v) => $v !== null));

        return response()->json(['user' => $user->load('role')->toSafeArray()]);
    }

    public function loginHistory(Request $request): JsonResponse
    {
        $history = LoginHistory::where('user_id', $request->user()->id)
            ->latest('created_at')
            ->limit(20)
            ->get();

        return response()->json(['history' => $history]);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();
        $current = $user?->currentAccessToken();
        if ($current && method_exists($current, 'delete')) {
            $current->delete();
        }
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
        AuditLogger::log('logout', $user, 'user', $user?->id, [], $request);
        return response()->json(['message' => 'Signed out successfully.']);
    }

    public function logoutAll(Request $request): JsonResponse
    {
        $user = $request->user();
        $user?->tokens()->delete();
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
        $this->recordLogin($user, 'logout_all', $request);
        AuditLogger::log('logout_all_sessions', $user, 'user', $user?->id, [], $request);
        return response()->json(['message' => 'All active sessions revoked.']);
    }

    private function establishWebSession(Request $request, User $user): void
    {
        if ($request->hasSession()) {
            Auth::guard('web')->login($user);
            $request->session()->regenerate();
        }
    }

    private function recordLogin(User $user, string $event, Request $request): void
    {
        LoginHistory::create([
            'user_id' => $user->id,
            'event' => $event,
            'ip_address' => $request->ip(),
            'user_agent' => substr((string) $request->userAgent(), 0, 250),
            'created_at' => now(),
        ]);
    }
}
