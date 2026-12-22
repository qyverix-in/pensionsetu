<?php

namespace App\Http\Controllers\Api;

use App\Contracts\Providers\CraProviderInterface;
use App\Contracts\Providers\PaymentGatewayInterface;
use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\ApplicationStatusHistory;
use App\Models\Consent;
use App\Models\Contribution;
use App\Models\PaymentTransaction;
use App\Models\ValidationResult;
use App\Services\Notifications\NotificationService;
use App\Services\Security\AuditLogger;
use App\Services\Validation\ValidationEngine;
use App\Services\Workflow\ProfileCompleteness;
use App\Support\ApplicationStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Registration journeys beyond the regular 10-step flow:
 *  - choosing / switching the journey on a fresh draft
 *  - Tatkal NPS: instant PRAN on existing bank KYC, profile completed afterwards
 *  - profile-completeness tracking, completion and consent-based reminders
 *  - the applicant confirming a "please confirm" item (e.g. a name spelling variation)
 */
class JourneyController extends Controller
{
    public function __construct(
        private readonly ValidationEngine $validator,
        private readonly ProfileCompleteness $completeness,
        private readonly ApplicationController $applications,
    ) {}

    public function changeJourney(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $data = $request->validate(['journey_type' => ['required', 'in:regular,tatkal']]);

        if ($app->pran || !in_array($app->status, ApplicationStatus::AUTO_MANAGED, true)) {
            return response()->json(['message' => 'The journey can only be changed before a PRAN is generated or the application is submitted.'], 409);
        }

        $app->update([
            'journey_type' => $data['journey_type'],
            'kyc_route' => $data['journey_type'] === 'tatkal' ? 'bank_kyc' : $app->kyc_route,
            'last_saved_at' => now(),
        ]);
        $this->validator->evaluateAndPersist($app);
        AuditLogger::log('journey_changed', $request->user(), 'application', $app->uuid, ['journey' => $data['journey_type']], $request);

        return response()->json(['application' => $this->applications->serializeApplication($this->applications->loadFull($app->fresh()))]);
    }

    /** What still blocks a Tatkal PRAN (empty = ready). */
    private function tatkalBlockers(Application $app): array
    {
        $app->loadMissing(['identityVerifications', 'bankDetail', 'profile', 'consents', 'pensionPreference']);
        $blockers = [];
        $add = function (string $code, string $msg, int $step) use (&$blockers): void {
            $blockers[] = ['code' => $code, 'message' => $msg, 'step' => $step];
        };

        if ($app->journey_type !== 'tatkal') {
            $add('NOT_TATKAL', 'This application is not on the Tatkal journey.', 1);
        }
        if (!$app->identityVerifications->where('provider', 'bank_kyc')->where('status', 'verified')->count()) {
            $add('BANK_KYC_MISSING', 'Fetch your KYC from your bank first.', 1);
        }
        $p = $app->profile;
        if (empty($p?->full_name) || empty($p?->dob) || empty($p?->gender)) {
            $add('PERSONAL_MISSING', 'Confirm your name, date of birth and gender.', 2);
        }
        if (!$app->bankDetail || $app->bankDetail->verification_status !== 'verified') {
            $add('BANK_ACCOUNT_MISSING', 'Verify the bank account your contributions will come from.', 3);
        }
        if (!$app->consents->where('granted', true)->whereNull('revoked_at')->count()) {
            $add('CONSENT_MISSING', 'Give consent to use your bank KYC.', 1);
        }
        foreach (ValidationEngine::blockingIssues($app->validationResults()->get()->toArray()) as $issue) {
            if (in_array($issue['rule_code'], ['MATCH_DOB_DOC', 'MATCH_NAME_DOC', 'FMT_INVALID_DOB', 'DUPLICATE_APPLICATION'], true)) {
                $add($issue['rule_code'], $issue['message_en'], 2);
            }
        }
        return $blockers;
    }

    public function tatkalStatus(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('view', $app);
        $this->validator->evaluateAndPersist($app);

        $blockers = $this->tatkalBlockers($app->fresh());
        return response()->json(['allowed' => empty($blockers) && !$app->pran, 'blockers' => $blockers]);
    }

