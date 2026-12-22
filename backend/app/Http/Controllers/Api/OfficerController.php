<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\ApplicationStatusHistory;
use App\Models\CorrectionRequest;
use App\Models\OfficerAssignment;
use App\Models\ReviewComment;
use App\Models\ValidationResult;
use App\Services\Notifications\NotificationService;
use App\Services\Security\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class OfficerController extends Controller
{
    public function __construct(private readonly ApplicationController $appController) {}

    public function cases(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = Application::with(['profile', 'validationResults', 'documents', 'activeAssignment.officer'])
            ->latest('updated_at');

        // Strict RBAC enforcement: officers see ONLY assigned cases!
        if ($user->roleSlug() === 'officer') {
            $query->whereHas('assignments', function ($q) use ($user) {
                $q->where('officer_user_id', $user->id);
            });
        }

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('reference_number', 'like', "%{$search}%")
                    ->orWhereHas('profile', fn ($pq) => $pq->where('full_name', 'like', "%{$search}%"));
            });
        }
        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }

        $items = $query->limit(60)->get()->map(function (Application $a) {
            $openFlags = $a->validationResults->where('status', 'open')->where('severity', '!=', 'passed')->count();
            return [
                'uuid' => $a->uuid,
                'reference_number' => $a->reference_number,
                'applicant_name' => $a->profile?->full_name ?? 'Unnamed',
                'status' => $a->status,
                'language' => $a->language,
                'kyc_route' => $a->kyc_route,
                'readiness_score' => $a->readiness_score,
                'open_flags' => $openFlags,
                'priority' => $a->activeAssignment?->priority ?? 'normal',
                'assigned_officer' => $a->activeAssignment?->officer?->name,
                'is_demo' => (bool) $a->is_demo,
                'demo_scenario' => $a->demo_scenario,
                'updated_at' => $a->updated_at?->toIso8601String(),
            ];
        });

        // Sort priority first (urgent > high > normal)
        $prioWeight = ['urgent' => 0, 'high' => 1, 'normal' => 2];
        $sorted = $items->sortBy(fn ($row) => $prioWeight[$row['priority']] ?? 3)->values();

        return response()->json([
            'summary' => [
                'assigned' => $sorted->count(),
                'pending_review' => $sorted->whereIn('status', ['under_officer_review', 'submitted'])->count(),
                'correction_open' => $sorted->where('status', 'correction_required')->count(),
                'approved' => $sorted->where('status', 'demo_registration_completed')->count(),
            ],
            'cases' => $sorted,
        ]);
    }

    public function show(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('view', $app);

        return response()->json([
            'application' => $this->appController->serializeApplication($this->appController->loadFull($app), true),
        ]);
    }

    public function reviewAction(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('review', $app);

        $data = $request->validate([
            'action' => ['required', 'in:request_correction,request_replacement,approve_demo,return_clarification,resolve_flag,add_comment'],
            'comment' => ['nullable', 'string', 'max:1000'],
            'visibility' => ['nullable', 'in:citizen,internal'],
            'field_path' => ['nullable', 'string', 'max:80'],
            'step_number' => ['nullable', 'integer', 'min:1', 'max:10'],
            'validation_result_id' => ['nullable', 'integer'],
        ]);

        $officer = $request->user();

        DB::transaction(function () use ($app, $data, $officer) {
            $prevStatus = $app->status;

            if ($data['action'] === 'add_comment') {
                ReviewComment::create([
                    'application_id' => $app->id,
                    'user_id' => $officer->id,
                    'visibility' => $data['visibility'] ?? 'citizen',
                    'section' => $data['field_path'] ?? 'general',
                    'comment' => $data['comment'] ?: 'Reviewed by officer.',
                ]);
                return;
            }

            if ($data['action'] === 'resolve_flag' && !empty($data['validation_result_id'])) {
                $flag = ValidationResult::where('id', $data['validation_result_id'])
                    ->where('application_id', $app->id)
                    ->firstOrFail();
                $flag->update([
                    'status' => 'resolved',
                    'resolved_by' => $officer->id,
                    'resolved_at' => now(),
                    'resolution_note' => $data['comment'] ?: 'Manually verified by officer.',
                ]);
                return;
            }

            if (in_array($data['action'], ['request_correction', 'request_replacement'], true)) {
                $app->update(['status' => 'correction_required', 'last_saved_at' => now()]);
                CorrectionRequest::create([
                    'application_id' => $app->id,
                    'officer_user_id' => $officer->id,
                    'field_path' => $data['field_path'] ?? ($data['action'] === 'request_replacement' ? 'documents.identity_proof' : 'profile.dob'),
                    'step_number' => $data['step_number'] ?? ($data['action'] === 'request_replacement' ? 5 : 3),
                    'reason_code' => strtoupper($data['action']),
                    'message' => $data['comment'] ?: ($data['action'] === 'request_replacement'
                        ? 'Please upload a clearer fictional sample document.'
                        : 'Please review and correct the highlighted field.'),
                    'status' => 'open',
                ]);
                NotificationService::notifyCitizen(
                    $app,
                    'officer_correction',
                    'Correction requested by officer',
                    'అధికారి సవరణ కోరారు',
                    'अधिकारी ने सुधार का अनुरोध किया',
                    $data['comment'] ?: 'Please update the highlighted item and resubmit.',
                    $data['comment'] ?: 'దయచేసి సూచించిన అంశాన్ని సవరించి మళ్ళీ సమర్పించండి.',
                    $data['comment'] ?: 'कृपया चिह्नित विवरण सुधारकर पुनः जमा करें।'
                );
            } elseif ($data['action'] === 'return_clarification') {
                $app->update(['status' => 'returned_for_clarification', 'last_saved_at' => now()]);
                NotificationService::notifyCitizen(
                    $app,
                    'clarification',
                    'Application returned for clarification',
                    'వివరణ కోసం దరఖాస్తు తిప్పి పంపబడింది',
                    'स्पष्टीकरण हेतु आवेदन लौटाया गया',
                    $data['comment'] ?: 'Please provide clarification on your submission.',
                    $data['comment'] ?: 'దయచేసి మీ దరఖాస్తుపై వివరణ అందించండి.',
                    $data['comment'] ?: 'कृपया अपने आवेदन पर स्पष्टीकरण दें।'
                );
            } elseif ($data['action'] === 'approve_demo') {
                $pran = $app->demo_pran ?: 'DEMO-PRAN-' . strtoupper(substr(hash('sha256', $app->reference_number), 0, 6));
                $app->update([
                    'status' => 'demo_registration_completed',
                    'demo_pran' => $pran,
                    'completed_at' => now(),
                    'last_saved_at' => now(),
                ]);
                OfficerAssignment::where('application_id', $app->id)
                    ->where('status', 'active')
                    ->update(['status' => 'completed', 'completed_at' => now()]);
                $app->correctionRequests()->where('status', 'open')->update(['status' => 'verified', 'resolved_at' => now()]);
                NotificationService::notifyCitizen(
                    $app,
                    'approved_demo',
                    'Demo verification approved',
                    'డెమో ధృవీకరణ ఆమోదించబడింది',
                    'डेमो सत्यापन स्वीकृत हुआ',
                    "Verification officer approved demo case {$app->reference_number}. Demo PRAN: {$pran}.",
                    "అధికారి మీ డెమో దరఖాస్తు {$app->reference_number} ను ఆమోదించారు. PRAN: {$pran}.",
                    "अधिकारी ने डेमो आवेदन {$app->reference_number} को स्वीकृत किया। PRAN: {$pran}।"
                );
            }

            if (!empty($data['comment'])) {
                ReviewComment::create([
                    'application_id' => $app->id,
                    'user_id' => $officer->id,
                    'visibility' => 'citizen',
                    'section' => $data['field_path'] ?? 'review',
                    'comment' => $data['comment'],
                ]);
            }

            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => $prevStatus,
                'to_status' => $app->fresh()->status,
                'actor_user_id' => $officer->id,
                'actor_role' => $officer->roleSlug(),
                'reason' => ucwords(str_replace('_', ' ', $data['action'])),
                'comment' => $data['comment'] ?? null,
                'created_at' => now(),
            ]);
        });

        AuditLogger::log('officer_review_' . $data['action'], $officer, 'application', $app->uuid, [
            'field_path' => $data['field_path'] ?? null,
        ], $request);

        return response()->json([
            'application' => $this->appController->serializeApplication($this->appController->loadFull($app->fresh()), true),
        ]);
    }
}
