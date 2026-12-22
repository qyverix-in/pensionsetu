<?php

namespace App\Http\Controllers\Api;

use App\Contracts\Providers\BankVerificationProviderInterface;
use App\Contracts\Providers\CraProviderInterface;
use App\Contracts\Providers\PaymentGatewayInterface;
use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\ApplicationCheckpoint;
use App\Models\ApplicationStatusHistory;
use App\Models\AppNotification;
use App\Models\Consent;
use App\Models\Contribution;
use App\Models\Document;
use App\Models\OfficerAssignment;
use App\Models\PaymentTransaction;
use App\Models\Role;
use App\Models\User;
use App\Services\Notifications\NotificationService;
use App\Services\Providers\MockIdentityProvider;
use App\Services\Security\AuditLogger;
use App\Services\Security\PiiMasker;
use App\Services\Validation\ValidationEngine;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

class ApplicationController extends Controller
{
    public function __construct(private readonly ValidationEngine $validator) {}

    public function citizenDashboard(Request $request): JsonResponse
    {
        $user = $request->user();
        $apps = Application::with([
            'profile', 'addresses', 'documents.extraction', 'validationResults',
            'bankDetail', 'nominees.guardian', 'pensionPreference', 'identityVerifications',
        ])
            ->where('user_id', $user->id)
            ->latest('updated_at')
            ->get()
            ->map(fn (Application $a) => $this->serializeApplication($a));

        $notifications = AppNotification::where('user_id', $user->id)
            ->latest()
            ->limit(25)
            ->get();

        $consents = Consent::where('user_id', $user->id)->latest()->get();

        return response()->json([
            'applications' => $apps,
            'active_application' => $apps->first(),
            'notifications' => $notifications,
            'unread_count' => $notifications->whereNull('read_at')->count(),
            'consents' => $consents,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'language' => ['nullable', 'in:en,te,hi'],
            'kyc_route' => ['nullable', 'in:aadhaar_otp,digilocker,ckyc,bank_kyc,manual_upload'],
            'assisted_mode' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $app = DB::transaction(function () use ($user, $data) {
            $app = Application::create([
                'user_id' => $user->id,
                'status' => 'draft',
                'language' => $data['language'] ?? $user->preferred_language ?? 'en',
                'kyc_route' => $data['kyc_route'] ?? 'manual_upload',
                'assisted_mode' => (bool) ($data['assisted_mode'] ?? false),
                'current_step' => 1,
                'completed_steps' => [],
                'is_demo' => (bool) $user->is_demo,
                'last_saved_at' => now(),
            ]);

            $app->profile()->create([
                'full_name' => $user->name,
                'email_encrypted' => $user->email,
                'email_masked' => PiiMasker::maskEmail($user->email),
                'mobile_masked' => $user->mobile_masked,
            ]);

            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => null,
                'to_status' => 'draft',
                'actor_user_id' => $user->id,
                'actor_role' => $user->roleSlug(),
                'reason' => 'New onboarding application initiated',
                'created_at' => now(),
            ]);

            $this->validator->evaluateAndPersist($app);
            return $app;
        });

        AuditLogger::log('application_created', $user, 'application', $app->uuid, ['language' => $app->language], $request);

        return response()->json([
            'application' => $this->serializeApplication($this->loadFull($app)),
        ], 201);
    }

    public function show(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('view', $app);

        $includeInternal = $request->user()->hasRole('officer', 'admin');

        return response()->json([
            'application' => $this->serializeApplication($this->loadFull($app), $includeInternal),
        ]);
    }

