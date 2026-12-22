<?php

namespace App\Services\Demo;

use App\Models\Address;
use App\Models\ApplicantProfile;
use App\Models\Application;
use App\Models\ApplicationStatusHistory;
use App\Models\AppNotification;
use App\Models\BankDetail;
use App\Models\Consent;
use App\Models\CorrectionRequest;
use App\Models\Document;
use App\Models\DocumentExtraction;
use App\Models\GuardianDetail;
use App\Models\IdentityVerification;
use App\Models\Nominee;
use App\Models\OfficerAssignment;
use App\Models\PensionPreference;
use App\Models\Role;
use App\Models\User;
use App\Services\Security\PiiMasker;
use App\Services\Validation\ValidationEngine;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class DemoScenarioService
{
    public function __construct(private readonly ValidationEngine $validator) {}

    public function ensureDemoAccounts(): array
    {
        $citizenRole = Role::where('slug', 'citizen')->firstOrFail();
        $officerRole = Role::where('slug', 'officer')->firstOrFail();
        $adminRole = Role::where('slug', 'admin')->firstOrFail();

        $citizen = User::firstOrCreate(
            ['email' => 'lakshmi.demo@pensionsetu.local'],
            [
                'name' => 'Lakshmi Narayanan',
                'mobile_hash' => PiiMasker::hashIdentifier('9000000001'),
                'mobile_encrypted' => '9000000001',
                'mobile_masked' => 'XXXXXX0001',
                'password' => Hash::make(Str::random(24)),
                'role_id' => $citizenRole->id,
                'preferred_language' => 'te',
                'is_demo' => true,
                'is_active' => true,
                'email_verified_at' => now(),
                'mobile_verified_at' => now(),
            ]
        );

        $officer = User::firstOrCreate(
            ['email' => 'officer.demo@pensionsetu.local'],
            [
                'name' => 'Ananya Deshmukh (Demo Officer)',
                'mobile_hash' => PiiMasker::hashIdentifier('9000000002'),
                'mobile_encrypted' => '9000000002',
                'mobile_masked' => 'XXXXXX0002',
                'password' => Hash::make(Str::random(24)),
                'role_id' => $officerRole->id,
                'preferred_language' => 'en',
                'is_demo' => true,
                'is_active' => true,
                'email_verified_at' => now(),
            ]
        );

        $admin = User::firstOrCreate(
            ['email' => 'admin.demo@pensionsetu.local'],
            [
                'name' => 'Vikram Rao (Demo Admin)',
                'mobile_hash' => PiiMasker::hashIdentifier('9000000003'),
                'mobile_encrypted' => '9000000003',
                'mobile_masked' => 'XXXXXX0003',
                'password' => Hash::make(Str::random(24)),
                'role_id' => $adminRole->id,
                'preferred_language' => 'en',
                'is_demo' => true,
                'is_active' => true,
                'email_verified_at' => now(),
            ]
        );

        return compact('citizen', 'officer', 'admin');
    }

    public function resetDemoData(): array
    {
        $accounts = $this->ensureDemoAccounts();
        $citizen = $accounts['citizen'];
        $officer = $accounts['officer'];

        // Delete ONLY isolated demo citizen scenario applications
        Application::where('user_id', $citizen->id)
            ->where('is_demo', true)
            ->forceDelete();

        $lakshmi = $this->createLakshmiDobMismatchScenario($citizen, $officer);
        $minorApp = $this->createMinorGuardianScenario($citizen, $officer);

        return [
            'lakshmi_uuid' => $lakshmi->uuid,
            'minor_uuid' => $minorApp->uuid,
        ];
    }

    public function createLakshmiDobMismatchScenario(User $citizen, User $officer): Application
    {
        $app = Application::create([
            'reference_number' => 'PS-DEMO-LAKSHMI',
            'user_id' => $citizen->id,
            'status' => 'correction_required',
            'kyc_route' => 'manual_upload',
            'language' => 'te',
            'current_step' => 5,
            'completed_steps' => [1, 2, 3, 4],
            'is_demo' => true,
            'demo_scenario' => 'dob-mismatch-lakshmi',
            'assisted_mode' => true,
            'last_saved_at' => now()->subMinutes(12),
        ]);

        // Entered DOB is intentionally 1986-08-15 while sample ID specimen holds 1985-08-15!
        ApplicantProfile::create([
            'application_id' => $app->id,
            'full_name' => 'Lakshmi Narayanan',
            'dob' => '1986-08-15',
            'gender' => 'Female',
            'nationality' => 'Indian',
            'place_of_birth' => 'Hyderabad',
            'mobile_encrypted' => '9000000001',
            'mobile_masked' => 'XXXXXX0001',
            'email_encrypted' => 'lakshmi.demo@pensionsetu.local',
            'email_masked' => 'la**********@pensionsetu.local',
            'marital_status' => 'Married',
            'occupation' => 'Small Business Owner',
            'income_range' => '2L–5L',
            'pan_reference_encrypted' => 'DEMO-PAN-0001',
            'pan_reference_masked' => 'DEMO-PAN-0001',
            'tax_resident_india_only' => true,
            'fatca_declared' => true,
            'ckyc_consent' => true,
        ]);

        Address::create([
            'application_id' => $app->id,
            'type' => 'permanent',
            'line1' => 'Flat 304, Lotus Residency, Jubilee Hills',
            'city' => 'Hyderabad',
            'district' => 'Hyderabad',
            'state' => 'Telangana',
            'pin_code' => '500033',
            'country' => 'India',
            'same_as_permanent' => true,
        ]);
        Address::create([
            'application_id' => $app->id,
            'type' => 'correspondence',
            'line1' => 'Flat 304, Lotus Residency, Jubilee Hills',
            'city' => 'Hyderabad',
            'district' => 'Hyderabad',
            'state' => 'Telangana',
            'pin_code' => '500033',
            'country' => 'India',
            'same_as_permanent' => true,
        ]);

        Consent::create([
            'user_id' => $citizen->id,
            'application_id' => $app->id,
            'purpose' => 'onboarding_data_processing',
            'consent_version' => config('pensionsetu.consent_version', '2026.1'),
            'granted' => true,
            'granted_at' => now()->subMinutes(15),
        ]);

        IdentityVerification::create([
            'application_id' => $app->id,
            'provider' => 'manual_upload',
            'masked_reference' => 'DEMO-ID-0001',
            'reference_encrypted' => 'DEMO-ID-0001',
            'status' => 'verified',
            'fetched_summary' => [
                'full_name' => 'Lakshmi Narayanan',
                'dob' => '1985-08-15',
                'gender' => 'Female',
                'pin_code' => '500033',
                'demo_id' => 'DEMO-ID-0001',
            ],
            'verified_at' => now()->subMinutes(14),
        ]);

        // Attach actual generated specimen PNGs from repo demo-assets into private storage
        $this->attachSpecimen($app, 'identity_proof', 'sample-id-lakshmi-mismatch.png', [
            'full_name' => 'Lakshmi Narayanan',
            'dob' => '1985-08-15',
            'gender' => 'Female',
            'demo_id' => 'DEMO-ID-0001',
            'pin_code' => '500033',
        ], 93);
        $this->attachSpecimen($app, 'address_proof', 'sample-address-proof.png', [
            'full_name' => 'Lakshmi Narayanan',
            'pin_code' => '500033',
        ], 91);
        $this->attachSpecimen($app, 'bank_proof', 'sample-bank-proof.png', [
            'account_holder_name' => 'Lakshmi Narayanan',
            'ifsc_code' => 'DEMO0001024',
        ], 92);
        $this->attachSpecimen($app, 'photo', 'sample-photo.png', null, 95);
        $this->attachSpecimen($app, 'signature', 'sample-signature.png', null, 90);

        BankDetail::create([
            'application_id' => $app->id,
            'bank_name' => 'Deccan Citizen Demo Bank',
            'account_number_encrypted' => '000011114821',
            'account_masked' => 'XXXX XXXX 4821',
            'account_holder_name' => 'Lakshmi Narayanan',
            'ifsc_code' => 'DEMO0001024',
            'branch_name' => 'Jubilee Hills Demo Branch',
            'verification_status' => 'verified',
            'name_match_score' => 100,
            'verified_at' => now()->subMinutes(10),
        ]);

        $nominee = Nominee::create([
            'application_id' => $app->id,
            'full_name' => 'Kavya Narayanan',
            'relationship' => 'Daughter',
            'dob' => '2014-05-10',
            'age_at_entry' => 12,
            'is_minor' => true,
            'share_percentage' => 100,
        ]);

        GuardianDetail::create([
            'nominee_id' => $nominee->id,
            'full_name' => 'Suresh Narayanan',
            'relationship' => 'Father',
            'dob' => '1982-03-19',
            'address' => 'Flat 304, Lotus Residency, Hyderabad',
            'mobile_encrypted' => '9000000011',
            'mobile_masked' => 'XXXXXX0011',
        ]);

        PensionPreference::create([
            'application_id' => $app->id,
            'tier_i_enabled' => true,
            'tier_ii_enabled' => false,
            'fund_manager_code' => 'DEMO_PFM_A',
            'fund_manager_name' => 'Sahyadri Demo Pension Fund (Illustrative)',
            'investment_choice' => 'active',
            'equity_pct' => 50,
            'corp_bond_pct' => 30,
            'gov_bond_pct' => 20,
            'alt_assets_pct' => 0,
            'contribution_amount' => 1500,
            'contribution_frequency' => 'monthly',
            'tax_residency_declared' => true,
            'illustrative_disclaimer_accepted' => true,
        ]);

        ApplicationStatusHistory::create([
            'application_id' => $app->id,
            'from_status' => null,
            'to_status' => 'draft',
            'actor_user_id' => $citizen->id,
            'actor_role' => 'citizen',
            'reason' => 'Demo application created',
            'created_at' => now()->subMinutes(18),
        ]);
        ApplicationStatusHistory::create([
            'application_id' => $app->id,
            'from_status' => 'draft',
            'to_status' => 'correction_required',
            'actor_role' => 'system',
            'reason' => 'Cross-document birth year mismatch detected automatically',
            'comment' => 'Form DOB 1986-08-15 differs from specimen ID DOB 1985-08-15.',
            'created_at' => now()->subMinutes(12),
        ]);

        OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'priority' => 'high',
            'status' => 'active',
            'assigned_at' => now()->subMinutes(10),
        ]);

        AppNotification::create([
            'user_id' => $citizen->id,
            'application_id' => $app->id,
            'type' => 'validation_alert',
            'title_en' => 'Birth year mismatch detected',
            'title_te' => 'పుట్టిన సంవత్సరం సరిపోలడం లేదు',
            'title_hi' => 'जन्म वर्ष में अंतर पाया गया',
            'body_en' => 'The birth year on your form differs from your ID. Please check it before continuing.',
            'body_te' => 'మీ పుట్టిన సంవత్సరం సరిపోలడం లేదు. దయచేసి ఫారమ్‌లో సరిచూసుకోండి.',
            'body_hi' => 'आपका जन्म वर्ष आपके पहचान पत्र से मेल नहीं खाती। कृपया फ़ॉर्म में इसकी जाँच करें।',
            'action_url' => "/fix-before-submit/{$app->uuid}",
        ]);

        $this->validator->evaluateAndPersist($app);
        return $app->fresh();
    }

    public function createMinorGuardianScenario(User $citizen, User $officer): Application
    {
        $app = Application::create([
            'reference_number' => 'PS-DEMO-GUARDIAN',
            'user_id' => $citizen->id,
            'status' => 'correction_required',
            'kyc_route' => 'aadhaar_otp',
            'language' => 'en',
            'current_step' => 7,
            'completed_steps' => [1, 2, 3, 4, 5, 6],
            'is_demo' => true,
            'demo_scenario' => 'missing-guardian',
            'last_saved_at' => now()->subHours(2),
        ]);

        ApplicantProfile::create([
            'application_id' => $app->id,
            'full_name' => 'Ravi Shankar Reddy',
            'dob' => '1990-04-22',
            'gender' => 'Male',
            'nationality' => 'Indian',
            'mobile_encrypted' => '9000000001',
            'mobile_masked' => 'XXXXXX0001',
            'email_masked' => 'ra**@pensionsetu.local',
            'occupation' => 'Salaried',
            'income_range' => '5L–10L',
            'tax_resident_india_only' => true,
            'fatca_declared' => true,
        ]);

        Address::create([
            'application_id' => $app->id,
            'type' => 'permanent',
            'line1' => '18-4-92, Green Park Colony',
            'city' => 'Visakhapatnam',
            'district' => 'Visakhapatnam',
            'state' => 'Andhra Pradesh',
            'pin_code' => '530003',
            'country' => 'India',
            'same_as_permanent' => true,
        ]);

        Consent::create([
            'user_id' => $citizen->id,
            'application_id' => $app->id,
            'purpose' => 'simulated_aadhaar_kyc',
            'consent_version' => '2026.1',
            'granted' => true,
            'granted_at' => now()->subHours(2),
        ]);

        Nominee::create([
            'application_id' => $app->id,
            'full_name' => 'Aarav Reddy',
            'relationship' => 'Son',
            'dob' => '2016-09-12',
            'age_at_entry' => 10,
            'is_minor' => true,
            'share_percentage' => 100,
        ]);

        BankDetail::create([
            'application_id' => $app->id,
            'bank_name' => 'Coastal Demo Cooperative Bank',
            'account_masked' => 'XXXX XXXX 7712',
            'account_holder_name' => 'Ravi Shankar Reddy',
            'ifsc_code' => 'DEMO0002048',
            'branch_name' => 'MVP Colony Demo Branch',
            'verification_status' => 'verified',
            'name_match_score' => 100,
        ]);

        OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'priority' => 'normal',
            'status' => 'active',
            'assigned_at' => now()->subHours(1),
        ]);

        CorrectionRequest::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'field_path' => 'nominee.guardian.full_name',
            'step_number' => 7,
            'reason_code' => 'NOMINEE_MINOR_GUARDIAN',
            'message' => 'Please add guardian details for minor nominee Aarav Reddy (age 10).',
            'status' => 'open',
        ]);

        $this->validator->evaluateAndPersist($app);
        return $app->fresh();
    }

    private function attachSpecimen(Application $app, string $docType, string $filename, ?array $extractedFields, int $confidence): void
    {
        $sourcePath = base_path('../demo-assets/' . $filename);
        if (!is_file($sourcePath)) {
            $sourcePath = base_path('../frontend/public/demo-assets/' . $filename);
        }
        if (!is_file($sourcePath)) {
            return;
        }
        $bytes = file_get_contents($sourcePath);
        $privateRel = 'documents/' . $app->uuid . '/' . $docType . '-' . $filename;
        Storage::disk('local')->put($privateRel, $bytes);

        $dims = @getimagesizefromstring($bytes);
        $doc = Document::create([
            'application_id' => $app->id,
            'doc_type' => $docType,
            'storage_disk' => 'local',
            'storage_path' => $privateRel,
            'original_filename' => $filename,
            'mime_type' => 'image/png',
            'file_size' => strlen($bytes),
            'sha256_hash' => hash('sha256', $bytes),
            'width' => $dims[0] ?? 1100,
            'height' => $dims[1] ?? 680,
            'quality_score' => 94,
            'quality_flags' => ['issues' => []],
            'status' => 'scanned',
        ]);

        if ($extractedFields) {
            DocumentExtraction::create([
                'document_id' => $doc->id,
                'engine' => 'tesseract.js-local',
                'raw_text_encrypted' => 'DEMO SPECIMEN PRE-SCANNED FIXTURE',
                'extracted_fields' => $extractedFields,
                'field_confidences' => array_map(fn () => $confidence, $extractedFields),
                'overall_confidence' => $confidence,
                'user_confirmed' => false,
                'processing_ms' => 1120,
            ]);
        }
    }
}
