<?php

namespace App\Http\Controllers\Api;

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
use App\Services\Evaluation\EvaluationEngine;
use App\Services\Security\AuditLogger;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AdminController extends Controller
{
    public function analytics(): JsonResponse
    {
        $total = Application::count();
        $completed = Application::where('status', 'demo_registration_completed')->count();
        $pending = Application::whereIn('status', ['submitted', 'under_officer_review', 'payment_pending'])->count();
        $corrections = Application::whereIn('status', ['correction_required', 'returned_for_clarification'])->count();

        $byStatus = Application::select('status', DB::raw('COUNT(*) as count'))
            ->groupBy('status')
            ->orderByDesc('count')
            ->get();

        $byLanguage = Application::select('language', DB::raw('COUNT(*) as count'))
            ->groupBy('language')
            ->get();

        $abandonmentByStep = Application::whereNotIn('status', ['submitted', 'demo_registration_completed'])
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
                'applicant_name' => $a->profile?->full_name ?? 'Unnamed',
                'status' => $a->status,
                'language' => $a->language,
                'readiness_score' => $a->readiness_score,
                'assigned_officer' => $a->activeAssignment?->officer?->name,
                'assigned_officer_id' => $a->activeAssignment?->officer_user_id,
            ]);

        return response()->json([
            'synthetic_notice' => 'Statistics computed live from synthetic demonstration database records.',
            'kpis' => [
                'total_applications' => $total,
                'completed_applications' => $completed,
                'pending_applications' => $pending,
                'correction_requests' => $corrections,
                'completion_rate' => $total > 0 ? round(($completed / $total) * 100, 1) : 0,
                'correction_rate' => $total > 0 ? round(($corrections / $total) * 100, 1) : 0,
                'avg_processing_hours' => $avgHours,
            ],
            'by_status' => $byStatus,
            'by_language' => $byLanguage,
            'abandonment_by_step' => $abandonmentByStep,
            'common_errors' => $commonErrors,
            'officer_workload' => $officerWorkload,
            'document_quality' => $docStats,
            'recent_applications' => $recentApps,
        ]);
    }

    public function users(): JsonResponse
    {
        $users = User::with('role')
            ->orderByDesc('is_demo')
            ->orderBy('id')
            ->limit(60)
            ->get()
            ->map(fn ($u) => $u->toSafeArray());

        return response()->json([
            'users' => $users,
            'roles' => Role::all(['id', 'slug', 'name']),
        ]);
    }

    public function updateUserRole(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['role' => ['required', 'in:citizen,officer,admin']]);
        $target = User::findOrFail($id);
        $role = Role::where('slug', $data['role'])->firstOrFail();
        $target->update(['role_id' => $role->id]);

        AuditLogger::log('user_role_updated', $request->user(), 'user', $target->id, ['new_role' => $data['role']], $request);

        return response()->json(['user' => $target->fresh()->load('role')->toSafeArray()]);
    }

    public function assignOfficer(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        $data = $request->validate([
            'officer_user_id' => ['required', 'integer', 'exists:users,id'],
            'priority' => ['nullable', 'in:normal,high,urgent'],
        ]);

        $officer = User::with('role')->findOrFail($data['officer_user_id']);
        if (!$officer->hasRole('officer', 'admin')) {
            return response()->json(['message' => 'Selected user is not a verification officer.'], 422);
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

    public function auditLogs(): JsonResponse
    {
        $logs = AuditLog::latest('created_at')->limit(100)->get();
        return response()->json(['logs' => $logs]);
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

    public function exportCsv(): StreamedResponse
    {
        $apps = Application::with('profile')->orderBy('id')->get();
        return response()->streamDownload(function () use ($apps) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Reference', 'Applicant', 'Status', 'KYC Route', 'Language', 'Readiness Score', 'Demo PRAN', 'Updated At']);
            foreach ($apps as $a) {
                fputcsv($out, [
                    $a->reference_number,
                    $a->profile?->full_name ?? '',
                    $a->status,
                    $a->kyc_route ?? '',
                    $a->language,
                    $a->readiness_score,
                    $a->demo_pran ?? '',
                    $a->updated_at?->toIso8601String() ?? '',
                ]);
            }
            fclose($out);
        }, 'pensionsetu-synthetic-applications.csv', ['Content-Type' => 'text/csv']);
    }

    public function exportPdfReport()
    {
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

    public function evaluationRuns(): JsonResponse
    {
        return response()->json([
            'runs' => EvaluationRun::latest('ran_at')->limit(15)->get(),
        ]);
    }
}