    public function saveStep(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $idempotencyKey = $request->header('Idempotency-Key') ?: $request->input('idempotency_key');
        if ($idempotencyKey) {
            $existingCp = ApplicationCheckpoint::where('idempotency_key', $idempotencyKey)->first();
            if ($existingCp && $existingCp->application_id === $app->id) {
                return response()->json([
                    'application' => $this->serializeApplication($this->loadFull($app)),
                    'checkpoint' => $existingCp,
                    'deduplicated' => true,
                ]);
            }
        }

        $data = $request->validate([
            'step' => ['required', 'integer', 'min:1', 'max:10'],
            'language' => ['nullable', 'in:en,te,hi'],
            'assisted_mode' => ['nullable', 'boolean'],
            'kyc_route' => ['nullable', 'in:aadhaar_otp,digilocker,ckyc,bank_kyc,manual_upload'],
            'mark_complete' => ['nullable', 'boolean'],
            'client_revision' => ['nullable', 'integer', 'min:1'],
            'profile' => ['nullable', 'array'],
            'permanent_address' => ['nullable', 'array'],
            'correspondence_address' => ['nullable', 'array'],
            'same_as_permanent' => ['nullable', 'boolean'],
            'bank' => ['nullable', 'array'],
            'nominee' => ['nullable', 'array'],
            'guardian' => ['nullable', 'array'],
            'pension' => ['nullable', 'array'],
            'consent_granted' => ['nullable', 'boolean'],
            'consent_purpose' => ['nullable', 'string', 'max:80'],
            'esign_completed' => ['nullable', 'boolean'],
        ]);

        DB::transaction(function () use ($app, $data, $request, $idempotencyKey) {
            $completed = collect($app->completed_steps ?? []);
            if (!empty($data['mark_complete']) && !$completed->contains($data['step'])) {
                $completed->push($data['step']);
            }

            $app->update([
                'current_step' => max((int) $data['step'], 1),
                'language' => $data['language'] ?? $app->language,
                'assisted_mode' => array_key_exists('assisted_mode', $data) ? (bool) $data['assisted_mode'] : $app->assisted_mode,
                'kyc_route' => $data['kyc_route'] ?? $app->kyc_route,
                'completed_steps' => $completed->unique()->sort()->values()->all(),
                'esign_completed' => !empty($data['esign_completed']) ? true : $app->esign_completed,
                'esign_at' => !empty($data['esign_completed']) ? now() : $app->esign_at,
                'last_saved_at' => now(),
                'version' => $app->version + 1,
            ]);

            if (!empty($data['consent_granted'])) {
                Consent::updateOrCreate(
                    [
                        'user_id' => $app->user_id,
                        'application_id' => $app->id,
                        'purpose' => $data['consent_purpose'] ?? 'onboarding_data_processing',
                    ],
                    [
                        'consent_version' => config('pensionsetu.consent_version', '2026.1'),
                        'granted' => true,
                        'ip_address' => $request->ip(),
                        'granted_at' => now(),
                        'revoked_at' => null,
                    ]
                );
            }

            if (isset($data['profile']) && is_array($data['profile'])) {
                $p = $data['profile'];
                $profileUpdates = [];
                foreach (['full_name', 'dob', 'gender', 'nationality', 'place_of_birth', 'marital_status', 'occupation', 'income_range'] as $field) {
                    if (array_key_exists($field, $p)) {
                        $profileUpdates[$field] = $p[$field] === '' ? null : $p[$field];
                    }
                }
                foreach (['pep_declaration', 'tax_resident_india_only', 'fatca_declared', 'ckyc_consent'] as $boolField) {
                    if (array_key_exists($boolField, $p)) {
                        $profileUpdates[$boolField] = (bool) $p[$boolField];
                    }
                }
                if (!empty($p['mobile'])) {
                    $profileUpdates['mobile_encrypted'] = $p['mobile'];
                    $profileUpdates['mobile_masked'] = PiiMasker::maskMobile($p['mobile']);
                }
                if (!empty($p['email'])) {
                    $profileUpdates['email_encrypted'] = $p['email'];
                    $profileUpdates['email_masked'] = PiiMasker::maskEmail($p['email']);
                }
                if (!empty($p['pan_reference'])) {
                    $profileUpdates['pan_reference_encrypted'] = $p['pan_reference'];
                    $profileUpdates['pan_reference_masked'] = PiiMasker::maskReference($p['pan_reference']);
                }
                $app->profile()->updateOrCreate(['application_id' => $app->id], $profileUpdates);
            }

            if (isset($data['permanent_address']) && is_array($data['permanent_address'])) {
                $a = $data['permanent_address'];
                $same = (bool) ($data['same_as_permanent'] ?? $a['same_as_permanent'] ?? false);
                $permPayload = [
                    'line1' => $a['line1'] ?? null,
                    'line2' => $a['line2'] ?? null,
                    'city' => $a['city'] ?? null,
                    'district' => $a['district'] ?? null,
                    'state' => $a['state'] ?? null,
                    'pin_code' => $a['pin_code'] ?? null,
                    'country' => $a['country'] ?? 'India',
                    'same_as_permanent' => $same,
                ];
                $app->addresses()->updateOrCreate(['type' => 'permanent'], $permPayload);

                if ($same) {
                    $app->addresses()->updateOrCreate(['type' => 'correspondence'], $permPayload);
                } elseif (isset($data['correspondence_address']) && is_array($data['correspondence_address'])) {
                    $c = $data['correspondence_address'];
                    $app->addresses()->updateOrCreate(['type' => 'correspondence'], [
                        'line1' => $c['line1'] ?? null,
                        'line2' => $c['line2'] ?? null,
                        'city' => $c['city'] ?? null,
                        'district' => $c['district'] ?? null,
                        'state' => $c['state'] ?? null,
                        'pin_code' => $c['pin_code'] ?? null,
                        'country' => $c['country'] ?? 'India',
                        'same_as_permanent' => false,
                    ]);
                }
            }

            if (isset($data['bank']) && is_array($data['bank'])) {
                $b = $data['bank'];
                $bankPayload = [
                    'bank_name' => $b['bank_name'] ?? null,
                    'account_holder_name' => $b['account_holder_name'] ?? null,
                    'ifsc_code' => isset($b['ifsc_code']) ? strtoupper(trim((string) $b['ifsc_code'])) : null,
                    'branch_name' => $b['branch_name'] ?? null,
                ];
                if (!empty($b['account_number'])) {
                    $bankPayload['account_number_encrypted'] = $b['account_number'];
                    $bankPayload['account_masked'] = PiiMasker::maskAccount($b['account_number']);
                }
                $app->bankDetail()->updateOrCreate(['application_id' => $app->id], $bankPayload);
            }

            if (isset($data['nominee']) && is_array($data['nominee'])) {
                $n = $data['nominee'];
                $dob = !empty($n['dob']) ? $n['dob'] : null;
                $age = $dob ? Carbon::parse($dob)->age : null;
                $isMinor = $age !== null && $age < 18;

                $nominee = $app->nominees()->first();
                $nomPayload = [
                    'full_name' => $n['full_name'] ?? null,
                    'relationship' => $n['relationship'] ?? null,
                    'dob' => $dob,
                    'age_at_entry' => $age,
                    'is_minor' => $isMinor,
                    'share_percentage' => (int) ($n['share_percentage'] ?? 100),
                ];
                if ($nominee) {
                    $nominee->update($nomPayload);
                } else {
                    $nominee = $app->nominees()->create($nomPayload);
                }

                if (isset($data['guardian']) && is_array($data['guardian'])) {
                    $g = $data['guardian'];
                    $gPayload = [
                        'full_name' => $g['full_name'] ?? null,
                        'relationship' => $g['relationship'] ?? null,
                        'dob' => !empty($g['dob']) ? $g['dob'] : null,
                        'address' => $g['address'] ?? null,
                    ];
                    if (!empty($g['mobile'])) {
                        $gPayload['mobile_encrypted'] = $g['mobile'];
                        $gPayload['mobile_masked'] = PiiMasker::maskMobile($g['mobile']);
                    }
                    $nominee->guardian()->updateOrCreate(['nominee_id' => $nominee->id], $gPayload);
                }
            }

            if (isset($data['pension']) && is_array($data['pension'])) {
                $pp = $data['pension'];
                $app->pensionPreference()->updateOrCreate(['application_id' => $app->id], [
                    'tier_i_enabled' => (bool) ($pp['tier_i_enabled'] ?? true),
                    'tier_ii_enabled' => (bool) ($pp['tier_ii_enabled'] ?? false),
                    'fund_manager_code' => $pp['fund_manager_code'] ?? 'DEMO_PFM_A',
                    'fund_manager_name' => $pp['fund_manager_name'] ?? 'Sahyadri Demo Pension Fund (Illustrative)',
                    'investment_choice' => in_array($pp['investment_choice'] ?? 'auto', ['auto', 'active'], true) ? $pp['investment_choice'] : 'auto',
                    'lifecycle_fund' => $pp['lifecycle_fund'] ?? 'LC50_Moderate',
                    'equity_pct' => (int) ($pp['equity_pct'] ?? 50),
                    'corp_bond_pct' => (int) ($pp['corp_bond_pct'] ?? 30),
                    'gov_bond_pct' => (int) ($pp['gov_bond_pct'] ?? 20),
                    'alt_assets_pct' => (int) ($pp['alt_assets_pct'] ?? 0),
                    'contribution_amount' => max(500, (float) ($pp['contribution_amount'] ?? 1000)),
                    'contribution_frequency' => $pp['contribution_frequency'] ?? 'monthly',
                    'tax_residency_declared' => (bool) ($pp['tax_residency_declared'] ?? false),
                    'illustrative_disclaimer_accepted' => (bool) ($pp['illustrative_disclaimer_accepted'] ?? false),
                ]);
            }

            // Re-run validation engine server-side
            $eval = $this->validator->evaluateAndPersist($app);
            $hasCorrection = collect($eval['results'])->contains(fn ($r) => in_array($r['severity'], ['correction_required', 'human_review_required'], true));

            if (!in_array($app->status, ['submitted', 'demo_registration_completed', 'under_officer_review'], true)) {
                $nextStatus = $hasCorrection ? 'correction_required' : ($eval['readiness']['score'] >= 90 ? 'ready_to_submit' : 'draft');
                if ($app->status !== $nextStatus) {
                    $app->update(['status' => $nextStatus]);
                }
            }

            ApplicationCheckpoint::create([
                'application_id' => $app->id,
                'step_number' => $data['step'],
                'client_revision' => (int) ($data['client_revision'] ?? $app->version),
                'idempotency_key' => $idempotencyKey ?: null,
                'summary' => ['step' => $data['step'], 'readiness' => $eval['readiness']['score']],
                'saved_at' => now(),
            ]);
        });

        AuditLogger::log('application_step_saved', $request->user(), 'application', $app->uuid, ['step' => $data['step']], $request);

        return response()->json([
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
            'saved_at' => $app->fresh()->last_saved_at?->toIso8601String(),
        ]);
    }

