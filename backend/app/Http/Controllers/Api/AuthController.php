<?php

namespace App\Http\Controllers\Api;

use App\Contracts\Providers\SmsGatewayInterface;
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
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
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
            'device_name' => ['nullable', 'string', 'max:80'],
        ]);

        $mobileHash = PiiMasker::hashIdentifier($data['mobile']);
        if (User::where('mobile_hash', $mobileHash)->exists()) {
            return response()->json([
                'message' => 'The given data was invalid.',
                'errors' => ['mobile' => ['This mobile number is already registered. Sign in with OTP instead.']],
            ], 422);
        }

        $citizenRole = Role::where('slug', 'citizen')->firstOrFail();

        $user = User::create([
            'name' => trim($data['name']),
            'email' => strtolower(trim($data['email'])),
            'mobile_hash' => $mobileHash,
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
        $this->recordLogin($user, 'register', $request);
        AuditLogger::log('user_registered', $user, 'user', $user->id, ['language' => $user->preferred_language], $request);

        return response()->json($this->authPayload($request, $user->load('role')), 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:80'],
        ]);

        $email = strtolower(trim($data['email']));
        $lockKey = 'login:' . sha1($email);
        $maxAttempts = (int) config('pensionsetu.auth.max_login_attempts', 5);

        if (RateLimiter::tooManyAttempts($lockKey, $maxAttempts)) {
            $seconds = RateLimiter::availableIn($lockKey);
            AuditLogger::log('login_locked_out', null, 'auth', null, ['retry_after' => $seconds], $request);
            return response()->json([
                'message' => 'Too many failed sign-in attempts. Try again in ' . max(1, (int) ceil($seconds / 60)) . ' minute(s).',
                'retry_after' => $seconds,
            ], 429);
        }

        $user = User::with('role')->where('email', $email)->first();

        if (!$user || !Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($lockKey, (int) config('pensionsetu.auth.lockout_seconds', 900));
            AuditLogger::log('login_failed', null, 'auth', null, ['reason' => 'invalid_credentials'], $request);
            return response()->json(['message' => 'Invalid email or password.'], 401);
        }

        if (!$user->is_active) {
            AuditLogger::log('login_failed', $user, 'user', $user->id, ['reason' => 'inactive'], $request);
            return response()->json(['message' => 'This account has been deactivated. Contact support.'], 403);
        }

        RateLimiter::clear($lockKey);
        if (Hash::needsRehash($user->password)) {
            $user->password = Hash::make($data['password']);
        }
        $user->last_login_at = now();
        $user->save();

        $this->establishWebSession($request, $user);
        $this->recordLogin($user, 'password_login', $request);
        AuditLogger::log('login_success', $user, 'user', $user->id, ['method' => 'password'], $request);

        return response()->json($this->authPayload($request, $user));
    }

    public function requestOtp(Request $request, SmsGatewayInterface $sms): JsonResponse
    {
        $data = $request->validate([
            'mobile' => ['required', 'regex:/^[6-9]\d{9}$/'],
            'purpose' => ['nullable', 'in:login,verify'],
        ]);

        $purpose = $data['purpose'] ?? 'login';
        $hash = PiiMasker::hashIdentifier($data['mobile']);
        $cooldown = (int) config('pensionsetu.auth.otp_resend_cooldown_seconds', 60);

        $recent = OtpVerification::where('identifier_hash', $hash)
            ->where('purpose', $purpose)
            ->where('created_at', '>', now()->subSeconds($cooldown))
            ->exists();
        if ($recent) {
            return response()->json([
                'message' => "Please wait {$cooldown} seconds before requesting another code.",
                'retry_after' => $cooldown,
            ], 429);
        }

        $hourly = OtpVerification::where('identifier_hash', $hash)
            ->where('created_at', '>', now()->subHour())
            ->count();
        if ($hourly >= (int) config('pensionsetu.auth.otp_max_per_hour', 5)) {
            return response()->json(['message' => 'Too many codes requested for this number. Try again later.'], 429);
        }

        $code = (string) random_int(100000, 999999);
        $user = User::where('mobile_hash', $hash)->first();

        // Invalidate earlier unused codes so only the newest one works.
        OtpVerification::where('identifier_hash', $hash)
            ->where('purpose', $purpose)
            ->whereNull('verified_at')
            ->update(['expires_at' => now()]);

        $otp = OtpVerification::create([
            'user_id' => $user?->id,
            'identifier_hash' => $hash,
            'purpose' => $purpose,
            'code_hash' => Hash::make($code),
            'expires_at' => now()->addMinutes(5),
        ]);

        // Deliver even for unknown numbers when auto-registration is on; otherwise stay silent
        // (the response is identical either way to avoid account enumeration).
        if ($user || config('pensionsetu.auth.otp_auto_register', true)) {
            $sent = $sms->send(
                $data['mobile'],
                "{$code} is your PensionSetu sign-in code. It is valid for 5 minutes. Do not share it with anyone.",
                ['template' => 'signin_code', 'priority' => 1, 'idempotency_key' => 'pensionsetu-signin-' . $otp->id],
            );
            if (!$sent) {
                // Nothing will arrive: retire the code and tell the citizen now instead of letting them wait.
                $otp->update(['expires_at' => now()]);
                AuditLogger::log('otp_delivery_failed', $user, 'auth', null, ['purpose' => $purpose], $request);
                return response()->json([
                    'message' => 'We could not send a sign-in code right now. Please sign in with your email and password, or try again in a few minutes.',
                    'code' => 'sms_unavailable',
                ], 503);
            }
        }

        AuditLogger::log('otp_requested', $user, 'auth', null, ['purpose' => $purpose], $request);

        $payload = [
            'message' => 'If this number can receive codes, a 6-digit sign-in code has been sent by SMS (valid for 5 minutes).',
            'expires_in_seconds' => 300,
            'resend_after_seconds' => $cooldown,
        ];
        return response()->json($payload);
    }

    public function verifyOtp(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mobile' => ['required', 'regex:/^[6-9]\d{9}$/'],
            'code' => ['required', 'digits:6'],
            'purpose' => ['nullable', 'in:login,verify'],
            'device_name' => ['nullable', 'string', 'max:80'],
        ]);

        $hash = PiiMasker::hashIdentifier($data['mobile']);
        $otp = OtpVerification::where('identifier_hash', $hash)
            ->where('purpose', $data['purpose'] ?? 'login')
            ->whereNull('verified_at')
            ->where('expires_at', '>', now())
            ->latest()
            ->first();

        if (!$otp || $otp->attempts >= 5) {
            return response()->json(['message' => 'This sign-in code has expired or was tried too many times. Ask for a new code.'], 422);
        }

        $otp->increment('attempts');

        if (!Hash::check($data['code'], $otp->code_hash)) {
            return response()->json(['message' => 'That sign-in code is not correct. Check the SMS and try again.'], 422);
        }

        $otp->update(['verified_at' => now()]);

        $user = User::with('role')->where('mobile_hash', $hash)->first();
        if ($user && !$user->is_active) {
            return response()->json(['message' => 'This account has been deactivated. Contact support.'], 403);
        }
        if (!$user && !config('pensionsetu.auth.otp_auto_register', true)) {
            return response()->json(['message' => 'No account is registered with this mobile number. Please register first.'], 404);
        }
        if (!$user) {
            $citizenRole = Role::where('slug', 'citizen')->firstOrFail();
            $masked = PiiMasker::maskMobile($data['mobile']);
            $user = User::create([
                'name' => 'Citizen ' . substr($data['mobile'], -4),
                'email' => 'otp-' . substr(md5($hash), 0, 8) . '@no-email.invalid',
                'mobile_hash' => $hash,
                'mobile_encrypted' => $data['mobile'],
                'mobile_masked' => $masked,
                'password' => Hash::make(bin2hex(random_bytes(16))),
                'role_id' => $citizenRole->id,
                'preferred_language' => 'en',
                'is_demo' => false,
                'is_active' => true,
                'mobile_verified_at' => now(),
                'last_login_at' => now(),
            ]);
            $user->load('role');
        } else {
            $user->update(['mobile_verified_at' => now(), 'last_login_at' => now()]);
        }

        $this->establishWebSession($request, $user);
        $this->recordLogin($user, 'otp_login', $request);
        AuditLogger::log('login_success', $user, 'user', $user->id, ['method' => 'otp'], $request);

        return response()->json($this->authPayload($request, $user));
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email']]);

        // Always return a non-enumerating message, whatever the broker status.
        try {
            Password::sendResetLink(['email' => strtolower(trim((string) $request->input('email')))]);
        } catch (\Throwable $e) {
            report($e);
        }

        AuditLogger::log('password_reset_requested', null, 'auth', null, [], $request);

        return response()->json([
            'message' => 'If an account matches that email, a password reset link has been sent. The link expires in 60 minutes.',
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)->letters()->numbers()],
        ]);

        $status = Password::reset(
            ['email' => strtolower(trim($data['email'])), 'token' => $data['token'], 'password' => $data['password'], 'password_confirmation' => $request->input('password_confirmation')],
            function (User $user, string $password) {
                $user->forceFill([
                    'password' => Hash::make($password),
                    'remember_token' => Str::random(60),
                ])->save();
                // A reset must end every existing session / API token.
                $user->tokens()->delete();
                event(new PasswordReset($user));
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json(['message' => 'This password reset link is invalid or has expired. Request a new one.'], 422);
        }

        $user = User::where('email', strtolower(trim($data['email'])))->first();
        AuditLogger::log('password_reset_completed', $user, 'user', $user?->id, [], $request);

        return response()->json(['message' => 'Your password has been reset. You can now sign in.']);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'confirmed', 'different:current_password', PasswordRule::min(8)->letters()->numbers()],
        ]);

        $user = $request->user();
        if (!Hash::check($data['current_password'], $user->password)) {
            return response()->json([
                'message' => 'The given data was invalid.',
                'errors' => ['current_password' => ['Current password is incorrect.']],
            ], 422);
        }

        $user->forceFill(['password' => Hash::make($data['password'])])->save();

        // Revoke every other API token; keep the current request's token if it is one.
        $current = $user->currentAccessToken();
        $user->tokens()
            ->when($current && isset($current->id), fn ($q) => $q->where('id', '!=', $current->id))
            ->delete();

        $this->recordLogin($user, 'password_changed', $request);
        AuditLogger::log('password_changed', $user, 'user', $user->id, [], $request);

        return response()->json(['message' => 'Password updated. Other sessions have been signed out.']);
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
            'sms_updates' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $before = $user->sms_updates;
        $user->update(array_filter([
            'preferred_language' => $data['preferred_language'] ?? $user->preferred_language,
            'accessibility_settings' => $data['accessibility_settings'] ?? $user->accessibility_settings,
            'sms_updates' => array_key_exists('sms_updates', $data) && $data['sms_updates'] !== null ? (bool) $data['sms_updates'] : null,
        ], fn ($v) => $v !== null));
        if ($user->sms_updates !== $before) {
            AuditLogger::log($user->sms_updates ? 'sms_updates_enabled' : 'sms_updates_disabled', $user, 'user', $user->id, [], $request);
        }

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

    /**
     * SPA clients authenticate with the Sanctum session cookie. A bearer token is only
     * minted for API / mobile clients that explicitly ask for one with `device_name`,
     * so browser responses never carry a long-lived credential.
     */
    private function authPayload(Request $request, User $user): array
    {
        $payload = ['user' => $user->toSafeArray()];
        if ($request->filled('device_name')) {
            $payload['token'] = $user->createToken(
                substr((string) $request->input('device_name'), 0, 80),
                ['*'],
                now()->addMinutes((int) config('session.lifetime', 60))
            )->plainTextToken;
        }
        return $payload;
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
