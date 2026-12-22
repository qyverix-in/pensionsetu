<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\AppNotification;
use App\Models\Consent;
use App\Models\LoginHistory;
use App\Services\Security\AuditLogger;
use App\Support\ApplicationStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Data-principal rights (DPDP Act 2023): access to one's own data, and erasure.
 */
class AccountController extends Controller
{
    public function __construct(private readonly ApplicationController $applications) {}

    public function exportData(Request $request): JsonResponse
    {
        $user = $request->user()->load('role');

        $apps = Application::where('user_id', $user->id)->get()
            ->map(fn (Application $a) => $this->applications->serializeApplication($this->applications->loadFull($a)));

        AuditLogger::log('personal_data_exported', $user, 'user', $user->id, [], $request);

        return response()->json([
            'generated_at' => now()->toIso8601String(),
            'notice' => 'Copy of the personal data PensionSetu holds about you. Sensitive identifiers are shown masked.',
            'account' => $user->toSafeArray(),
            'applications' => $apps,
            'consents' => Consent::where('user_id', $user->id)->latest()->get(),
            'notifications' => AppNotification::where('user_id', $user->id)->latest()->get(),
            'login_history' => LoginHistory::where('user_id', $user->id)->latest('created_at')->limit(200)->get(),
        ], 200, [
            'Content-Disposition' => 'attachment; filename="pensionsetu-my-data-' . now()->format('Ymd') . '.json"',
        ]);
    }

    public function deleteAccount(Request $request): JsonResponse
    {
        $user = $request->user();

        $request->validate([
            'confirm' => ['required', 'in:DELETE'],
            'password' => ['required', 'string'],
        ]);

        if (!$user->hasRole('citizen')) {
            return response()->json(['message' => 'Staff accounts must be removed by an administrator.'], 403);
        }
        if (!Hash::check((string) $request->input('password'), $user->password)) {
            return response()->json([
                'message' => 'The given data was invalid.',
                'errors' => ['password' => ['Password is incorrect.']],
            ], 422);
        }

        // Applications with an issued PRAN or under review are retained for regulatory record-keeping.
        $retained = Application::where('user_id', $user->id)
            ->whereIn('status', [ApplicationStatus::COMPLETED, ApplicationStatus::UNDER_OFFICER_REVIEW, ApplicationStatus::SUBMITTED])
            ->count();
        if ($retained > 0) {
            return response()->json([
                'message' => 'Your account has an application that is completed or under review and must be retained under record-keeping rules. Contact support to raise an erasure request.',
            ], 409);
        }

        DB::transaction(function () use ($user) {
            $apps = Application::where('user_id', $user->id)->get();
            foreach ($apps as $app) {
                Storage::disk('local')->deleteDirectory('documents/' . $app->uuid);
                $app->forceDelete(); // child rows cascade at the database level
            }
            AppNotification::where('user_id', $user->id)->delete();
            Consent::where('user_id', $user->id)->update(['granted' => false, 'revoked_at' => now()]);

            $user->tokens()->delete();
            $user->forceFill([
                'name' => 'Deleted user',
                'email' => 'deleted-' . Str::uuid() . '@deleted.invalid',
                'mobile_hash' => null,
                'mobile_encrypted' => null,
                'mobile_masked' => null,
                'password' => Hash::make(Str::random(40)),
                'is_active' => false,
            ])->save();
            $user->delete(); // soft delete keeps referential integrity for audit trails
        });

        AuditLogger::log('account_deleted', null, 'user', $user->id, ['applications_erased' => true], $request);

        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['message' => 'Your account and onboarding data have been deleted.']);
    }

    public function notifications(Request $request): JsonResponse
    {
        $page = AppNotification::where('user_id', $request->user()->id)
            ->latest()
            ->paginate((int) min(50, max(5, (int) $request->query('per_page', 20))));

        return response()->json([
            'notifications' => $page->items(),
            'unread_count' => AppNotification::where('user_id', $request->user()->id)->whereNull('read_at')->count(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function markNotificationRead(Request $request, string $uuid): JsonResponse
    {
        $n = AppNotification::where('uuid', $uuid)->where('user_id', $request->user()->id)->firstOrFail();
        if (!$n->read_at) {
            $n->update(['read_at' => now()]);
        }
        return response()->json(['notification' => $n]);
    }
}