    public function validateApp(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('view', $app);

        $eval = $this->validator->evaluateAndPersist($app);
        return response()->json([
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
            'readiness' => $eval['readiness'],
        ]);
    }

    public function verifyIdentity(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $data = $request->validate([
            'provider' => ['required', 'in:aadhaar_otp,digilocker,ckyc,bank_kyc,manual_upload'],
            'consent_granted' => ['required', 'accepted'],
            'demo_ref' => ['nullable', 'string', 'max:60'],
            'scenario' => ['nullable', 'in:success,invalid_otp,expired,record_unavailable'],
            'scenario_profile' => ['nullable', 'in:lakshmi,default'],
        ]);

        $provider = new MockIdentityProvider($data['provider']);
        $res = $provider->verify([
            'full_name' => $app->profile?->full_name,
            'dob' => $app->profile?->dob?->format('Y-m-d'),
            'demo_ref' => $data['demo_ref'] ?? 'DEMO-ID-0001',
            'scenario_profile' => $data['scenario_profile'] ?? ($app->demo_scenario === 'dob-mismatch-lakshmi' ? 'lakshmi' : 'default'),
        ], $data['scenario'] ?? 'success');

        Consent::updateOrCreate(
            ['user_id' => $app->user_id, 'application_id' => $app->id, 'purpose' => 'simulated_' . $data['provider']],
            [
                'consent_version' => config('pensionsetu.consent_version', '2026.1'),
                'granted' => true,
                'ip_address' => $request->ip(),
                'granted_at' => now(),
            ]
        );

        $verification = $app->identityVerifications()->create([
            'provider' => $data['provider'],
            'masked_reference' => $res['masked_reference'] ?? PiiMasker::maskReference($data['demo_ref'] ?? 'DEMO-ID-0001'),
            'reference_encrypted' => $data['demo_ref'] ?? 'DEMO-ID-0001',
            'status' => $res['status'],
            'fetched_payload_encrypted' => isset($res['fetched_summary']) ? json_encode($res['fetched_summary']) : null,
            'fetched_summary' => $res['fetched_summary'] ?? null,
            'error_code' => $res['error_code'] ?? null,
            'verified_at' => $res['success'] ? now() : null,
            'expires_at' => $res['success'] ? now()->addDays(7) : null,
        ]);

        $app->update(['kyc_route' => $data['provider'], 'last_saved_at' => now()]);
        $this->validator->evaluateAndPersist($app);

        AuditLogger::log('identity_verification_simulated', $request->user(), 'application', $app->uuid, [
            'provider' => $data['provider'],
            'status' => $res['status'],
        ], $request);

        return response()->json([
            'result' => $res,
            'verification' => $verification,
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ], $res['success'] ? 200 : 422);
    }

