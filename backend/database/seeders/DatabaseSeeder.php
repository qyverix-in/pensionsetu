<?php

namespace Database\Seeders;

use App\Models\EvaluationCase;
use App\Models\Nominee;
use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Services\Evaluation\EvaluationEngine;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->seedBaseline();
    }

    /**
     * Idempotent reference data every environment needs (roles, settings, rule-engine
     * regression dataset). Safe to run on every deploy. The IFSC directory is imported
     * separately: php artisan pensionsetu:import-ifsc <csv>.
     */
    public function seedBaseline(): void
    {
        $this->seedRbac();
        $this->seedSettings();
        $this->seedEvaluationDataset();

        // Run reproducible 24-case evaluation live from rules
        if (\App\Models\EvaluationRun::count() === 0) {
            app(EvaluationEngine::class)->run();
        }
    }

    protected function seedRbac(): void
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

    protected function seedSettings(): void
    {
        $settings = [
            ['key' => 'consent_version', 'value' => ['version' => '2026.1'], 'description' => 'Active onboarding consent policy version', 'is_public' => true],
            ['key' => 'ocr_confidence_threshold', 'value' => ['threshold' => 75], 'description' => 'Minimum OCR confidence before flagging human review', 'is_public' => false],
            ['key' => 'readiness_disclaimer', 'value' => ['text' => 'Completeness indicator only — never a probability of government approval.'], 'description' => 'Transparency label displayed with readiness score', 'is_public' => true],
        ];
        foreach ($settings as $s) {
            SystemSetting::firstOrCreate(['key' => $s['key']], $s);
        }
    }

    /**
     * Exact 24-case reproducible synthetic evaluation dataset.
     * Used only to regression-test validation rules; never mixed with applicant data.
     */
    protected function seedEvaluationDataset(): void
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
                'title' => "Conflicting birth year #{$i}",
                'description' => 'Form birth year differs by 1–2 years from simulated ID OCR reading.',
                'input_payload' => [
                    'applicant_name' => "Applicant Dob {$n}",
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
}
