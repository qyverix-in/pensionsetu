<?php

namespace Database\Seeders;

use App\Models\Address;
use App\Models\ApplicantProfile;
use App\Models\Application;
use App\Models\ApplicationStatusHistory;
use App\Models\AuditLog;
use App\Models\BankDetail;
use App\Models\BankIfscDirectory;
use App\Models\Consent;
use App\Models\Document;
use App\Models\DocumentExtraction;
use App\Models\EvaluationCase;
use App\Models\GuardianDetail;
use App\Models\Nominee;
use App\Models\OfficerAssignment;
use App\Models\PensionPreference;
use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Demo\DemoScenarioService;
use App\Services\Evaluation\EvaluationEngine;
use App\Services\Security\PiiMasker;
use App\Services\Validation\ValidationEngine;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->seedRbac();
        $this->seedIfscDirectory();
        $this->seedSettings();
        $this->seedEvaluationDataset();

        // Run reproducible 24-case evaluation live from rules
        $evalEngine = app(EvaluationEngine::class);
        if (\App\Models\EvaluationRun::count() === 0) {
            $evalEngine->run();
        }

        // Demo accounts + Lakshmi & Minor Guardian scenarios
        $demoSvc = app(DemoScenarioService::class);
        $accounts = $demoSvc->ensureDemoAccounts();

        if (!Application::where('reference_number', 'PS-DEMO-LAKSHMI')->exists()) {
            $demoSvc->createLakshmiDobMismatchScenario($accounts['citizen'], $accounts['officer']);
        }
        if (!Application::where('reference_number', 'PS-DEMO-GUARDIAN')->exists()) {
            $demoSvc->createMinorGuardianScenario($accounts['citizen'], $accounts['officer']);
        }

        // Seed 102 synthetic dashboard applications if not yet seeded
        if (Application::count() < 100) {
            $this->seedSyntheticApplications($accounts['officer'], $accounts['admin']);
        }
    }

    private function seedRbac(): void
    {
        $roles = [
            ['slug' => 'citizen', 'name' => 'Citizen Applicant', 'description' => 'Creates and manages own pension onboarding applications.'],
            ['slug' => 'officer', 'name' => 'Verification Officer', 'description' => 'Reviews assigned applications and requests corrections.'],
            ['slug' => 'admin', 'name' => 'System Administrator', 'description' => 'Manages analytics, assignments, roles, audit logs, and evaluations.'],
        ];
        foreach ($roles as $r) {
            Role::firstOrCreate(['slug' => $r['slug']], $r);
        }

        $perms = [
            ['slug' => 'application.create', 'name' => 'Create Applications', 'module' => 'onboarding'],
            ['slug' => 'application.view_own', 'name' => 'View Own Applications', 'module' => 'onboarding'],
            ['slug' => 'application.review_assigned', 'name' => 'Review Assigned Cases', 'module' => 'officer'],
            ['slug' => 'application.view_all', 'name' => 'View All Applications', 'module' => 'admin'],
            ['slug' => 'users.manage', 'name' => 'Manage Users & Roles', 'module' => 'admin'],
            ['slug' => 'evaluation.run', 'name' => 'Run Synthetic Evaluation', 'module' => 'evaluation'],
            ['slug' => 'audit.view', 'name' => 'View Audit Logs', 'module' => 'security'],
        ];
        foreach ($perms as $p) {
            Permission::firstOrCreate(['slug' => $p['slug']], $p);
        }

        $citizen = Role::where('slug', 'citizen')->first();
        $officer = Role::where('slug', 'officer')->first();
        $admin = Role::where('slug', 'admin')->first();

        $citizen?->permissions()->sync(Permission::whereIn('slug', ['application.create', 'application.view_own'])->pluck('id'));
        $officer?->permissions()->sync(Permission::whereIn('slug', ['application.review_assigned'])->pluck('id'));
        $admin?->permissions()->sync(Permission::pluck('id'));
    }

    private function seedIfscDirectory(): void
    {
        $banks = [
            ['ifsc_code' => 'DEMO0001024', 'bank_name' => 'Deccan Citizen Demo Bank', 'branch_name' => 'Jubilee Hills Demo Branch', 'city' => 'Hyderabad', 'state' => 'Telangana'],
            ['ifsc_code' => 'DEMO0002048', 'bank_name' => 'Coastal Demo Cooperative Bank', 'branch_name' => 'MVP Colony Demo Branch', 'city' => 'Visakhapatnam', 'state' => 'Andhra Pradesh'],
            ['ifsc_code' => 'DEMO0003096', 'bank_name' => 'Saraswati National Demo Bank', 'branch_name' => 'Connaught Place Demo Branch', 'city' => 'New Delhi', 'state' => 'Delhi'],
            ['ifsc_code' => 'DEMO0004128', 'bank_name' => 'Kaveri Public Demo Bank', 'branch_name' => 'Indiranagar Demo Branch', 'city' => 'Bengaluru', 'state' => 'Karnataka'],
            ['ifsc_code' => 'DEMO0005256', 'bank_name' => 'Godavari Rural Demo Bank', 'branch_name' => 'Benz Circle Demo Branch', 'city' => 'Vijayawada', 'state' => 'Andhra Pradesh'],
        ];
        foreach ($banks as $b) {
            BankIfscDirectory::firstOrCreate(['ifsc_code' => $b['ifsc_code']], array_merge($b, ['is_demo' => true]));
        }
    }

    private function seedSettings(): void
    {
        $settings = [
            ['key' => 'consent_version', 'value' => ['version' => '2026.1'], 'description' => 'Active onboarding consent policy version', 'is_public' => true],
            ['key' => 'ocr_confidence_threshold', 'value' => ['threshold' => 75], 'description' => 'Minimum OCR confidence before flagging human review', 'is_public' => false],
            ['key' => 'demo_retention_days', 'value' => ['days' => 30], 'description' => 'Configurable retention period for synthetic demo records', 'is_public' => false],
            ['key' => 'readiness_disclaimer', 'value' => ['text' => 'Completeness indicator only — never a probability of government approval.'], 'description' => 'Transparency label displayed with readiness score', 'is_public' => true],
        ];
        foreach ($settings as $s) {
            SystemSetting::firstOrCreate(['key' => $s['key']], $s);
        }
    }

    /**
     * Exact 24-case reproducible synthetic evaluation dataset.
     * Kept strictly separate from the 100+ dashboard analytics dataset.
     */
    private function seedEvaluationDataset(): void
    {
        $cases = [];

        // 8 complete & consistent (4 adult nominees + 4 minor nominees WITH valid guardians)
        for ($i = 1; $i <= 4; $i++) {
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $i),
                'category' => 'valid_adult_nominee',
                'title' => "Valid complete application #{$i} (adult nominee)",
                'description' => 'All 5 core fields present, form DOB matches simulated OCR DOB, high OCR confidence, adult nominee.',
                'input_payload' => [
                    'applicant_name' => "Citizen Valid {$i}",
                    'applicant_dob' => "198{$i}-05-12",
                    'nominee_name' => "Spouse Valid {$i}",
                    'nominee_relationship' => 'Spouse',
                    'nominee_dob' => "198{$i}-11-03",
                ],
                'simulated_ocr_payload' => [
                    'extracted_dob' => "198{$i}-05-12",
                    'ocr_confidence' => 94,
                ],
                'expected_has_issue' => false,
                'expected_issue_type' => null,
                'is_known_limitation' => false,
            ];
        }

        for ($i = 5; $i <= 8; $i++) {
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $i),
                'category' => 'valid_minor_with_guardian',
                'title' => "Valid complete application #{$i} (minor nominee + guardian)",
                'description' => 'Minor nominee under 18 with complete valid guardian name, relationship, and DOB.',
                'input_payload' => [
                    'applicant_name' => "Parent Valid {$i}",
                    'applicant_dob' => '1984-07-20',
                    'nominee_name' => "Child Valid {$i}",
                    'nominee_relationship' => 'Daughter',
                    'nominee_dob' => '2016-02-14',
                    'guardian_name' => "Guardian Valid {$i}",
                    'guardian_relationship' => 'Father',
                    'guardian_dob' => '1982-09-10',
                ],
                'simulated_ocr_payload' => [
                    'extracted_dob' => '1984-07-20',
                    'ocr_confidence' => 92,
                ],
                'expected_has_issue' => false,
                'expected_issue_type' => null,
                'is_known_limitation' => false,
            ];
        }

        // 4 applications with missing core required fields
        $missingFields = ['applicant_name', 'applicant_dob', 'nominee_name', 'nominee_relationship'];
        foreach ($missingFields as $idx => $mf) {
            $n = 9 + $idx;
            $payload = [
                'applicant_name' => "Applicant Miss {$n}",
                'applicant_dob' => '1989-03-10',
                'nominee_name' => "Nominee Miss {$n}",
                'nominee_relationship' => 'Brother',
                'nominee_dob' => '1992-06-15',
            ];
            $payload[$mf] = '';
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $n),
                'category' => 'missing_core_field',
                'title' => "Missing core required field: {$mf}",
                'description' => "Core field {$mf} intentionally omitted to test baseline and PensionSetu checks.",
                'input_payload' => $payload,
                'simulated_ocr_payload' => [
                    'extracted_dob' => '1989-03-10',
                    'ocr_confidence' => 91,
                ],
                'expected_has_issue' => true,
                'expected_issue_type' => 'missing_core_field',
                'is_known_limitation' => false,
            ];
        }

        // 4 applications with conflicting birth years (form vs simulated OCR)
        for ($i = 0; $i < 4; $i++) {
            $n = 13 + $i;
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $n),
                'category' => 'dob_year_mismatch',
                'title' => $i === 0 ? 'Conflicting birth year (Lakshmi: 1986 vs 1985)' : "Conflicting birth year #{$i}",
                'description' => 'Form birth year differs by 1–2 years from simulated ID OCR reading.',
                'input_payload' => [
                    'applicant_name' => $i === 0 ? 'Lakshmi Narayanan' : "Applicant Dob {$n}",
                    'applicant_dob' => $i === 0 ? '1986-08-15' : sprintf('198%d-08-15', 4 + $i),
                    'nominee_name' => "Nominee Dob {$n}",
                    'nominee_relationship' => 'Spouse',
                    'nominee_dob' => '1984-01-12',
                ],
                'simulated_ocr_payload' => [
                    'extracted_dob' => $i === 0 ? '1985-08-15' : sprintf('198%d-08-15', 3 + $i),
                    'ocr_confidence' => 93,
                ],
                'expected_has_issue' => true,
                'expected_issue_type' => 'dob_year_mismatch',
                'is_known_limitation' => false,
            ];
        }

        // 4 applications with minor nominees missing guardian info
        for ($i = 0; $i < 4; $i++) {
            $n = 17 + $i;
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $n),
                'category' => 'missing_minor_guardian',
                'title' => "Minor nominee missing guardian #{$n}",
                'description' => 'Nominee age is under 18 as of 2026-12-22 but guardian fields are blank.',
                'input_payload' => [
                    'applicant_name' => "Parent Guard {$n}",
                    'applicant_dob' => '1988-02-11',
                    'nominee_name' => "Minor Child {$n}",
                    'nominee_relationship' => 'Son',
                    'nominee_dob' => sprintf('201%d-04-10', 3 + $i),
                    'guardian_name' => '',
                    'guardian_relationship' => '',
                    'guardian_dob' => '',
                ],
                'simulated_ocr_payload' => [
                    'extracted_dob' => '1988-02-11',
                    'ocr_confidence' => 92,
                ],
                'expected_has_issue' => true,
                'expected_issue_type' => 'missing_minor_guardian',
                'is_known_limitation' => false,
            ];
        }

        // 2 applications with uncertain document readings (low OCR confidence < 75%)
        foreach ([46, 58] as $idx => $conf) {
            $n = 21 + $idx;
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $n),
                'category' => 'uncertain_ocr_reading',
                'title' => "Uncertain OCR reading ({$conf}% confidence)",
                'description' => 'Low simulated OCR confidence requires human verification rather than blind acceptance.',
                'input_payload' => [
                    'applicant_name' => "Applicant Ocr {$n}",
                    'applicant_dob' => '1991-09-09',
                    'nominee_name' => "Nominee Ocr {$n}",
                    'nominee_relationship' => 'Mother',
                    'nominee_dob' => '1965-05-05',
                ],
                'simulated_ocr_payload' => [
                    'extracted_dob' => '1991-09-09',
                    'ocr_confidence' => $conf,
                ],
                'expected_has_issue' => true,
                'expected_issue_type' => 'uncertain_ocr_reading',
                'is_known_limitation' => false,
            ];
        }

        // 2 known limitation cases: incorrect simulated OCR accidentally matches incorrect form entry!
        for ($i = 0; $i < 2; $i++) {
            $n = 23 + $i;
            $cases[] = [
                'case_code' => sprintf('EV-%02d', $n),
                'category' => 'matching_incorrect_ocr_limitation',
                'title' => "Coincidentally matching incorrect OCR & form #{$n}",
                'description' => 'Known limitation: both the form entry and simulated OCR carry the same incorrect DOB with high confidence (ground truth differs). Neither automated rule engine catches this without an authoritative external registry or human review.',
                'input_payload' => [
                    'applicant_name' => "Applicant Lim {$n}",
                    'applicant_dob' => '1987-01-01', // wrong vs ground truth 1986-01-01
                    'nominee_name' => "Nominee Lim {$n}",
                    'nominee_relationship' => 'Spouse',
                    'nominee_dob' => '1989-12-12',
                    'ground_truth_dob_note' => '1986-01-01',
                ],
                'simulated_ocr_payload' => [
                    'extracted_dob' => '1987-01-01', // accidentally matches wrong form entry!
                    'ocr_confidence' => 94,
                ],
                'expected_has_issue' => true,
                'expected_issue_type' => 'matching_incorrect_ocr',
                'is_known_limitation' => true,
            ];
        }

        foreach ($cases as $c) {
            EvaluationCase::updateOrCreate(['case_code' => $c['case_code']], $c);
        }
    }

    private function seedSyntheticApplications(User $demoOfficer, User $admin): void
    {
        $citizenRole = Role::where('slug', 'citizen')->firstOrFail();
        $officerRole = Role::where('slug', 'officer')->firstOrFail();

        // Add a second synthetic officer for workload comparison charts
        $officer2 = User::firstOrCreate(
            ['email' => 'officer2.synth@pensionsetu.local'],
            [
                'name' => 'Karthik Menon (Synthetic Officer)',
                'password' => Hash::make(Str::random(24)),
                'role_id' => $officerRole->id,
                'preferred_language' => 'en',
                'is_demo' => false,
                'is_active' => true,
            ]
        );

        $names = [
            'Padma Venkata', 'Srinivasulu Rao', 'Meera Joshi', 'Arjun Nair', 'Kavitha Reddy',
            'Rajesh Verma', 'Sujatha Iyer', 'Harish Patel', 'Deepika Sharma', 'Ramesh Kulkarni',
            'Swathi Naidu', 'Manoj Tiwari', 'Bhavani Devi', 'Nikhil Gupta', 'Anjali Singh',
            'Prakash Hegde', 'Sandhya Rani', 'Kiran Kumar', 'Divya Menon', 'Venkat Raju',
        ];
        $cities = [
            ['city' => 'Hyderabad', 'district' => 'Hyderabad', 'state' => 'Telangana', 'pin' => '500033', 'ifsc' => 'DEMO0001024', 'bank' => 'Deccan Citizen Demo Bank'],
            ['city' => 'Visakhapatnam', 'district' => 'Visakhapatnam', 'state' => 'Andhra Pradesh', 'pin' => '530003', 'ifsc' => 'DEMO0002048', 'bank' => 'Coastal Demo Cooperative Bank'],
            ['city' => 'New Delhi', 'district' => 'Central Delhi', 'state' => 'Delhi', 'pin' => '110001', 'ifsc' => 'DEMO0003096', 'bank' => 'Saraswati National Demo Bank'],
            ['city' => 'Bengaluru', 'district' => 'Bengaluru Urban', 'state' => 'Karnataka', 'pin' => '560038', 'ifsc' => 'DEMO0004128', 'bank' => 'Kaveri Public Demo Bank'],
            ['city' => 'Vijayawada', 'district' => 'NTR', 'state' => 'Andhra Pradesh', 'pin' => '520010', 'ifsc' => 'DEMO0005256', 'bank' => 'Godavari Rural Demo Bank'],
        ];
        $statuses = [
            'demo_registration_completed', 'demo_registration_completed', 'demo_registration_completed',
            'submitted', 'submitted', 'under_officer_review', 'under_officer_review',
            'correction_required', 'correction_required', 'returned_for_clarification',
            'ready_to_submit', 'documents_pending', 'identity_pending', 'draft', 'draft',
        ];
        $langs = ['en', 'en', 'en', 'te', 'te', 'hi', 'hi'];
        $routes = ['aadhaar_otp', 'digilocker', 'ckyc', 'bank_kyc', 'manual_upload'];

        $validator = app(ValidationEngine::class);

        for ($i = 1; $i <= 102; $i++) {
            $name = $names[$i % count($names)] . ' ' . $i;
            $loc = $cities[$i % count($cities)];
            $status = $statuses[$i % count($statuses)];
            $lang = $langs[$i % count($langs)];
            $route = $routes[$i % count($routes)];
            $daysAgo = ($i % 28) + 1;

            $user = User::create([
                'name' => $name,
                'email' => "citizen{$i}.synth@pensionsetu.local",
                'mobile_hash' => PiiMasker::hashIdentifier('98000' . str_pad((string) $i, 5, '0', STR_PAD_LEFT)),
                'mobile_masked' => 'XXXXXX' . str_pad((string) ($i % 10000), 4, '0', STR_PAD_LEFT),
                'password' => Hash::make(Str::random(24)),
                'role_id' => $citizenRole->id,
                'preferred_language' => $lang,
                'is_demo' => false,
                'is_active' => true,
            ]);

            $dobYear = 1972 + ($i % 30);
            $hasDobMismatch = $status === 'correction_required' && ($i % 3 === 0);
            $isMinorMissing = $status === 'correction_required' && ($i % 3 === 1);
            $isBlurry = ($i % 7 === 0);
            $isGlared = ($i % 11 === 0);
            $currentStep = in_array($status, ['demo_registration_completed', 'submitted'], true) ? 10 : (($i % 8) + 2);

            $app = Application::create([
                'reference_number' => sprintf('PS-2026-%04d', $i),
                'user_id' => $user->id,
                'status' => $status,
                'kyc_route' => $route,
                'language' => $lang,
                'current_step' => $currentStep,
                'completed_steps' => range(1, max(1, $currentStep - 1)),
                'is_demo' => false,
                'demo_pran' => $status === 'demo_registration_completed' ? sprintf('DEMO-PRAN-S%04d', $i) : null,
                'esign_completed' => in_array($status, ['submitted', 'demo_registration_completed'], true),
                'last_saved_at' => now()->subDays($daysAgo)->addHours($i % 6),
                'submitted_at' => in_array($status, ['submitted', 'under_officer_review', 'demo_registration_completed'], true) ? now()->subDays($daysAgo) : null,
                'completed_at' => $status === 'demo_registration_completed' ? now()->subDays(max(0, $daysAgo - 2)) : null,
                'created_at' => now()->subDays($daysAgo + 1),
                'updated_at' => now()->subDays($daysAgo),
            ]);

            ApplicantProfile::create([
                'application_id' => $app->id,
                'full_name' => $name,
                'dob' => sprintf('%d-%02d-%02d', $dobYear, ($i % 12) + 1, ($i % 27) + 1),
                'gender' => $i % 2 === 0 ? 'Female' : 'Male',
                'nationality' => 'Indian',
                'mobile_masked' => $user->mobile_masked,
                'email_masked' => PiiMasker::maskEmail($user->email),
                'occupation' => ['Salaried', 'Self-Employed', 'Gig Worker', 'Homemaker', 'Teacher'][$i % 5],
                'income_range' => ['<2L', '2L–5L', '5L–10L', '10L+'][$i % 4],
                'tax_resident_india_only' => true,
                'fatca_declared' => true,
            ]);

            Address::create([
                'application_id' => $app->id,
                'type' => 'permanent',
                'line1' => "{$i}, Demo Residency Road",
                'city' => $loc['city'],
                'district' => $loc['district'],
                'state' => $loc['state'],
                'pin_code' => $loc['pin'],
                'country' => 'India',
                'same_as_permanent' => true,
            ]);

            Consent::create([
                'user_id' => $user->id,
                'application_id' => $app->id,
                'purpose' => 'onboarding_data_processing',
                'consent_version' => '2026.1',
                'granted' => true,
                'granted_at' => now()->subDays($daysAgo + 1),
            ]);

            $doc = Document::create([
                'application_id' => $app->id,
                'doc_type' => 'identity_proof',
                'storage_disk' => 'local',
                'storage_path' => 'synthetic-placeholder/none',
                'original_filename' => 'synthetic-specimen.png',
                'mime_type' => 'image/png',
                'file_size' => 42000,
                'sha256_hash' => hash('sha256', "synth-{$i}"),
                'width' => 1100,
                'height' => 680,
                'quality_score' => $isBlurry ? 58 : ($isGlared ? 68 : 93),
                'is_blurry' => $isBlurry,
                'is_glared' => $isGlared,
                'is_low_brightness' => ($i % 13 === 0),
                'is_incomplete' => ($i % 17 === 0),
                'status' => ($isBlurry || $isGlared) ? 'needs_rescan' : 'scanned',
            ]);

            DocumentExtraction::create([
                'document_id' => $doc->id,
                'engine' => 'synthetic-fixture',
                'extracted_fields' => [
                    'full_name' => $name,
                    'dob' => sprintf('%d-%02d-%02d', $hasDobMismatch ? $dobYear - 1 : $dobYear, ($i % 12) + 1, ($i % 27) + 1),
                    'pin_code' => $loc['pin'],
                ],
                'field_confidences' => ['full_name' => 92, 'dob' => $isBlurry ? 62 : 93],
                'overall_confidence' => $isBlurry ? 62 : 93,
                'user_confirmed' => !$hasDobMismatch,
                'processing_ms' => 950 + ($i % 400),
            ]);

            BankDetail::create([
                'application_id' => $app->id,
                'bank_name' => $loc['bank'],
                'account_masked' => 'XXXX XXXX ' . str_pad((string) (1000 + $i), 4, '0', STR_PAD_LEFT),
                'account_holder_name' => $name,
                'ifsc_code' => $loc['ifsc'],
                'verification_status' => 'verified',
                'name_match_score' => 96,
            ]);

            $nomineeIsMinor = ($i % 4 === 0);
            $nom = Nominee::create([
                'application_id' => $app->id,
                'full_name' => "Nominee {$i}",
                'relationship' => $nomineeIsMinor ? 'Daughter' : 'Spouse',
                'dob' => $nomineeIsMinor ? '2016-05-10' : '1988-08-20',
                'age_at_entry' => $nomineeIsMinor ? 10 : 38,
                'is_minor' => $nomineeIsMinor,
                'share_percentage' => 100,
            ]);
            if ($nomineeIsMinor && !$isMinorMissing) {
                GuardianDetail::create([
                    'nominee_id' => $nom->id,
                    'full_name' => "Guardian {$i}",
                    'relationship' => 'Father',
                    'dob' => '1980-01-15',
                    'mobile_masked' => 'XXXXXX9999',
                ]);
            }

            PensionPreference::create([
                'application_id' => $app->id,
                'tier_i_enabled' => true,
                'tier_ii_enabled' => ($i % 3 === 0),
                'fund_manager_code' => 'DEMO_PFM_A',
                'fund_manager_name' => 'Sahyadri Demo Pension Fund (Illustrative)',
                'investment_choice' => $i % 2 === 0 ? 'auto' : 'active',
                'equity_pct' => 50,
                'corp_bond_pct' => 30,
                'gov_bond_pct' => 20,
                'alt_assets_pct' => 0,
                'contribution_amount' => 500 * (($i % 5) + 1),
                'contribution_frequency' => 'monthly',
                'tax_residency_declared' => true,
                'illustrative_disclaimer_accepted' => true,
            ]);

            ApplicationStatusHistory::create([
                'application_id' => $app->id,
                'from_status' => null,
                'to_status' => 'draft',
                'actor_user_id' => $user->id,
                'actor_role' => 'citizen',
                'reason' => 'Synthetic application created',
                'created_at' => now()->subDays($daysAgo + 1),
            ]);
            if ($status !== 'draft') {
                ApplicationStatusHistory::create([
                    'application_id' => $app->id,
                    'from_status' => 'draft',
                    'to_status' => $status,
                    'actor_role' => 'system',
                    'reason' => 'Synthetic workflow milestone',
                    'created_at' => now()->subDays($daysAgo),
                ]);
            }

            if (in_array($status, ['under_officer_review', 'correction_required', 'returned_for_clarification', 'demo_registration_completed'], true)) {
                $assignee = ($i % 3 === 0) ? $officer2 : $demoOfficer;
                OfficerAssignment::create([
                    'application_id' => $app->id,
                    'officer_user_id' => $assignee->id,
                    'assigned_by' => $admin->id,
                    'priority' => $status === 'correction_required' ? 'high' : 'normal',
                    'status' => $status === 'demo_registration_completed' ? 'completed' : 'active',
                    'assigned_at' => now()->subDays($daysAgo),
                    'completed_at' => $status === 'demo_registration_completed' ? now()->subDays(max(0, $daysAgo - 2)) : null,
                ]);
            }

            $validator->evaluateAndPersist($app);
        }

        AuditLog::create([
            'user_id' => $admin->id,
            'actor_role' => 'admin',
            'action' => 'synthetic_dataset_seeded',
            'entity_type' => 'system',
            'entity_id' => 'seed-v1',
            'metadata' => ['applications_seeded' => 102, 'evaluation_cases' => 24],
            'created_at' => now(),
        ]);
    }
}