    public function verifyBank(Request $request, string $uuid, BankVerificationProviderInterface $bankProvider): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $data = $request->validate([
            'ifsc_code' => ['required', 'string', 'max:15'],
            'account_number' => ['required', 'string', 'min:6', 'max:24'],
            'account_holder_name' => ['required', 'string', 'min:2', 'max:150'],
            'scenario' => ['nullable', 'in:success,record_unavailable'],
        ]);

        $res = $bankProvider->verifyAccount(
            $data['account_number'],
            $data['ifsc_code'],
            $data['account_holder_name'],
            (string) ($app->profile?->full_name ?? ''),
            $data['scenario'] ?? 'success',
        );

        if ($res['success']) {
            $app->bankDetail()->updateOrCreate(
                ['application_id' => $app->id],
                [
                    'bank_name' => $res['bank_name'],
                    'branch_name' => $res['branch_name'],
                    'account_number_encrypted' => $data['account_number'],
                    'account_masked' => $res['account_masked'],
                    'account_holder_name' => $data['account_holder_name'],
                    'ifsc_code' => strtoupper(trim($data['ifsc_code'])),
                    'verification_status' => $res['status'],
                    'name_match_score' => $res['name_match_score'],
                    'verified_at' => now(),
                ]
            );
            $this->validator->evaluateAndPersist($app);
        }

