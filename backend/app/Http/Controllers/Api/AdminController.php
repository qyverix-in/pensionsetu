<?php

namespace App\Http\Controllers\Api;

use App\Contracts\Providers\SmsGatewayInterface;
use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\AuditLog;
use App\Models\Consent;
use App\Models\Document;
use App\Models\EvaluationRun;
use App\Models\OfficerAssignment;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use App\Models\ValidationResult;
use App\Services\Banking\IfscImporter;
use App\Services\Evaluation\EvaluationEngine;
use App\Services\Security\AuditLogger;
use App\Services\Security\PiiMasker;
use App\Support\ApplicationStatus;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AdminController extends Controller
{
    public function analytics(): JsonResponse
    {
        $total = Application::count();
        $completed = Application::where('status', ApplicationStatus::COMPLETED)->count();
        $pending = Application::whereIn('status', ['submitted', 'under_officer_review', 'payment_pending'])->count();
        $corrections = Application::whereIn('status', ['correction_required', 'returned_for_clarification'])->count();

        $byStatus = Application::select('status', DB::raw('COUNT(*) as count'))
            ->groupBy('status')
            ->orderByDesc('count')
            ->get();

        $byLanguage = Application::select('language', DB::raw('COUNT(*) as count'))
            ->groupBy('language')
            ->get();

        $abandonmentByStep = Application::whereNotIn('status', [ApplicationStatus::SUBMITTED, ApplicationStatus::COMPLETED, ApplicationStatus::WITHDRAWN])
            ->select('current_step as step', DB::raw('COUNT(*) as count'))
            ->groupBy('current_step')
            ->orderBy('current_step')
            ->get();

        $commonErrors = ValidationResult::where('severity', '!=', 'passed')
            ->select('rule_code', 'severity', DB::raw('COUNT(*) as count'))
            ->groupBy('rule_code', 'severity')
            ->orderByDesc('count')
            ->limit(8)
            ->get();

        // Average processing time (hours) across completed records (DB-agnostic PHP calculation)
        $completedApps = Application::whereNotNull('completed_at')->get(['created_at', 'completed_at']);
        $avgHours = $completedApps->count() > 0
            ? round($completedApps->avg(fn ($a) => max(1, $a->created_at->diffInHours($a->completed_at))), 1)
            : 0;

        // Anonymised aggregates only: counts, never names or identifiers.
        $byJourney = Application::select('journey_type', DB::raw('COUNT(*) as count'))
            ->groupBy('journey_type')
            ->get();

        $idleDrafts = Application::whereIn('status', ApplicationStatus::AUTO_MANAGED)
            ->where('last_saved_at', '<', now()->subDays(7))
            ->select('current_step as step', DB::raw('COUNT(*) as count'))
            ->groupBy('current_step')
            ->orderBy('current_step')
            ->get();

        $pendingVerifications = [
            'identity_documents_pending' => \App\Models\IdentityVerification::where('status', 'documents_pending')->count(),
            'documents_need_rescan' => Document::where('status', 'needs_rescan')->count(),
            'human_review_flags' => ValidationResult::where('severity', 'human_review_required')->where('status', 'open')->count(),
            'awaiting_officer' => Application::whereIn('status', [ApplicationStatus::SUBMITTED, ApplicationStatus::UNDER_OFFICER_REVIEW])->count(),
            'bank_unverified' => \App\Models\BankDetail::where('verification_status', '!=', 'verified')->count(),
        ];

        $profilePending = Application::where('status', ApplicationStatus::PRAN_PROFILE_PENDING)->whereNotNull('pran_generated_at')->get(['pran_generated_at']);
        $profileTracking = [
            'pending' => $profilePending->count(),
            'due_within_90_days' => $profilePending->filter(fn ($a) => $a->pran_generated_at->copy()->addDays(365)->between(now(), now()->addDays(90)))->count(),
            'overdue' => $profilePending->filter(fn ($a) => $a->pran_generated_at->copy()->addDays(365)->isPast())->count(),
        ];

        $submittedApps = Application::whereNotNull('submitted_at')->get(['created_at', 'submitted_at']);
        $avgHoursToSubmit = $submittedApps->count() > 0
            ? round($submittedApps->avg(fn ($a) => max(0, $a->created_at->diffInMinutes($a->submitted_at)) / 60), 1)
            : 0;

        $officerWorkload = User::whereHas('role', fn ($q) => $q->where('slug', 'officer'))
            ->withCount([
                'assignments as active_cases' => fn ($q) => $q->where('status', 'active'),
                'assignments as completed_cases' => fn ($q) => $q->where('status', 'completed'),
            ])
            ->get(['id', 'name', 'email']);

        $docStats = [
            'total' => Document::count(),
            'blurry' => Document::where('is_blurry', true)->count(),
            'glared' => Document::where('is_glared', true)->count(),
            'low_brightness' => Document::where('is_low_brightness', true)->count(),
            'incomplete' => Document::where('is_incomplete', true)->count(),
            'avg_quality_score' => round((float) (Document::avg('quality_score') ?? 0), 1),
        ];

        $recentApps = Application::with(['profile', 'activeAssignment.officer'])
            ->latest('updated_at')
            ->limit(20)
            ->get()
            ->map(fn ($a) => [
                'uuid' => $a->uuid,
                'reference_number' => $a->reference_number,
                // Analytics are anonymised: initials only.
                'applicant_name' => \App\Services\Security\PiiMasker::initials($a->profile?->full_name),
                'status' => $a->status,
                'language' => $a->language,
                'readiness_score' => $a->readiness_score,
                'assigned_officer' => $a->activeAssignment?->officer?->name,
                'assigned_officer_id' => $a->activeAssignment?->officer_user_id,
            ]);

        return response()->json([
            'kpis' => [
                'total_applications' => $total,
                'completed_applications' => $completed,
                'pending_applications' => $pending,
                'correction_requests' => $corrections,
                'completion_rate' => $total > 0 ? round(($completed / $total) * 100, 1) : 0,
                'correction_rate' => $total > 0 ? round(($corrections / $total) * 100, 1) : 0,
                'avg_processing_hours' => $avgHours,
                'avg_hours_to_submit' => $avgHoursToSubmit,
            ],
            'by_journey' => $byJourney,
            'idle_drafts_by_step' => $idleDrafts,
            'pending_verifications' => $pendingVerifications,
            'profile_tracking' => $profileTracking,
            'by_status' => $byStatus,
            'by_language' => $byLanguage,
            'abandonment_by_step' => $abandonmentByStep,
            'common_errors' => $commonErrors,
            'officer_workload' => $officerWorkload,
            'document_quality' => $docStats,
            'recent_applications' => $recentApps,
        ]);
    }

    public function users(Request $request): JsonResponse
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'role' => ['nullable', 'in:citizen,officer,admin'],
            'status' => ['nullable', 'in:active,inactive'],
            'per_page' => ['nullable', 'integer', 'min:5', 'max:100'],
        ]);

        $query = User::with('role')->orderBy('id');
        if (!empty($data['search'])) {
            $term = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $data['search']) . '%';
            $digits = preg_replace('/\D/', '', $data['search']);
            $query->where(function ($q) use ($term, $digits) {
                $q->where('name', 'like', $term)->orWhere('email', 'like', $term);
                // Mobiles are stored encrypted: an exact 10-digit number is matched by its hash.
                if (strlen($digits) === 10) {
                    $q->orWhere('mobile_hash', PiiMasker::hashIdentifier($digits));
                }
            });
        }
        if (!empty($data['role'])) {
            $query->whereHas('role', fn ($q) => $q->where('slug', $data['role']));
        }
        if (!empty($data['status'])) {
            $query->where('is_active', $data['status'] === 'active');
        }

        $page = $query->paginate($data['per_page'] ?? 25);

        return response()->json([
            'users' => collect($page->items())->map(fn ($u) => $u->toSafeArray())->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
            'roles' => Role::all(['id', 'slug', 'name']),
        ]);
    }

    /**
     * Add a verification officer or another administrator. The account has no usable
     * password: staff sign in with an SMS sign-in code sent to their own mobile (and can
     * set a password later through "Forgot password" by e-mail). They get one SMS saying
     * they were added; nothing personal is in it.
     */
    public function createStaff(Request $request, SmsGatewayInterface $sms): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:150'],
            'mobile' => ['required', 'regex:/^[6-9]\d{9}$/'],
            'role' => ['required', 'in:officer,admin'],
        ], [
            'mobile.regex' => 'Enter a 10-digit Indian mobile number.',
        ]);

        $email = strtolower(trim($data['email']));
        $hash = PiiMasker::hashIdentifier($data['mobile']);
        $existing = User::withTrashed()->with('role')
            ->where(fn ($q) => $q->where('email', $email)->orWhere('mobile_hash', $hash))
            ->first();
        if ($existing) {
            $field = $existing->email === $email ? 'email' : 'mobile';
            return response()->json([
                'message' => $existing->trashed()
                    ? 'This ' . ($field === 'email' ? 'e-mail' : 'mobile number') . ' belonged to an account that was deleted. Use a different one.'
                    : 'This ' . ($field === 'email' ? 'e-mail' : 'mobile number') . ' already has a PensionSetu account. Find it in the list below and change its role instead.',
                'errors' => [$field => ['Already registered.']],
                'existing_user_id' => $existing->trashed() ? null : $existing->id,
            ], 422);
        }

        $role = Role::where('slug', $data['role'])->firstOrFail();
        $user = User::create([
            'name' => trim($data['name']),
            'email' => $email,
            'mobile_hash' => $hash,
            'mobile_encrypted' => $data['mobile'],
            'mobile_masked' => PiiMasker::maskMobile($data['mobile']),
            'password' => Hash::make(Str::password(32)),
            'role_id' => $role->id,
            'preferred_language' => 'en',
            'is_demo' => false,
            'is_active' => true,
            'sms_updates' => false,
        ]);

        $what = $data['role'] === 'admin' ? 'an administrator' : 'a verification officer';
        $site = rtrim((string) config('pensionsetu.frontend_url'), '/');
        $smsSent = $sms->send(
            $data['mobile'],
            "PensionSetu: you have been added as {$what}. Sign in at {$site}/login with a sign-in code sent to this number.",
            ['template' => 'staff_welcome', 'priority' => 3, 'idempotency_key' => 'pensionsetu-staff-welcome-' . $user->id],
        );

        AuditLogger::log('staff_created', $request->user(), 'user', $user->id, [
            'role' => $data['role'],
            'welcome_sms' => $smsSent,
        ], $request);

        return response()->json([
            'user' => $user->load('role')->toSafeArray(),
            'welcome_sms_sent' => $smsSent,
        ], 201);
    }

    public function updateUserRole(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['role' => ['required', 'in:citizen,officer,admin']]);
        $target = User::with('role')->findOrFail($id);

        if ($target->id === $request->user()->id && $data['role'] !== 'admin') {
            return response()->json(['message' => 'You cannot remove your own administrator role.'], 422);
        }
        if ($target->hasRole('admin') && $data['role'] !== 'admin' && $this->activeAdminCount() <= 1) {
            return response()->json(['message' => 'At least one active administrator must remain.'], 422);
        }

        $previous = $target->roleSlug();
        $role = Role::where('slug', $data['role'])->firstOrFail();
        $target->update(['role_id' => $role->id]);

        // Privilege change: force re-authentication with the new role.
        if ($previous !== $data['role']) {
            $target->tokens()->delete();
            if ($previous === 'officer') {
                OfficerAssignment::where('officer_user_id', $target->id)->where('status', 'active')
                    ->update(['status' => 'reassigned', 'completed_at' => now()]);
            }
        }

        AuditLogger::log('user_role_updated', $request->user(), 'user', $target->id, ['from_role' => $previous, 'new_role' => $data['role']], $request);

        return response()->json(['user' => $target->fresh()->load('role')->toSafeArray()]);
    }

    public function updateUserStatus(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'is_active' => ['required', 'boolean'],
            'reason' => ['nullable', 'string', 'max:300'],
        ]);
        $target = User::with('role')->findOrFail($id);

        if ($target->id === $request->user()->id) {
            return response()->json(['message' => 'You cannot deactivate your own account.'], 422);
        }
        if (!$data['is_active'] && $target->hasRole('admin') && $this->activeAdminCount() <= 1) {
            return response()->json(['message' => 'At least one active administrator must remain.'], 422);
        }

        $target->update(['is_active' => (bool) $data['is_active']]);
        if (!$data['is_active']) {
            $target->tokens()->delete();
            // Release the officer's open cases so they are not stranded.
            OfficerAssignment::where('officer_user_id', $target->id)->where('status', 'active')
                ->update(['status' => 'reassigned', 'completed_at' => now()]);
        }

        AuditLogger::log($data['is_active'] ? 'user_activated' : 'user_deactivated', $request->user(), 'user', $target->id, [
            'reason' => $data['reason'] ?? null,
        ], $request);

        return response()->json(['user' => $target->fresh()->load('role')->toSafeArray()]);
    }

    private function activeAdminCount(): int
    {
        return User::where('is_active', true)->whereHas('role', fn ($q) => $q->where('slug', 'admin'))->count();
    }

    public function assignOfficer(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        $data = $request->validate([
            'officer_user_id' => ['required', 'integer', 'exists:users,id'],
            'priority' => ['nullable', 'in:normal,high,urgent'],
        ]);

        $officer = User::with('role')->findOrFail($data['officer_user_id']);
        if (!$officer->hasRole('officer', 'admin') || !$officer->is_active) {
            return response()->json(['message' => 'Selected user is not an active verification officer.'], 422);
        }
        if (ApplicationStatus::isTerminal($app->status)) {
            return response()->json(['message' => 'Completed or withdrawn applications cannot be reassigned.'], 409);
        }

        OfficerAssignment::where('application_id', $app->id)
            ->where('status', 'active')
            ->update(['status' => 'reassigned', 'completed_at' => now()]);

        $assignment = OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'assigned_by' => $request->user()->id,
            'priority' => $data['priority'] ?? 'normal',
            'status' => 'active',
            'assigned_at' => now(),
        ]);

        AuditLogger::log('officer_assigned', $request->user(), 'application', $app->uuid, [
            'officer_id' => $officer->id,
            'priority' => $assignment->priority,
        ], $request);

        return response()->json(['assignment' => $assignment]);
    }

    public function consents(): JsonResponse
    {
        $items = Consent::with(['user:id,name,email', 'application:id,reference_number'])
            ->latest()
            ->limit(80)
            ->get();
        return response()->json(['consents' => $items]);
    }

    public function auditLogs(Request $request): JsonResponse
    {
        $data = $request->validate([
            'action' => ['nullable', 'string', 'max:80'],
            'entity_type' => ['nullable', 'string', 'max:40'],
            'entity_id' => ['nullable', 'string', 'max:64'],
            'user_id' => ['nullable', 'integer'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:200'],
        ]);

        $query = AuditLog::latest('created_at')->latest('id');
        foreach (['entity_type', 'entity_id', 'user_id'] as $f) {
            if (!empty($data[$f])) {
                $query->where($f, $data[$f]);
            }
        }
        if (!empty($data['action'])) {
            $query->where('action', 'like', str_replace(['%', '_'], ['\\%', '\\_'], $data['action']) . '%');
        }
        if (!empty($data['from'])) {
            $query->where('created_at', '>=', $data['from']);
        }
        if (!empty($data['to'])) {
            $query->where('created_at', '<=', $data['to']);
        }

        $page = $query->paginate($data['per_page'] ?? 100);

        return response()->json([
            'logs' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function settings(): JsonResponse
    {
        return response()->json(['settings' => SystemSetting::orderBy('key')->get()]);
    }

    public function updateSetting(Request $request, string $key): JsonResponse
    {
        $setting = SystemSetting::where('key', $key)->firstOrFail();
        $data = $request->validate(['value' => ['required', 'array']]);
        $setting->update(['value' => $data['value'], 'updated_by' => $request->user()->id]);

        AuditLogger::log('system_setting_updated', $request->user(), 'setting', $key, [], $request);
        return response()->json(['setting' => $setting]);
    }

    public function exportCsv(Request $request): StreamedResponse
    {
        AuditLogger::log('applications_exported_csv', $request->user(), 'export', 'applications', [], $request);

        return response()->streamDownload(function () {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Reference', 'Applicant', 'Status', 'KYC Route', 'Language', 'Readiness Score', 'PRAN', 'Updated At']);
            // Stream in chunks so large datasets do not exhaust memory.
            Application::with('profile')->orderBy('id')->chunk(500, function ($apps) use ($out) {
                foreach ($apps as $a) {
                    fputcsv($out, array_map([self::class, 'csvSafe'], [
                    $a->reference_number,
                    $a->profile?->full_name ?? '',
                    $a->status,
                    $a->kyc_route ?? '',
                    $a->language,
                    $a->readiness_score,
                    $a->pran ?? '',
                    $a->updated_at?->toIso8601String() ?? '',
                    ]));
                }
            });
            fclose($out);
        }, 'pensionsetu-applications-' . now()->format('Ymd-His') . '.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * Neutralise spreadsheet formula injection (=, +, -, @, tab, CR) in user-controlled cells.
     */
    public static function csvSafe(mixed $value): string
    {
        $v = (string) ($value ?? '');
        return $v !== '' && in_array($v[0], ['=', '+', '-', '@', "\t", "\r"], true) ? "'" . $v : $v;
    }

    public function exportPdfReport(Request $request)
    {
        AuditLogger::log('admin_report_exported_pdf', $request->user(), 'export', 'admin_report', [], $request);
        $analytics = $this->analytics()->getData(true);
        $latestEval = EvaluationRun::latest('ran_at')->first();
        $pdf = Pdf::loadView('pdf.admin-report', [
            'analytics' => $analytics,
            'eval' => $latestEval,
        ])->setPaper('a4');

        return $pdf->download('pensionsetu-admin-report.pdf');
    }

    public function runEvaluation(Request $request, EvaluationEngine $engine): JsonResponse
    {
        $run = $engine->run($request->user());
        AuditLogger::log('synthetic_evaluation_run', $request->user(), 'evaluation_run', $run->uuid, [
            'total_cases' => $run->total_cases,
            'baseline_tp' => $run->baseline_metrics['tp'] ?? 0,
            'pensionsetu_tp' => $run->pensionsetu_metrics['tp'] ?? 0,
        ], $request);

        return response()->json($engine->formatRun($run));
    }

    public function importIfsc(Request $request, IfscImporter $importer): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'mimes:csv,txt', 'max:51200']]);

        try {
            $result = $importer->import($request->file('file')->getRealPath());
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        AuditLogger::log('ifsc_directory_imported', $request->user(), 'ifsc_directory', null, $result, $request);

        return response()->json(['message' => "Imported {$result['imported']} IFSC entries ({$result['skipped']} invalid rows skipped).", 'result' => $result]);
    }

    public function evaluationRuns(): JsonResponse
    {
        return response()->json([
            'runs' => EvaluationRun::latest('ran_at')->limit(15)->get(),
        ]);
    }
}
