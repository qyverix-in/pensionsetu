<?php

namespace Tests\Concerns;

use App\Models\Application;
use App\Models\BankIfscDirectory;
use App\Models\Role;
use App\Models\User;
use App\Services\Validation\ValidationEngine;
use App\Support\ApplicationStatus;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Test fixtures built directly against the domain models: no sandbox accounts or seeded
 * scenarios, so tests exercise the same code paths a real applicant does.
 */
trait BuildsApplications
{
    protected function makeUser(string $role = 'citizen', array $attrs = []): User
    {
        return User::create(array_merge([
            'name' => ucfirst($role) . ' User',
            'email' => $role . '-' . Str::lower(Str::random(8)) . '@example.org',
            'password' => Hash::make('Password#123'),
            'role_id' => Role::where('slug', $role)->value('id'),
            'is_active' => true,
        ], $attrs));
    }

    protected function tokenFor(User $user): string
    {
        $this->app['auth']->forgetGuards();

        return $user->createToken('test')->plainTextToken;
    }

    protected function ensureIfsc(string $ifsc = 'SBIN0001234'): BankIfscDirectory
    {
        return BankIfscDirectory::firstOrCreate(['ifsc_code' => $ifsc], [
            'bank_name' => 'State Bank of India',
            'branch_name' => 'Test Branch',
            'city' => 'Hyderabad',
            'state' => 'Telangana',
            'is_demo' => false,
        ]);
    }

    /**
     * An application with every step complete and all validation rules passing.
     *
     * @param  array{dob?: string, kyc_dob?: string, nominee_dob?: string}  $overrides
     */
    protected function readyApplication(?User $citizen = null, array $overrides = []): Application
    {
        $citizen ??= $this->makeUser('citizen', ['name' => 'Asha Verma']);
        $this->ensureIfsc();

        $app = Application::create([
            'user_id' => $citizen->id,
            'status' => ApplicationStatus::DRAFT,
            'language' => 'en',
            'kyc_route' => 'aadhaar_otp',
            'current_step' => 10,
            'completed_steps' => [1, 2, 3, 4, 5, 6, 7, 8, 9],
            'last_saved_at' => now(),
        ]);

        $dob = $overrides['dob'] ?? '1988-04-12';

        $app->profile()->create([
            'full_name' => 'Asha Verma',
            'dob' => $dob,
            'gender' => 'Female',
            'nationality' => 'Indian',
            'marital_status' => 'Married',
            'email_encrypted' => $citizen->email,
            'email_masked' => 'as**@example.org',
            'tax_resident_india_only' => true,
            'pep_declaration' => false,
        ]);

        $app->addresses()->create([
            'type' => 'permanent',
            'line1' => '12 MG Road',
            'city' => 'Hyderabad',
            'district' => 'Hyderabad',
            'state' => 'Telangana',
            'pin_code' => '500001',
            'country' => 'India',
        ]);

        $app->identityVerifications()->create([
            'provider' => 'aadhaar_otp',
            'masked_reference' => 'XXXXXXXX1234',
            'status' => 'verified',
            'fetched_summary' => ['full_name' => 'Asha Verma', 'dob' => $overrides['kyc_dob'] ?? $dob],
            'verified_at' => now(),
            'expires_at' => now()->addDays(7),
        ]);

        foreach ($app->requiredDocuments() as $type) {
            $app->documents()->create([
                'uuid' => (string) Str::uuid(),
                'doc_type' => $type,
                'storage_disk' => 'local',
                'storage_path' => "documents/{$app->uuid}/{$type}.png",
                'original_filename' => "{$type}.png",
                'mime_type' => 'image/png',
                'file_size' => 2048,
                'sha256_hash' => hash('sha256', $type . $app->uuid),
                'width' => 800,
                'height' => 600,
                'quality_score' => 95,
                'status' => 'accepted',
                'version' => 1,
            ]);
        }

        $app->bankDetail()->create([
            'bank_name' => 'State Bank of India',
            'branch_name' => 'Test Branch',
            'account_number_encrypted' => '123456789012',
            'account_masked' => 'XXXXXXXX9012',
            'account_holder_name' => 'Asha Verma',
            'ifsc_code' => 'SBIN0001234',
            'verification_status' => 'verified',
            'name_match_score' => 100,
            'verified_at' => now(),
        ]);

        $nomineeDob = $overrides['nominee_dob'] ?? '1986-02-20';
        $app->nominees()->create([
            'full_name' => 'Ravi Verma',
            'relationship' => 'Spouse',
            'dob' => $nomineeDob,
            'age_at_entry' => \Carbon\Carbon::parse($nomineeDob)->age,
            'is_minor' => \Carbon\Carbon::parse($nomineeDob)->age < 18,
            'share_percentage' => 100,
        ]);

        $app->pensionPreference()->create([
            'tier_i_enabled' => true,
            'tier_ii_enabled' => false,
            'fund_manager_code' => 'SBI',
            'fund_manager_name' => config('pensionsetu.fund_managers.SBI'),
            'investment_choice' => 'auto',
            'lifecycle_fund' => 'LC50_Moderate',
            'equity_pct' => 50,
            'corp_bond_pct' => 30,
            'gov_bond_pct' => 20,
            'alt_assets_pct' => 0,
            'contribution_amount' => 1000,
            'contribution_frequency' => 'monthly',
            'tax_residency_declared' => true,
            'illustrative_disclaimer_accepted' => true,
        ]);

        $app->consents()->create([
            'user_id' => $citizen->id,
            'purpose' => 'onboarding_data_processing',
            'consent_version' => config('pensionsetu.consent_version'),
            'granted' => true,
            'granted_at' => now(),
        ]);

        app(ValidationEngine::class)->evaluateAndPersist($app);
        $app->refresh();
        if ($app->readiness_score >= 90 && empty(ValidationEngine::blockingIssues($app->validationResults->toArray()))) {
            $app->update(['status' => ApplicationStatus::READY_TO_SUBMIT]);
        }

        return $app->fresh();
    }

    protected function payload(array $extra = []): array
    {
        return array_merge(['payment_method' => 'upi', 'esign_accepted' => true], $extra);
    }
}