    public function tatkalActivate(
        Request $request,
        string $uuid,
        PaymentGatewayInterface $paymentGateway,
        CraProviderInterface $craProvider,
    ): JsonResponse {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('submit', $app);

        $min = (int) config('pensionsetu.min_contribution', 500);
        $data = $request->validate([
            'payment_method' => ['required', 'in:upi,netbanking,card'],
            'amount' => ['nullable', 'numeric', "min:{$min}", 'max:1000000'],
            'declaration_accepted' => ['required', 'accepted'],
        ]);

        if ($app->pran) {
            return response()->json([
                'message' => 'PRAN already generated.',
                'deduplicated' => true,
                'application' => $this->applications->serializeApplication($this->applications->loadFull($app)),
            ]);
        }
        if (!in_array($app->status, [...ApplicationStatus::AUTO_MANAGED, ApplicationStatus::PAYMENT_PENDING], true)) {
            return response()->json(['message' => "Application in status '{$app->status}' cannot be activated."], 409);
        }

        $lock = Cache::lock("submit-application:{$app->id}", 30);
        if (!$lock->get()) {
            return response()->json(['message' => 'Activation is already in progress. Please wait.'], 409);
        }

        try {
            $this->validator->evaluateAndPersist($app);
            $blockers = $this->tatkalBlockers($app->fresh());
            if ($blockers) {
                return response()->json(['message' => 'A few details are still needed before your Tatkal PRAN.', 'blockers' => $blockers], 422);
            }

            $amount = (float) ($data['amount'] ?? $min);
            $idemKey = "tatkal-{$app->uuid}-{$app->version}";
            $charge = $paymentGateway->charge($amount, $data['payment_method'], $idemKey);
            $user = $request->user();

            DB::transaction(function () use ($app, $amount, $data, $idemKey, $charge, $craProvider, $user) {
                $contrib = Contribution::firstOrCreate(
                    ['application_id' => $app->id, 'tier' => 'tier_1'],
                    ['amount' => $amount, 'currency' => 'INR', 'status' => 'pending']
                );
                PaymentTransaction::updateOrCreate(
                    ['idempotency_key' => $idemKey],
                    [
                        'application_id' => $app->id,
                        'contribution_id' => $contrib->id,
                        'gateway_reference' => $charge['gateway_reference'],
                        'amount' => $amount,
                        'status' => $charge['status'],
                        'payment_method' => $data['payment_method'],
                        'failure_reason' => $charge['failure_reason'] ?? null,
                        'paid_at' => $charge['success'] ? now() : null,
                    ]
                );

                if (!$charge['success']) {
                    $app->update(['status' => ApplicationStatus::PAYMENT_PENDING, 'last_saved_at' => now()]);
                    return;
                }

                $contrib->update(['status' => 'paid']);
                $pran = $craProvider->issuePran($app->reference_number, null)['pran'];
                $prev = $app->status;
                $app->update([
                    'status' => ApplicationStatus::PRAN_PROFILE_PENDING,
                    'pran' => $pran,
                    'pran_generated_at' => now(),
                    'submitted_at' => now(),
                    'last_saved_at' => now(),
                ]);
                ApplicationStatusHistory::create([
                    'application_id' => $app->id,
                    'from_status' => $prev,
                    'to_status' => ApplicationStatus::PRAN_PROFILE_PENDING,
                    'actor_user_id' => $user->id,
                    'actor_role' => $user->roleSlug(),
                    'reason' => 'Tatkal PRAN generated on existing bank KYC. Profile completion due within one year.',
                    'comment' => 'PRAN ending ' . substr($pran, -4),
                    'created_at' => now(),
                ]);

                $deadline = now()->addDays(ProfileCompleteness::COMPLETION_WINDOW_DAYS)->format('d/m/Y');
                NotificationService::notifyCitizen(
                    $app,
                    'tatkal_pran_generated',
                    'Your PRAN is ready',
                    'మీ PRAN సిద్ధంగా ఉంది',
                    'आपका PRAN तैयार है',
                    "Your Tatkal PRAN (ending " . substr($pran, -4) . ") is active. Complete your remaining profile details by {$deadline} to avoid a freeze on withdrawals. Contributions can continue.",
                    "మీ తత్కాల్ PRAN (చివరి అంకెలు " . substr($pran, -4) . ") సక్రియంగా ఉంది. ఉపసంహరణలు నిలిచిపోకుండా {$deadline} లోపు మిగిలిన వివరాలు పూర్తి చేయండి. చందాలు కొనసాగించవచ్చు.",
                    "आपका तत्काल PRAN (अंतिम अंक " . substr($pran, -4) . ") सक्रिय है। निकासी पर रोक से बचने के लिए {$deadline} तक बाकी प्रोफ़ाइल विवरण पूरा करें। योगदान जारी रख सकते हैं।",
                    "/profile-completeness/{$app->uuid}"
                );
            });

            AuditLogger::log('tatkal_activation', $user, 'application', $app->uuid, [
                'status' => $charge['status'],
                'amount' => $amount,
            ], $request);

            return response()->json([
                'result' => $charge,
                'application' => $this->applications->serializeApplication($this->applications->loadFull($app->fresh())),
            ], $charge['success'] ? 200 : 402);
        } finally {
            $lock->release();
        }
    }

