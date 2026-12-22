<?php

namespace App\Http\Controllers\Api;

use App\Contracts\Providers\BankVerificationProviderInterface;
use App\Contracts\Providers\CraProviderInterface;
use App\Contracts\Providers\IdentityProviderInterface;
use App\Contracts\Providers\PaymentGatewayInterface;
use App\Http\Controllers\Controller;
use App\Http\Requests\SaveStepRequest;
use App\Models\Application;
use App\Models\ApplicationCheckpoint;
use App\Models\ApplicationStatusHistory;
use App\Models\AppNotification;
use App\Models\Consent;
use App\Models\Contribution;
use App\Models\Document;
use App\Models\OfficerAssignment;
use App\Models\PaymentTransaction;
use App\Models\User;
use App\Services\Notifications\NotificationService;
use App\Services\Security\AuditLogger;
use App\Services\Security\PiiMasker;
use App\Services\Validation\ValidationEngine;
use App\Services\Workflow\SubmissionGate;
use App\Support\ApplicationStatus;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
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
            'journey_type' => ['nullable', 'in:regular,tatkal,existing_pran'],
            'existing_pran' => ['required_if:journey_type,existing_pran', 'nullable', 'regex:/^[0-9]{12}$/'],
            'pran_generated_on' => ['required_if:journey_type,existing_pran', 'nullable', 'date', 'before_or_equal:today', 'after:2004-01-01'],
        ], [
            'existing_pran.regex' => 'A PRAN has exactly 12 digits.',
            'existing_pran.required_if' => 'Enter your 12-digit PRAN.',
            'pran_generated_on.required_if' => 'Enter the date your PRAN was generated (see your PRAN letter or SMS).',
        ]);

        $user = $request->user();
        $journey = $data['journey_type'] ?? 'regular';
        if ($journey === 'existing_pran'
            && Application::where('pran', $data['existing_pran'])->where('user_id', '!=', $user->id)->exists()) {
            return response()->json(['message' => 'This PRAN is already linked to another account. Contact support if this is your PRAN.', 'errors' => ['existing_pran' => ['This PRAN is already linked to another account.']]], 422);
        }

        // One application per citizen (one PRAN per person): resuming is idempotent and prevents
        // duplicate PRAN requests from parallel drafts. Only a withdrawn application allows a fresh start.
        $existing = Application::where('user_id', $user->id)
            ->where('status', '!=', ApplicationStatus::WITHDRAWN)
            ->orderByRaw('CASE WHEN status = ? THEN 0 ELSE 1 END', [ApplicationStatus::COMPLETED])
            ->latest('updated_at')
            ->first();
        if ($existing) {
            return response()->json([
                'application' => $this->serializeApplication($this->loadFull($existing)),
                'resumed' => true,
            ]);
        }

        $app = DB::transaction(function () use ($user, $data, $journey) {
            $existingPran = $journey === 'existing_pran';
            $app = Application::create([
                'user_id' => $user->id,
                'status' => $existingPran ? ApplicationStatus::PRAN_PROFILE_PENDING : 'draft',
                'journey_type' => $journey,
                'pran' => $existingPran ? $data['existing_pran'] : null,
                'pran_generated_at' => $existingPran ? Carbon::parse($data['pran_generated_on']) : null,
                'language' => $data['language'] ?? $user->preferred_language ?? 'en',
                'kyc_route' => $journey === 'tatkal' ? 'bank_kyc' : ($data['kyc_route'] ?? 'manual_upload'),
                'assisted_mode' => (bool) ($data['assisted_mode'] ?? false),
                'current_step' => 1,
                'completed_steps' => [],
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
                'to_status' => $app->status,
                'actor_user_id' => $user->id,
                'actor_role' => $user->roleSlug(),
                'reason' => match ($journey) {
                    'tatkal' => 'Tatkal NPS application started (existing bank KYC)',
                    'existing_pran' => 'Existing PRAN linked for profile completion',
                    default => 'New onboarding application initiated',
                },
                'created_at' => now(),
            ]);

            $this->validator->evaluateAndPersist($app);
            return $app;
        });

        AuditLogger::log('application_created', $user, 'application', $app->uuid, ['language' => $app->language, 'journey' => $journey], $request);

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

    public function saveStep(SaveStepRequest $request, string $uuid): JsonResponse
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

        $data = $request->validated();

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
                    'fund_manager_code' => $pp['fund_manager_code'] ?? null,
                    // Name always comes from server config, never from the client.
                    'fund_manager_name' => isset($pp['fund_manager_code']) ? config("pensionsetu.fund_managers.{$pp['fund_manager_code']}") : null,
                    'investment_choice' => in_array($pp['investment_choice'] ?? 'auto', ['auto', 'active'], true) ? $pp['investment_choice'] : 'auto',
                    'lifecycle_fund' => $pp['lifecycle_fund'] ?? 'LC50_Moderate',
                    'equity_pct' => (int) ($pp['equity_pct'] ?? 50),
                    'corp_bond_pct' => (int) ($pp['corp_bond_pct'] ?? 30),
                    'gov_bond_pct' => (int) ($pp['gov_bond_pct'] ?? 20),
                    'alt_assets_pct' => (int) ($pp['alt_assets_pct'] ?? 0),
                    'contribution_amount' => max((float) config('pensionsetu.min_contribution', 500), (float) ($pp['contribution_amount'] ?? 1000)),
                    'contribution_frequency' => $pp['contribution_frequency'] ?? 'monthly',
                    'tax_residency_declared' => (bool) ($pp['tax_residency_declared'] ?? false),
                    'illustrative_disclaimer_accepted' => (bool) ($pp['illustrative_disclaimer_accepted'] ?? false),
                ]);
            }

            // Re-run validation engine server-side
            $eval = $this->validator->evaluateAndPersist($app);
            $this->syncAutomaticStatus($app, $eval, $request->user());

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

        if ($request->filled('reference')) {
            // Applicants commonly type Aadhaar/CKYC numbers in groups ("2345 6789 0123").
            $request->merge(['reference' => preg_replace('/[\s-]+/', '', (string) $request->input('reference'))]);
        }

        $data = $request->validate([
            'provider' => ['required', 'in:aadhaar_otp,digilocker,ckyc,bank_kyc,manual_upload'],
            'consent_granted' => ['required', 'accepted'],
            // Aadhaar number (12 digits) or VID (16 digits); CKYC identifier (14 digits).
            'reference' => array_filter([
                'required_if:provider,aadhaar_otp,ckyc',
                'nullable',
                'string',
                match ($request->input('provider')) {
                    'aadhaar_otp' => 'regex:/^([2-9][0-9]{11}|[0-9]{16})$/',
                    'ckyc' => 'regex:/^[0-9]{14}$/',
                    default => 'regex:/^[A-Za-z0-9-]{4,40}$/',
                },
            ]),
            'otp' => ['nullable', 'digits:6'],
        ], [
            'reference.regex' => 'Enter a valid reference number for the selected verification method.',
        ]);

        $reference = (string) ($data['reference'] ?? '');

        if ($data['provider'] === 'manual_upload') {
            // No electronic KYC: identity is established from uploaded documents during officer review.
            $res = [
                'success' => true,
                'status' => 'documents_pending',
                'provider' => 'manual_upload',
                'message' => 'Upload your identity, address and bank proof in the Documents step.',
            ];
        } else {
            /** @var IdentityProviderInterface $provider */
            $provider = app()->makeWith(IdentityProviderInterface::class, ['key' => $data['provider']]);
            $res = $provider->verify([
                'reference' => $reference,
                'otp' => $data['otp'] ?? null,
                'full_name' => $app->profile?->full_name,
                'dob' => $app->profile?->dob?->format('Y-m-d'),
            ]);
        }

        Consent::updateOrCreate(
            ['user_id' => $app->user_id, 'application_id' => $app->id, 'purpose' => 'kyc_' . $data['provider']],
            [
                'consent_version' => config('pensionsetu.consent_version', '2026.1'),
                'granted' => true,
                'ip_address' => $request->ip(),
                'granted_at' => now(),
                'revoked_at' => null,
            ]
        );

        $verification = $app->identityVerifications()->create([
            'provider' => $data['provider'],
            'masked_reference' => $res['masked_reference'] ?? PiiMasker::maskReference($reference),
            'reference_encrypted' => $reference !== '' ? $reference : null,
            'status' => $res['status'],
            'fetched_payload_encrypted' => isset($res['fetched_summary']) ? json_encode($res['fetched_summary']) : null,
            'fetched_summary' => $res['fetched_summary'] ?? null,
            'error_code' => $res['error_code'] ?? null,
            'verified_at' => $res['status'] === 'verified' ? now() : null,
            'expires_at' => $res['status'] === 'verified' ? now()->addDays(7) : null,
        ]);

        $app->update(['kyc_route' => $data['provider'], 'last_saved_at' => now()]);
        $this->syncAutomaticStatus($app, $this->validator->evaluateAndPersist($app), $request->user());

        AuditLogger::log('identity_verification', $request->user(), 'application', $app->uuid, [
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
            'ifsc_code' => ['required', 'string', 'regex:/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/'],
            'account_number' => ['required', 'regex:/^[0-9]{6,24}$/'],
            'account_holder_name' => ['required', 'string', 'min:2', 'max:150'],
        ]);

        $res = $bankProvider->verifyAccount(
            $data['account_number'],
            $data['ifsc_code'],
            $data['account_holder_name'],
            (string) ($app->profile?->full_name ?? ''),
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

        AuditLogger::log('bank_verification', $request->user(), 'application', $app->uuid, [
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

        $allowedMimes = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'];
        if (!isset($allowedMimes[$dims['mime'] ?? ''])) {
            return response()->json(['message' => 'Only PNG, JPEG or WebP images are accepted.'], 422);
        }
        if (($dims[0] ?? 0) < 200 || ($dims[1] ?? 0) < 200) {
            return response()->json(['message' => 'Image resolution is too low (minimum 200x200 pixels).'], 422);
        }
        $safeExt = $allowedMimes[$dims['mime']];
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

        $this->syncAutomaticStatus($app, $this->validator->evaluateAndPersist($app), $request->user());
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

        $this->syncAutomaticStatus($app, $this->validator->evaluateAndPersist($app), $request->user());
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

        DB::transaction(function () use ($app, $data, $request, $prevStatus) {
            $app->update(['status' => ApplicationStatus::UNDER_OFFICER_REVIEW, 'last_saved_at' => now()]);

            // Citizen has acted on outstanding officer corrections: hand them back for verification.
            $app->correctionRequests()->where('status', 'open')->update(['status' => 'citizen_updated']);

            $assignment = $app->activeAssignment()->first() ?? $this->autoAssignOfficer($app);

            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => $prevStatus,
                'to_status' => ApplicationStatus::UNDER_OFFICER_REVIEW,
                'actor_user_id' => $request->user()->id,
                'actor_role' => $request->user()->roleSlug(),
                'reason' => $prevStatus === ApplicationStatus::RETURNED_FOR_CLARIFICATION
                    ? 'Applicant resubmitted with clarification'
                    : 'Applicant requested human verification officer review',
                'comment' => $data['note'] ?? null,
                'created_at' => now(),
            ]);

            if ($assignment) {
                $note = $data['note'] ?? null;
                NotificationService::notifyUser(
                    $assignment->officer_user_id,
                    $app->id,
                    'officer_case_ready',
                    ["Case {$app->reference_number} awaits review", "కేసు {$app->reference_number} సమీక్షకు సిద్ధం", "मामला {$app->reference_number} समीक्षा हेतु तैयार"],
                    [$note ?? 'The applicant has submitted the case for verification.', $note ?? 'దరఖాస్తుదారు ధృవీకరణ కోసం సమర్పించారు.', $note ?? 'आवेदक ने सत्यापन हेतु मामला भेजा है।'],
                    '/officer',
                );
            }
        });

        AuditLogger::log('human_review_requested', $request->user(), 'application', $app->uuid, ['from' => $prevStatus], $request);

        return response()->json([
            'application' => $this->serializeApplication($this->loadFull($app->fresh())),
        ]);
    }

    public function withdraw(Request $request, string $uuid): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('withdraw', $app);

        $data = $request->validate(['reason' => ['nullable', 'string', 'max:300']]);
        $prevStatus = $app->status;

        DB::transaction(function () use ($app, $data, $request, $prevStatus) {
            $app->update(['status' => ApplicationStatus::WITHDRAWN, 'last_saved_at' => now()]);
            OfficerAssignment::where('application_id', $app->id)->where('status', 'active')
                ->update(['status' => 'completed', 'completed_at' => now()]);
            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => $prevStatus,
                'to_status' => ApplicationStatus::WITHDRAWN,
                'actor_user_id' => $request->user()->id,
                'actor_role' => $request->user()->roleSlug(),
                'reason' => 'Applicant withdrew the application',
                'comment' => $data['reason'] ?? null,
                'created_at' => now(),
            ]);
        });

        AuditLogger::log('application_withdrawn', $request->user(), 'application', $app->uuid, ['from' => $prevStatus], $request);

        return response()->json(['application' => $this->serializeApplication($this->loadFull($app->fresh()))]);
    }

    /**
     * Read-only pre-flight used by the review step to show exactly what still blocks submission.
     */
    public function submissionCheck(Request $request, string $uuid, SubmissionGate $gate): JsonResponse
    {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('submit', $app);

        return response()->json($gate->check($app));
    }

    public function submitAndPay(
        Request $request,
        string $uuid,
        PaymentGatewayInterface $paymentGateway,
        CraProviderInterface $craProvider,
        SubmissionGate $gate,
    ): JsonResponse {
        $app = Application::where('uuid', $uuid)->firstOrFail();
        Gate::authorize('submit', $app);

        $data = $request->validate([
            'payment_method' => ['required', 'in:upi,netbanking,card'],
            'esign_accepted' => ['required', 'accepted'],
        ]);

        $idemKey = $request->header('Idempotency-Key') ?: $request->input('idempotency_key') ?: "pay-{$app->uuid}-{$app->version}";
        if (strlen($idemKey) > 120 || !preg_match('/^[A-Za-z0-9._:-]+$/', $idemKey)) {
            return response()->json(['message' => 'Invalid Idempotency-Key header.'], 422);
        }

        // Serialise concurrent submissions for the same application (double-clicks, retries
        // from flaky networks) so only one charge can ever be in flight.
        $lock = Cache::lock("submit-application:{$app->id}", 30);
        if (!$lock->get()) {
            return response()->json(['message' => 'A submission for this application is already in progress. Please wait.'], 409);
        }

        try {
            return $this->performSubmission($request, $app->fresh(), $data, $idemKey, $paymentGateway, $craProvider, $gate);
        } finally {
            $lock->release();
        }
    }

    private function performSubmission(
        Request $request,
        Application $app,
        array $data,
        string $idemKey,
        PaymentGatewayInterface $paymentGateway,
        CraProviderInterface $craProvider,
        SubmissionGate $gate,
    ): JsonResponse {
        // Prevent duplicate successful submissions & payments!
        if ($app->status === ApplicationStatus::COMPLETED && $app->pran) {
            return response()->json([
                'message' => 'Application already completed. Returning existing record idempotently.',
                'deduplicated' => true,
                'application' => $this->serializeApplication($this->loadFull($app)),
            ]);
        }

        $existingTx = PaymentTransaction::where('idempotency_key', $idemKey)->first();
        if ($existingTx && (int) $existingTx->application_id !== (int) $app->id) {
            return response()->json(['message' => 'Idempotency-Key already used for a different application.'], 409);
        }
        if ($existingTx && $existingTx->status === 'success') {
            return response()->json([
                'message' => 'Duplicate payment request prevented.',
                'deduplicated' => true,
                'payment' => $existingTx,
                'application' => $this->serializeApplication($this->loadFull($app)),
            ]);
        }

        // Never charge for an application that is not actually ready.
        $check = $gate->check($app);
        if (!$check['allowed']) {
            AuditLogger::log('submission_blocked', $request->user(), 'application', $app->uuid, [
                'blockers' => array_column($check['blockers'], 'code'),
            ], $request);
            return response()->json([
                'message' => 'Application is not ready for submission. Resolve the listed items first.',
                'blockers' => $check['blockers'],
                'application' => $this->serializeApplication($this->loadFull($app->fresh())),
            ], 422);
        }
        $app->refresh();

        $amount = (float) ($app->pensionPreference?->contribution_amount ?? 1000);
        $charge = $paymentGateway->charge($amount, $data['payment_method'], $idemKey);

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
                $pranRes = $craProvider->issuePran($app->reference_number, $app->pran);
                $prevStatus = $app->status;
                $app->update([
                    'status' => ApplicationStatus::COMPLETED,
                    'pran' => $pranRes['pran'],
                    'pran_generated_at' => now(),
                    'profile_completed_at' => now(),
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
                    'to_status' => ApplicationStatus::COMPLETED,
                    'actor_user_id' => $request->user()->id,
                    'actor_role' => $request->user()->roleSlug(),
                    'reason' => 'Initial contribution received and PRAN issued',
                    'comment' => "Gateway ref: {$charge['gateway_reference']} · PRAN ending " . substr($pranRes['pran'], -4),
                    'created_at' => now(),
                ]);

                NotificationService::notifyCitizen(
                    $app,
                    'registration_completed',
                    'Registration completed',
                    'నమోదు పూర్తయింది',
                    'पंजीकरण पूर्ण हुआ',
                    "Your application {$app->reference_number} is complete. Your PRAN (ending " . substr($pranRes['pran'], -4) . ') is shown in your PensionSetu account.',
                    "మీ దరఖాస్తు {$app->reference_number} పూర్తయింది. మీ PRAN (చివరి అంకెలు " . substr($pranRes['pran'], -4) . ') మీ PensionSetu ఖాతాలో ఉంది.',
                    "आपका आवेदन {$app->reference_number} पूर्ण हुआ। आपका PRAN (अंतिम अंक " . substr($pranRes['pran'], -4) . ') आपके PensionSetu खाते में है।'
                );
            } else {
                $app->update(['status' => 'payment_pending', 'last_saved_at' => now()]);
            }

            return $tx;
        });

        AuditLogger::log('payment_attempted', $request->user(), 'application', $app->uuid, [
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
        $pdf = Pdf::loadView('pdf.acknowledgement', ['app' => $app, 'disclaimer' => (string) config('pensionsetu.disclaimer')])->setPaper('a4');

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

    /**
     * Recompute draft / correction_required / ready_to_submit after a data change.
     * Officer-controlled statuses are never overridden, and an outstanding officer
     * correction keeps the case in correction_required until the applicant resubmits.
     */
    private function syncAutomaticStatus(Application $app, array $eval, ?User $actor): void
    {
        $app->refresh();
        if (!in_array($app->status, array_merge(ApplicationStatus::AUTO_MANAGED, [ApplicationStatus::PAYMENT_PENDING]), true)) {
            return;
        }

        $hasBlocker = !empty(ValidationEngine::blockingIssues($eval['results']));
        $hasOfficerCorrection = $app->correctionRequests()->where('status', 'open')->exists();

        if ($hasBlocker || $hasOfficerCorrection) {
            $next = ApplicationStatus::CORRECTION_REQUIRED;
        } elseif ($app->status === ApplicationStatus::PAYMENT_PENDING) {
            return; // ready and awaiting a payment retry: keep payment_pending
        } else {
            $next = ($eval['readiness']['score'] ?? 0) >= SubmissionGate::MIN_READINESS
                ? ApplicationStatus::READY_TO_SUBMIT
                : ApplicationStatus::DRAFT;
        }

        if ($app->status !== $next) {
            $prev = $app->status;
            $app->update(['status' => $next]);
            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => $prev,
                'to_status' => $next,
                'actor_user_id' => $actor?->id,
                'actor_role' => $actor?->roleSlug() ?? 'system',
                'reason' => 'Automatic status update from validation engine',
                'created_at' => now(),
            ]);
        }
    }

    /**
     * Least-loaded active officer gets the case.
     */
    private function autoAssignOfficer(Application $app): ?OfficerAssignment
    {
        $officer = User::whereHas('role', fn ($q) => $q->where('slug', 'officer'))
            ->where('is_active', true)
            ->withCount(['assignments as active_cases' => fn ($q) => $q->where('status', 'active')])
            ->orderBy('active_cases')
            ->orderBy('id')
            ->first();

        if (!$officer) {
            return null;
        }

        return OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'priority' => 'high',
            'status' => 'active',
            'assigned_at' => now(),
        ]);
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
            'is_editable' => ApplicationStatus::isCitizenEditable($app->status),
            'kyc_route' => $app->kyc_route,
            'journey_type' => $app->journey_type ?? 'regular',
            'pran_generated_at' => $app->pran_generated_at?->toIso8601String(),
            'profile_completed_at' => $app->profile_completed_at?->toIso8601String(),
            'reminder_consent' => (bool) $app->reminder_consent,
            'language' => $app->language,
            'current_step' => $app->current_step,
            'completed_steps' => $app->completed_steps ?? [],
            'readiness_score' => $app->readiness_score,
            'readiness_breakdown' => $app->readiness_breakdown,
            'assisted_mode' => (bool) $app->assisted_mode,
            'pran' => $app->pran,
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
