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
use App\Services\Validation\ValidationEngine;
use App\Support\ApplicationStatus;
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
                'approved' => $sorted->whereIn('status', [ApplicationStatus::COMPLETED, ApplicationStatus::READY_TO_SUBMIT])->count(),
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
            'action' => ['required', 'in:request_correction,request_replacement,approve,return_clarification,resolve_flag,add_comment'],
            'comment' => ['nullable', 'string', 'max:1000'],
            'visibility' => ['nullable', 'in:citizen,internal'],
            'field_path' => ['nullable', 'string', 'max:80', 'regex:/^[a-z_]+(\.[a-z_]+)*$/'],
            'step_number' => ['nullable', 'integer', 'min:1', 'max:10'],
            'validation_result_id' => ['nullable', 'integer'],
        ]);

        $officer = $request->user();
        // A Tatkal / existing-PRAN case already has its PRAN: officer actions must never send it
        // back into the payment path. It returns to "PRAN ready, profile pending" instead.
        $hasPran = !empty($app->pran);

        if (!ApplicationStatus::officerActionAllowed($data['action'], $app->status)) {
            return response()->json([
                'message' => "Action '{$data['action']}' is not allowed while the application is '{$app->status}'.",
            ], 409);
        }

        if ($data['action'] === 'approve') {
            $open = ValidationEngine::blockingIssues(
                $app->validationResults()->get()->map(fn ($r) => $r->toArray())->all()
            );
            if ($hasPran) {
                // Missing profile items are tracked by profile completeness (one-year deadline);
                // the officer only has to settle the items that needed a person's judgement.
                $open = array_values(array_filter($open, fn ($r) => ($r['severity'] ?? '') === 'human_review_required'));
            }
            if (!empty($open)) {
                return response()->json([
                    'message' => 'Resolve or verify all open blocking flags before approving.',
                    'open_flags' => array_map(fn ($r) => ['id' => $r['id'], 'rule_code' => $r['rule_code'], 'message' => $r['message_en']], $open),
                ], 422);
            }
        }

        if (in_array($data['action'], ['request_correction', 'request_replacement', 'return_clarification'], true) && empty(trim((string) ($data['comment'] ?? '')))) {
            return response()->json([
                'message' => 'The given data was invalid.',
                'errors' => ['comment' => ['Explain to the applicant what needs to change.']],
            ], 422);
        }

        DB::transaction(function () use ($app, $data, $officer, $hasPran) {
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
                $app->update(['status' => $hasPran ? ApplicationStatus::PRAN_PROFILE_PENDING : ApplicationStatus::CORRECTION_REQUIRED, 'last_saved_at' => now()]);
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
                    $data['comment'] ?: 'कृपया चिह्नित विवरण सुधारकर पुनः जमा करें।',
                    $hasPran ? "/profile-completeness/{$app->uuid}" : null
                );
            } elseif ($data['action'] === 'return_clarification') {
                $app->update(['status' => $hasPran ? ApplicationStatus::PRAN_PROFILE_PENDING : ApplicationStatus::RETURNED_FOR_CLARIFICATION, 'last_saved_at' => now()]);
                NotificationService::notifyCitizen(
                    $app,
                    'clarification',
                    'Application returned for clarification',
                    'వివరణ కోసం దరఖాస్తు తిప్పి పంపబడింది',
                    'स्पष्टीकरण हेतु आवेदन लौटाया गया',
                    $data['comment'] ?: 'Please provide clarification on your submission.',
                    $data['comment'] ?: 'దయచేసి మీ దరఖాస్తుపై వివరణ అందించండి.',
                    $data['comment'] ?: 'कृपया अपने आवेदन पर स्पष्टीकरण दें।',
                    $hasPran ? "/profile-completeness/{$app->uuid}" : null
                );
            } elseif ($data['action'] === 'approve') {
                // Officer verification clears the case for payment. The PRAN is only requested
                // from the CRA once the initial contribution is received (see submitAndPay).
                $app->update(['status' => $hasPran ? ApplicationStatus::PRAN_PROFILE_PENDING : ApplicationStatus::READY_TO_SUBMIT, 'last_saved_at' => now()]);
                OfficerAssignment::where('application_id', $app->id)
                    ->where('status', 'active')
                    ->update(['status' => 'completed', 'completed_at' => now()]);
                $app->correctionRequests()->whereIn('status', ['open', 'citizen_updated'])->update(['status' => 'verified', 'resolved_at' => now()]);
                NotificationService::notifyCitizen(
                    $app,
                    'officer_approved',
                    'Verification approved',
                    'ధృవీకరణ ఆమోదించబడింది',
                    'सत्यापन स्वीकृत हुआ',
                    $hasPran
                        ? "An officer has checked your application {$app->reference_number}. Finish the remaining profile items before your deadline."
                        : "Your application {$app->reference_number} has been verified. Complete your initial contribution to receive your PRAN.",
                    $hasPran
                        ? "అధికారి మీ దరఖాస్తు {$app->reference_number}ను తనిఖీ చేశారు. గడువులోపు మిగిలిన ప్రొఫైల్ వివరాలను పూర్తి చేయండి."
                        : "మీ దరఖాస్తు {$app->reference_number} ధృవీకరించబడింది. PRAN పొందడానికి మొదటి చందాను చెల్లించండి.",
                    $hasPran
                        ? "अधिकारी ने आपका आवेदन {$app->reference_number} जाँच लिया है। समय सीमा से पहले बाकी प्रोफ़ाइल विवरण पूरे करें।"
                        : "आपका आवेदन {$app->reference_number} सत्यापित हो गया है। PRAN प्राप्त करने के लिए प्रारंभिक अंशदान जमा करें।",
                    $hasPran ? "/profile-completeness/{$app->uuid}" : "/onboarding/{$app->uuid}?step=10"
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
