<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\OfficerAssignment;
use App\Models\PaymentTransaction;
use App\Models\User;
use App\Models\ValidationResult;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsApplications;
use Tests\TestCase;

class ProductionHardeningTest extends TestCase
{
    use BuildsApplications, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    /** A ready application whose form DOB disagrees with the KYC record (open MATCH_DOB_DOC flag). */
    private function mismatchedApplication(): Application
    {
        return $this->readyApplication(null, ['dob' => '1986-08-15', 'kyc_dob' => '1985-08-15']);
    }

    private function assignedOfficer(Application $app): User
    {
        $officer = $this->makeUser('officer');
        OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'status' => 'active',
            'assigned_at' => now(),
        ]);

        return $officer;
    }

    // ---------------------------------------------------------------- auth

    public function test_spa_login_does_not_leak_bearer_token_unless_requested(): void
    {
        $user = $this->makeUser();
        $res = $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'Password#123'])->assertOk();
        $this->assertArrayNotHasKey('token', $res->json());

        $this->app['auth']->forgetGuards();
        $res = $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'Password#123', 'device_name' => 'android'])->assertOk();
        $this->assertNotEmpty($res->json('token'));
    }

    public function test_account_lockout_after_repeated_failed_logins(): void
    {
        $user = $this->makeUser();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'wrong-pass'])->assertUnauthorized();
        }
        // Even the correct password is refused while locked out.
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'Password#123'])->assertStatus(429);
    }

    public function test_inactive_user_cannot_login(): void
    {
        $user = $this->makeUser('citizen', ['is_active' => false]);
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'Password#123'])->assertForbidden();
    }

    public function test_password_reset_end_to_end_revokes_tokens(): void
    {
        Notification::fake();
        $user = $this->makeUser();
        $user->createToken('old-device');

        $this->postJson('/api/auth/forgot-password', ['email' => $user->email])->assertOk();

        $resetToken = null;
        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $n) use (&$resetToken, $user) {
            $resetToken = $n->token;
            // Link must point at the SPA reset page, not a missing Laravel route.
            $url = $n->toMail($user)->actionUrl;
            $this->assertStringContainsString('/reset-password?token=', $url);
            return true;
        });

        $this->postJson('/api/auth/reset-password', [
            'token' => 'bogus', 'email' => $user->email, 'password' => 'NewPass123', 'password_confirmation' => 'NewPass123',
        ])->assertStatus(422);

        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken, 'email' => $user->email, 'password' => 'NewPass123', 'password_confirmation' => 'NewPass123',
        ])->assertOk();

        $this->assertSame(0, $user->tokens()->count());
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'NewPass123'])->assertOk();
    }

    public function test_change_password_requires_current_password(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);

        $this->withToken($token)->postJson('/api/auth/change-password', [
            'current_password' => 'nope', 'password' => 'Another123', 'password_confirmation' => 'Another123',
        ])->assertStatus(422)->assertJsonValidationErrors('current_password');

        $this->withToken($token)->postJson('/api/auth/change-password', [
            'current_password' => 'Password#123', 'password' => 'Another123', 'password_confirmation' => 'Another123',
        ])->assertOk();

        $this->assertTrue(Hash::check('Another123', $user->fresh()->password));
    }

    public function test_otp_resend_cooldown_and_duplicate_mobile_registration(): void
    {
        $this->postJson('/api/auth/otp/request', ['mobile' => '9123456780'])->assertOk();
        $this->postJson('/api/auth/otp/request', ['mobile' => '9123456780'])->assertStatus(429);

        $payload = [
            'name' => 'First Person', 'email' => 'first@example.org', 'mobile' => '9988776655',
            'password' => 'StrongPass123', 'password_confirmation' => 'StrongPass123',
        ];
        $this->postJson('/api/auth/register', $payload)->assertCreated();
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/auth/register', array_merge($payload, ['email' => 'second@example.org']))
            ->assertStatus(422)->assertJsonValidationErrors('mobile');
    }

    public function test_deactivated_user_loses_access_immediately(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);
        $this->withToken($token)->getJson('/api/citizen/dashboard')->assertOk();

        $user->update(['is_active' => false]);
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/citizen/dashboard')->assertForbidden();
    }

    // ---------------------------------------------------------- workflow

    public function test_submission_is_blocked_until_application_is_ready(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);
        $uuid = $this->withToken($token)->postJson('/api/applications', ['language' => 'en'])->assertCreated()->json('application.uuid');

        $check = $this->withToken($token)->getJson("/api/applications/{$uuid}/submission-check")->assertOk();
        $this->assertFalse($check->json('allowed'));
        $this->assertNotEmpty($check->json('blockers'));

        $this->withToken($token)->postJson("/api/applications/{$uuid}/submit", [
            'payment_method' => 'upi', 'esign_accepted' => true,
        ])->assertStatus(422)->assertJsonStructure(['blockers' => [['code', 'message']]]);

        $this->assertSame(0, PaymentTransaction::count(), 'No charge may be attempted for an unready application.');
    }

    public function test_creating_application_resumes_existing_in_progress_one(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);
        $first = $this->withToken($token)->postJson('/api/applications')->assertCreated()->json('application.uuid');
        $second = $this->withToken($token)->postJson('/api/applications')->assertOk()->json('application.uuid');
        $this->assertSame($first, $second);
        $this->assertSame(1, Application::where('user_id', $user->id)->count());
    }

    public function test_nested_step_payload_is_validated(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);
        $uuid = $this->withToken($token)->postJson('/api/applications')->json('application.uuid');

        $this->withToken($token)->putJson("/api/applications/{$uuid}/step", [
            'step' => 4,
            'permanent_address' => ['line1' => 'x', 'pin_code' => '12AB'],
            'bank' => ['ifsc_code' => 'BAD', 'account_number' => 'abc'],
            'profile' => ['dob' => '2999-01-01', 'gender' => 'Robot'],
            'pension' => ['equity_pct' => 140],
        ])->assertStatus(422)->assertJsonValidationErrors([
            'permanent_address.pin_code', 'bank.ifsc_code', 'bank.account_number',
            'profile.dob', 'profile.gender', 'pension.equity_pct',
        ]);
    }

    public function test_completed_application_is_locked_against_edits(): void
    {
        $app = $this->readyApplication();
        $token = $this->tokenFor($app->user);

        $this->withToken($token)->withHeader('Idempotency-Key', 'lock-test-pay')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())
            ->assertOk();

        $this->withToken($token)->putJson("/api/applications/{$app->uuid}/step", [
            'step' => 3, 'profile' => ['full_name' => 'Changed After Completion'],
        ])->assertForbidden();

        $this->assertNotSame('Changed After Completion', $app->fresh()->profile->full_name);
    }

    public function test_client_cannot_choose_provider_outcomes(): void
    {
        $app = $this->readyApplication();
        $token = $this->tokenFor($app->user);

        // Legacy sandbox parameters are ignored and old simulated payment methods are rejected.
        $this->withToken($token)->withHeader('Idempotency-Key', 'legacy-method-1')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload(['payment_method' => 'simulated_upi']))
            ->assertStatus(422)->assertJsonValidationErrors('payment_method');

        $this->withToken($token)->withHeader('Idempotency-Key', 'nodemo-1')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload(['scenario' => 'failure']))
            ->assertOk();
    }

    public function test_idempotency_key_cannot_be_reused_across_applications(): void
    {
        $app = $this->readyApplication();
        $token = $this->tokenFor($app->user);
        $this->withToken($token)->withHeader('Idempotency-Key', 'shared-key')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())
            ->assertOk();

        $other = $this->makeUser();
        $otherToken = $this->tokenFor($other);
        $uuid = $this->withToken($otherToken)->postJson('/api/applications')->json('application.uuid');
        $this->withToken($otherToken)->withHeader('Idempotency-Key', 'shared-key')
            ->postJson("/api/applications/{$uuid}/submit", ['payment_method' => 'upi', 'esign_accepted' => true])
            ->assertStatus(409);
    }

    public function test_withdraw_application(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);
        $uuid = $this->withToken($token)->postJson('/api/applications')->json('application.uuid');

        $this->withToken($token)->postJson("/api/applications/{$uuid}/withdraw", ['reason' => 'Changed my mind'])
            ->assertOk()->assertJsonPath('application.status', 'withdrawn');
        $this->withToken($token)->postJson("/api/applications/{$uuid}/withdraw")->assertForbidden();
        // A new application can be started afterwards.
        $this->withToken($token)->postJson('/api/applications')->assertCreated();
    }

    // ----------------------------------------------------------- officer

    public function test_officer_actions_respect_state_machine_and_open_flags(): void
    {
        $app = $this->mismatchedApplication();
        $token = $this->tokenFor($this->assignedOfficer($app));

        // Cannot approve a case that is not under review.
        $app->update(['status' => 'draft']);
        $this->withToken($token)->postJson("/api/officer/cases/{$app->uuid}/action", ['action' => 'approve'])
            ->assertStatus(409);

        // Under review but the DOB mismatch flag is still open -> must be resolved first.
        $app->update(['status' => 'under_officer_review']);
        $this->withToken($token)->postJson("/api/officer/cases/{$app->uuid}/action", ['action' => 'approve'])
            ->assertStatus(422)->assertJsonStructure(['open_flags']);

        // Correction requests must explain what to fix.
        $this->withToken($token)->postJson("/api/officer/cases/{$app->uuid}/action", ['action' => 'request_correction'])
            ->assertStatus(422);
    }

    public function test_officer_flag_resolution_survives_revalidation(): void
    {
        $app = $this->mismatchedApplication();
        $officer = $this->assignedOfficer($app);
        $flag = ValidationResult::where('application_id', $app->id)->where('rule_code', 'MATCH_DOB_DOC')->firstOrFail();

        $this->withToken($this->tokenFor($officer))->postJson("/api/officer/cases/{$app->uuid}/action", [
            'action' => 'resolve_flag', 'validation_result_id' => $flag->id, 'comment' => 'Verified against original.',
        ])->assertOk();

        // Re-run validation (e.g. citizen autosave of an unrelated field).
        $this->withToken($this->tokenFor($app->user))->postJson("/api/applications/{$app->uuid}/validate")->assertOk();

        $after = ValidationResult::where('application_id', $app->id)->where('rule_code', 'MATCH_DOB_DOC')->firstOrFail();
        $this->assertSame('resolved', $after->status);
        $this->assertSame($officer->id, (int) $after->resolved_by);
    }

    // ------------------------------------------------------------- admin

    public function test_admin_user_management_guards(): void
    {
        $admin = $this->makeUser('admin');
        $token = $this->tokenFor($admin);

        $this->withToken($token)->patchJson("/api/admin/users/{$admin->id}/status", ['is_active' => false])->assertStatus(422);
        $this->withToken($token)->patchJson("/api/admin/users/{$admin->id}/role", ['role' => 'citizen'])->assertStatus(422);

        $citizen = $this->makeUser();
        $citizen->createToken('device');
        $this->withToken($token)->patchJson("/api/admin/users/{$citizen->id}/status", ['is_active' => false])
            ->assertOk()->assertJsonPath('user.is_active', false);
        $this->assertSame(0, $citizen->tokens()->count());

        $list = $this->withToken($token)->getJson('/api/admin/users?search=' . urlencode($citizen->email))->assertOk();
        $this->assertSame(1, $list->json('meta.total'));
    }

    public function test_csv_export_neutralises_formula_injection(): void
    {
        $app = $this->readyApplication();
        $app->profile->update(['full_name' => '=HYPERLINK("http://evil")']);
        $admin = $this->makeUser('admin');

        $csv = $this->withToken($this->tokenFor($admin))->get('/api/admin/export/csv')->assertOk()->streamedContent();
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringNotContainsString(',=HYPERLINK', $csv);
    }

    // ----------------------------------------------------------- account

    public function test_personal_data_export_and_account_deletion(): void
    {
        $user = $this->makeUser();
        $token = $this->tokenFor($user);
        $this->withToken($token)->postJson('/api/applications')->assertCreated();

        $export = $this->withToken($token)->getJson('/api/account/export')->assertOk();
        $this->assertSame($user->email, $export->json('account.email'));
        $this->assertCount(1, $export->json('applications'));

        $this->withToken($token)->deleteJson('/api/account', ['confirm' => 'DELETE', 'password' => 'wrong'])->assertStatus(422);
        $this->withToken($token)->deleteJson('/api/account', ['confirm' => 'DELETE', 'password' => 'Password#123'])->assertOk();

        $this->assertSoftDeleted('users', ['id' => $user->id]);
        $this->assertSame(0, Application::withTrashed()->where('user_id', $user->id)->count());
        $this->assertDatabaseMissing('users', ['email' => $user->email]);
    }

    // ----------------------------------------------------------- console

    public function test_create_admin_and_prune_commands(): void
    {
        $this->artisan('pensionsetu:create-admin', ['email' => 'root@example.org', '--password' => 'Sup3r$ecretPass!'])
            ->assertExitCode(0);
        $this->assertTrue(User::where('email', 'root@example.org')->firstOrFail()->hasRole('admin'));

        $this->artisan('pensionsetu:create-admin', ['email' => 'weak@example.org', '--password' => 'short'])
            ->assertExitCode(1);

        $this->artisan('pensionsetu:prune', ['--dry-run' => true])->assertExitCode(0);
    }
}