    public function profileCompleteness(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('view', $app);
        $this->validator->evaluateAndPersist($app);

        return response()->json($this->completeness->evaluate($app->fresh()));
    }

    public function completeProfile(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('submit', $app);

        $request->validate(['declaration_accepted' => ['required', 'accepted']]);

        if ($app->status !== ApplicationStatus::PRAN_PROFILE_PENDING) {
            return response()->json(['message' => 'Only an application with a PRAN and pending profile details can be completed here.'], 409);
        }

        $this->validator->evaluateAndPersist($app);
        $report = $this->completeness->evaluate($app->fresh());
        if (!$report['can_complete']) {
            return response()->json([
                'message' => 'Some profile details are still missing.',
                'missing' => array_values(array_map(fn ($i) => $i['key'], array_filter($report['items'], fn ($i) => !$i['done']))),
                'report' => $report,
            ], 422);
        }

        $user = $request->user();
        DB::transaction(function () use ($app, $user) {
            $prev = $app->status;
            $app->update([
                'status' => ApplicationStatus::COMPLETED,
                'profile_completed_at' => now(),
                'completed_at' => now(),
                'completed_steps' => range(1, 10),
                'last_saved_at' => now(),
            ]);
            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => $prev,
                'to_status' => ApplicationStatus::COMPLETED,
                'actor_user_id' => $user->id,
                'actor_role' => $user->roleSlug(),
                'reason' => 'Outstanding profile details submitted (simulated CRA update)',
                'created_at' => now(),
            ]);
            NotificationService::notifyCitizen(
                $app,
                'profile_completed',
                'Profile complete',
                'ప్రొఫైల్ పూర్తయింది',
                'प्रोफ़ाइल पूर्ण',
                'Your NPS profile details are complete. No withdrawal restriction applies for missing details.',
                'మీ NPS ప్రొఫైల్ వివరాలు పూర్తయ్యాయి. వివరాలు లేవన్న కారణంగా ఉపసంహరణపై ఎలాంటి నిషేధం ఉండదు.',
                'आपकी NPS प्रोफ़ाइल पूर्ण है। अधूरे विवरण के कारण निकासी पर कोई रोक नहीं रहेगी।',
                "/tracking/{$app->uuid}"
            );
        });

        AuditLogger::log('profile_completed', $user, 'application', $app->uuid, ['journey' => $app->journey_type], $request);

        return response()->json([
            'application' => $this->applications->serializeApplication($this->applications->loadFull($app->fresh())),
            'report' => $this->completeness->evaluate($app->fresh()),
        ]);
    }

    public function updateReminders(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('submit', $app); // owner only

        $data = $request->validate(['consent' => ['required', 'boolean']]);

        $app->update(['reminder_consent' => $data['consent']]);
        Consent::updateOrCreate(
            ['user_id' => $app->user_id, 'application_id' => $app->id, 'purpose' => 'profile_reminders'],
            [
                'consent_version' => config('pensionsetu.consent_version', '2026.1'),
                'granted' => $data['consent'],
                'ip_address' => $request->ip(),
                'granted_at' => $data['consent'] ? now() : null,
                'revoked_at' => $data['consent'] ? null : now(),
                'details' => ['channel' => ['in_app', 'email']],
            ]
        );
        AuditLogger::log('reminder_consent_' . ($data['consent'] ? 'granted' : 'revoked'), $request->user(), 'application', $app->uuid, [], $request);

        return response()->json(['reminder_consent' => (bool) $data['consent']]);
    }

    /** The applicant confirms a warning such as "both spellings are my name". */
    public function acknowledgeIssue(Request $request, string $uuid, int $id): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $issue = ValidationResult::where('application_id', $app->id)->findOrFail($id);
        $confirmable = ['MATCH_NAME_DOC', 'MATCH_ADDRESS_DOC', 'MATCH_BANK_HOLDER'];
        if ($issue->severity !== 'warning' || !in_array($issue->rule_code, $confirmable, true)) {
            return response()->json(['message' => 'This item needs a correction or an officer review; it cannot be confirmed by the applicant.'], 422);
        }

        $issue->update(['status' => 'acknowledged', 'acknowledged_at' => now()]);
        AuditLogger::log('validation_acknowledged', $request->user(), 'application', $app->uuid, ['rule' => $issue->rule_code], $request);

        $this->validator->evaluateAndPersist($app);

        return response()->json(['application' => $this->applications->serializeApplication($this->applications->loadFull($app->fresh()))]);
    }
}