        AuditLogger::log('bank_verification_simulated', $request->user(), 'application', $app->uuid, [
            'status' => $res['status'],
        ], $request);

        return response()->json([
            'result' => $res,
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ], $res['success'] ? 200 : 422);
    }

    public function uploadDocument(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $maxKb = (int) config('pensionsetu.upload_max_kb', 5120);
        $data = $request->validate([
            'doc_type' => ['required', 'in:identity_proof,address_proof,photo,signature,bank_proof'],
            'file' => ['required', 'file', "max:{$maxKb}", 'mimes:png,jpg,jpeg,webp'],
            'width' => ['nullable', 'integer'],
            'height' => ['nullable', 'integer'],
            'quality_score' => ['nullable', 'integer', 'min:0', 'max:100'],
            'quality_flags' => ['nullable', 'string'],
            'is_blurry' => ['nullable'],
            'is_glared' => ['nullable'],
            'is_low_brightness' => ['nullable'],
            'is_incomplete' => ['nullable'],
        ]);

        $file = $request->file('file');
        $bytes = file_get_contents($file->getRealPath());
        $dims = @getimagesizefromstring($bytes);
        if ($dims === false) {
            return response()->json(['message' => 'Uploaded file failed image content validation.'], 422);
        }

        $safeExt = $file->extension() ?: 'png';
        $privatePath = 'documents/' . $app->uuid . '/' . $data['doc_type'] . '-' . uniqid('', true) . '.' . $safeExt;
        Storage::disk('local')->put($privatePath, $bytes);

        $prev = $app->documents()->where('doc_type', $data['doc_type'])->first();
        $version = $prev ? $prev->version + 1 : 1;

        $isBlurry = filter_var($request->input('is_blurry', false), FILTER_VALIDATE_BOOLEAN);
        $isGlared = filter_var($request->input('is_glared', false), FILTER_VALIDATE_BOOLEAN);
        $isDark = filter_var($request->input('is_low_brightness', false), FILTER_VALIDATE_BOOLEAN);
        $isIncomplete = filter_var($request->input('is_incomplete', false), FILTER_VALIDATE_BOOLEAN);
        $hasIssue = $isBlurry || $isGlared || $isDark || $isIncomplete;

        $flags = [];
        if ($request->filled('quality_flags')) {
            $decoded = json_decode((string) $request->input('quality_flags'), true);
            if (is_array($decoded)) $flags = $decoded;
        }

        $doc = $app->documents()->create([
            'doc_type' => $data['doc_type'],
            'storage_disk' => 'local',
            'storage_path' => $privatePath,
            'original_filename' => preg_replace('/[^a-zA-Z0-9._-]/', '_', $file->getClientOriginalName()),
            'mime_type' => $dims['mime'] ?? $file->getMimeType(),
            'file_size' => strlen($bytes),
            'sha256_hash' => hash('sha256', $bytes),
            'width' => $dims[0] ?? (int) ($data['width'] ?? 0),
            'height' => $dims[1] ?? (int) ($data['height'] ?? 0),
            'quality_score' => (int) ($data['quality_score'] ?? ($hasIssue ? 55 : 92)),
            'quality_flags' => $flags,
            'is_blurry' => $isBlurry,
            'is_glared' => $isGlared,
            'is_low_brightness' => $isDark,
            'is_incomplete' => $isIncomplete,
            'status' => $hasIssue ? 'needs_rescan' : 'uploaded',
            'version' => $version,
        ]);

        if ($prev) {
            $prev->update(['replaced_by_id' => $doc->id, 'status' => 'replaced']);
        }

        $this->validator->evaluateAndPersist($app);
        AuditLogger::log('document_uploaded', $request->user(), 'document', $doc->uuid, [
            'doc_type' => $doc->doc_type,
            'quality_score' => $doc->quality_score,
            'has_issue' => $hasIssue,
        ], $request);

        return response()->json([
            'document' => $doc->load('extraction'),
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ], 201);
    }

    public function saveExtraction(Request $request, string $uuid, string $docUuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $doc = $app->documents()->where('uuid', $docUuid)->firstOrFail();

        $data = $request->validate([
            'engine' => ['nullable', 'string', 'max:60'],
            'raw_text' => ['nullable', 'string', 'max:10000'],
            'extracted_fields' => ['required', 'array'],
            'field_confidences' => ['nullable', 'array'],
            'overall_confidence' => ['required', 'integer', 'min:0', 'max:100'],
            'processing_ms' => ['nullable', 'integer', 'min:0'],
            'user_confirmed' => ['nullable', 'boolean'],
            'apply_to_form' => ['nullable', 'boolean'],
        ]);

        $extraction = $doc->extraction()->create([
            'engine' => $data['engine'] ?? 'tesseract.js-local',
            'raw_text_encrypted' => $data['raw_text'] ?? null,
            'extracted_fields' => $data['extracted_fields'],
            'field_confidences' => $data['field_confidences'] ?? [],
            'overall_confidence' => (int) $data['overall_confidence'],
            'user_confirmed' => (bool) ($data['user_confirmed'] ?? false),
            'confirmed_at' => !empty($data['user_confirmed']) ? now() : null,
            'processing_ms' => (int) ($data['processing_ms'] ?? 0),
        ]);

        $doc->update(['status' => $data['overall_confidence'] < 75 ? 'low_confidence' : 'scanned']);

        // Never silently overwrite identity data — only apply when explicitly confirmed by applicant!
        if (!empty($data['user_confirmed']) && !empty($data['apply_to_form'])) {
            $ef = $data['extracted_fields'];
            $updates = [];
            if (!empty($ef['full_name'])) $updates['full_name'] = $ef['full_name'];
            if (!empty($ef['dob']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $ef['dob'])) $updates['dob'] = $ef['dob'];
            if (!empty($ef['gender'])) $updates['gender'] = $ef['gender'];
            if (!empty($updates)) {
                $app->profile()->updateOrCreate(['application_id' => $app->id], $updates);
            }
            if (!empty($ef['pin_code'])) {
                $app->addresses()->updateOrCreate(['type' => 'permanent'], ['pin_code' => $ef['pin_code']]);
            }
        }

        $this->validator->evaluateAndPersist($app);
        AuditLogger::log('document_ocr_saved', $request->user(), 'document', $doc->uuid, [
            'confidence' => $data['overall_confidence'],
            'user_confirmed' => (bool) ($data['user_confirmed'] ?? false),
        ], $request);

        return response()->json([
            'extraction' => $extraction,
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ]);
    }

    public function documentContent(Request $request, string $docUuid): Response
    {
        $doc = Document::where('uuid', $docUuid)->with('application')->firstOrFail();
        Gate::authorize('view', $doc->application);

        if (!Storage::disk($doc->storage_disk)->exists($doc->storage_path)) {
            return response()->json(['message' => 'Stored specimen preview unavailable.'], 404);
        }

        $bytes = Storage::disk($doc->storage_disk)->get($doc->storage_path);
        return response($bytes, 200, [
            'Content-Type' => $doc->mime_type,
            'Content-Disposition' => 'inline; filename="' . $doc->original_filename . '"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function requestHumanReview(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $data = $request->validate(['note' => ['nullable', 'string', 'max:500']]);
        $prevStatus = $app->status;
        $app->update(['status' => 'under_officer_review', 'last_saved_at' => now()]);

        // Ensure an officer is assigned
        if (!$app->activeAssignment) {
            $officerRole = Role::where('slug', 'officer')->first();
            $officer = User::where('role_id', $officerRole?->id)->orderByDesc('is_demo')->first();
            if ($officer) {
                OfficerAssignment::create([
                    'application_id' => $app->id,
                    'officer_user_id' => $officer->id,
                    'priority' => 'high',
                    'status' => 'active',
                    'assigned_at' => now(),
                ]);
            }
        }

        ApplicationStatusHistory::create([
            'application_id' => $app->id,
            'from_status' => $prevStatus,
            'to_status' => 'under_officer_review',
            'actor_user_id' => $request->user()->id,
            'actor_role' => $request->user()->roleSlug(),
            'reason' => 'Applicant requested human verification officer review',
            'comment' => $data['note'] ?? null,
            'created_at' => now(),
        ]);

        AuditLogger::log('human_review_requested', $request->user(), 'application', $app->uuid, [], $request);

        return response()->json([
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ]);
    }

    public function submitAndPay(
        Request $request,
        string $uuid,
        PaymentGatewayInterface $paymentGateway,
        CraProviderInterface $craProvider,
    ): JsonResponse {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('update', $app);

        $data = $request->validate([
            'payment_method' => ['required', 'in:simulated_upi,simulated_netbanking,simulated_card'],
            'scenario' => ['nullable', 'in:success,failure'],
            'esign_accepted' => ['required', 'accepted'],
        ]);

        $idemKey = $request->header('Idempotency-Key') ?: $request->input('idempotency_key') ?: "pay-{$app->uuid}-{$app->version}";

        // Prevent duplicate successful submissions & payments!
        if ($app->status === 'demo_registration_completed' && $app->demo_pran) {
            return response()->json([
                'message' => 'Application already completed. Returning existing record idempotently.',
                'deduplicated' => true,
                'application' => $this->serializeApplication($this->loadFull($app)),
            ]);
        }

        $existingTx = PaymentTransaction::where('idempotency_key', $idemKey)->first();
        if ($existingTx && $existingTx->status === 'success') {
            return response()->json([
                'message' => 'Duplicate payment request prevented.',
                'deduplicated' => true,
                'payment' => $existingTx,
                'application' => $this->serializeApplication($this->loadFull($app)),
            ]);
        }

        $amount = (float) ($app->pensionPreference?->contribution_amount ?? 1000);
        $charge = $paymentGateway->charge($amount, $data['payment_method'], $idemKey, $data['scenario'] ?? 'success');

        $tx = DB::transaction(function () use ($app, $amount, $data, $idemKey, $charge, $craProvider, $request) {
            $contrib = Contribution::firstOrCreate(
                ['application_id' => $app->id, 'tier' => 'tier_1'],
                ['amount' => $amount, 'currency' => 'INR', 'status' => 'pending']
            );

            $tx = PaymentTransaction::updateOrCreate(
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

            if ($charge['success']) {
                $contrib->update(['status' => 'paid']);
                $pranRes = $craProvider->issueDemoPran($app->reference_number, $app->demo_pran);
                $prevStatus = $app->status;
                $app->update([
                    'status' => 'demo_registration_completed',
                    'demo_pran' => $pranRes['demo_pran'],
                    'esign_completed' => true,
                    'esign_at' => now(),
                    'submitted_at' => now(),
                    'completed_at' => now(),
                    'current_step' => 10,
                    'completed_steps' => range(1, 10),
                    'last_saved_at' => now(),
                ]);

                ApplicationStatusHistory::create([
                    'application_id' => $app->id,
                    'from_status' => $prevStatus,
                    'to_status' => 'demo_registration_completed',
                    'actor_user_id' => $request->user()->id,
                    'actor_role' => $request->user()->roleSlug(),
                    'reason' => 'Simulated contribution payment succeeded & DEMO-PRAN generated',
                    'comment' => "Gateway ref: {$charge['gateway_reference']} · PRAN: {$pranRes['demo_pran']}",
                    'created_at' => now(),
                ]);

                NotificationService::notifyCitizen(
                    $app,
                    'demo_completed',
                    'Demo registration completed',
                    'డెమో నమోదు పూర్తయింది',
                    'डेमो पंजीकरण पूर्ण हुआ',
                    "Your simulated application {$app->reference_number} is complete. Fictional PRAN: {$pranRes['demo_pran']}.",
                    "మీ కల్పిత దరఖాస్తు {$app->reference_number} పూర్తయింది. డెమో PRAN: {$pranRes['demo_pran']}.",
                    "आपका काल्पनिक आवेदन {$app->reference_number} पूर्ण हुआ। डेमो PRAN: {$pranRes['demo_pran']}।"
                );
            } else {
                $app->update(['status' => 'payment_pending', 'last_saved_at' => now()]);
            }

            return $tx;
        });

        AuditLogger::log('payment_simulated', $request->user(), 'application', $app->uuid, [
            'status' => $charge['status'],
            'amount' => $amount,
        ], $request);

        return response()->json([
            'payment' => $tx,
            'result' => $charge,
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ], $charge['success'] ? 200 : 402);
    }

    public function acknowledgementPdf(Request $request, string $uuid)
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('view', $app);

        $app = $this->loadFull($app);
        $pdf = Pdf::loadView('pdf.acknowledgement', ['app' => $app])->setPaper('a4');

        AuditLogger::log('acknowledgement_downloaded', $request->user(), 'application', $app->uuid, [], $request);

        return $pdf->download("{$app->reference_number}-acknowledgement.pdf");
    }

    public function markNotificationsRead(Request $request): JsonResponse
    {
        AppNotification::where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->json(['message' => 'All notifications marked as read.']);
    }

    public function toggleConsent(Request $request, int $id): JsonResponse
    {
        $consent = Consent::where('id', $id)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $next = !$consent->granted;
        $consent->update([
            'granted' => $next,
            'granted_at' => $next ? now() : $consent->granted_at,
            'revoked_at' => $next ? null : now(),
        ]);

        AuditLogger::log($next ? 'consent_granted' : 'consent_revoked', $request->user(), 'consent', $consent->id, ['purpose' => $consent->purpose], $request);

        return response()->json(['consent' => $consent]);
    }

    public function loadFull(Application $app): Application
    {
        return $app->load([
            'profile', 'addresses', 'identityVerifications', 'documents.extraction',
            'validationResults', 'bankDetail', 'nominees.guardian', 'pensionPreference',
            'paymentTransactions', 'consents', 'statusHistory', 'reviewComments.author.role',
            'correctionRequests', 'checkpoints',
        ]);
    }

    public function serializeApplication(Application $app, bool $includeInternalComments = false): array
    {
        $comments = $app->reviewComments
            ->filter(fn ($c) => $includeInternalComments || $c->visibility === 'citizen')
            ->map(fn ($c) => [
                'id' => $c->id,
                'visibility' => $c->visibility,
                'section' => $c->section,
                'comment' => $c->comment,
                'author_name' => $c->author?->name ?? 'Officer',
                'author_role' => $c->author?->roleSlug() ?? 'officer',
                'created_at' => $c->created_at?->toIso8601String(),
            ])->values();

        return [
            'id' => $app->id,
            'uuid' => $app->uuid,
            'reference_number' => $app->reference_number,
            'status' => $app->status,
            'kyc_route' => $app->kyc_route,
            'language' => $app->language,
            'current_step' => $app->current_step,
            'completed_steps' => $app->completed_steps ?? [],
            'readiness_score' => $app->readiness_score,
            'readiness_breakdown' => $app->readiness_breakdown,
            'is_demo' => (bool) $app->is_demo,
            'demo_scenario' => $app->demo_scenario,
            'assisted_mode' => (bool) $app->assisted_mode,
            'demo_pran' => $app->demo_pran,
            'esign_completed' => (bool) $app->esign_completed,
            'version' => $app->version,
            'last_saved_at' => $app->last_saved_at?->toIso8601String(),
            'submitted_at' => $app->submitted_at?->toIso8601String(),
            'created_at' => $app->created_at?->toIso8601String(),
            'updated_at' => $app->updated_at?->toIso8601String(),
            'required_documents' => $app->requiredDocuments(),
            'profile' => $app->profile,
            'addresses' => $app->addresses,
            'identity_verifications' => $app->identityVerifications,
            'documents' => $app->documents,
            'validation_results' => $app->validationResults,
            'bank_detail' => $app->bankDetail,
            'nominees' => $app->nominees,
            'pension_preference' => $app->pensionPreference,
            'payment_transactions' => $app->paymentTransactions,
            'consents' => $app->consents,
            'status_history' => $app->statusHistory,
            'review_comments' => $comments,
            'correction_requests' => $app->correctionRequests,
            'checkpoints' => $app->checkpoints->take(10)->values(),
        ];
    }
}
