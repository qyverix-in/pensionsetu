<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\AppNotification;
use App\Models\OfficerAssignment;
use App\Models\User;
use App\Services\Notifications\StatusSms;
use App\Services\Security\PiiMasker;
use App\Support\ApplicationStatus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\BuildsApplications;
use Tests\TestCase;

class StatusSmsTest extends TestCase
{
    use BuildsApplications;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\BaselineSeeder::class);
        config([
            'pensionsetu.frontend_url' => 'https://pensionsetu.qyverix.in',
            'pensionsetu.sms.driver' => 'qyverix',
            'pensionsetu.sms.qyverix.url' => 'https://sms.example.test/api/v1',
            'pensionsetu.sms.qyverix.key' => 'qsk_test_dummy',
        ]);
        Http::fake(['sms.example.test/*' => Http::response(['success' => true, 'message_id' => 'msg_1', 'mode' => 'test', 'status' => 'queued'], 202)]);
    }

    private function citizenWithMobile(string $mobile = '9876543210', array $attrs = []): User
    {
        return $this->makeUser('citizen', array_merge([
            'name' => 'Asha Verma',
            'mobile_hash' => PiiMasker::hashIdentifier($mobile),
            'mobile_encrypted' => $mobile,
            'mobile_masked' => PiiMasker::maskMobile($mobile),
        ], $attrs));
    }

    /** @return array<int, array<string, mixed>> bodies sent to the gateway */
    private function sentSms(): array
    {
        return collect(Http::recorded())
            ->map(fn ($pair) => $pair[0])
            ->filter(fn (HttpRequest $r) => str_ends_with($r->url(), '/sms/send'))
            ->map(fn (HttpRequest $r) => $r->data() + ['_key' => $r->header('Idempotency-Key')[0] ?? null])
            ->values()->all();
    }

    private function officerActs(Application $app, string $action, string $comment = ''): void
    {
        $officer = $this->makeUser('officer');
        OfficerAssignment::updateOrCreate(
            ['application_id' => $app->id, 'status' => 'active'],
            ['officer_user_id' => $officer->id, 'assigned_at' => now()],
        );
        $app->update(['status' => ApplicationStatus::UNDER_OFFICER_REVIEW]);
        $this->withToken($this->tokenFor($officer))
            ->postJson("/api/officer/cases/{$app->uuid}/action", ['action' => $action, 'comment' => $comment, 'step_number' => 3])
            ->assertOk();
    }

    public function test_officer_correction_sends_a_short_sms_without_the_comment(): void
    {
        $app = $this->readyApplication($this->citizenWithMobile());
        $this->officerActs($app, 'request_correction', 'Your father name Ramesh Verma does not match');

        $sms = $this->sentSms();
        $this->assertCount(1, $sms);
        $this->assertSame('+919876543210', $sms[0]['to']);
        $this->assertSame(5, $sms[0]['priority']);
        $this->assertSame('status_officer_correction', $sms[0]['reference']);
        $this->assertStringStartsWith('pensionsetu-update-', $sms[0]['_key']);
        $this->assertStringContainsString('asked you to change something', $sms[0]['message']);
        $this->assertStringEndsWith('https://pensionsetu.qyverix.in', $sms[0]['message']);
        // Nothing the officer typed, and no identifiers, leave PensionSetu by SMS.
        $this->assertStringNotContainsString('Ramesh', $sms[0]['message']);
        $this->assertStringNotContainsString($app->reference_number, $sms[0]['message']);
        $this->assertStringNotContainsString($app->uuid, $sms[0]['message']);
    }

    public function test_sms_follows_the_citizens_language(): void
    {
        $app = $this->readyApplication($this->citizenWithMobile('9876543211', ['preferred_language' => 'te']));
        $this->officerActs($app, 'approve');

        $sms = $this->sentSms();
        $this->assertCount(1, $sms);
        $this->assertStringContainsString('అధికారి మీ NPS దరఖాస్తును తనిఖీ చేశారు', $sms[0]['message']);
    }

    public function test_citizen_can_switch_sms_updates_off(): void
    {
        $citizen = $this->citizenWithMobile();
        $token = $this->tokenFor($citizen);
        $this->withToken($token)->getJson('/api/auth/me')->assertJsonPath('user.sms_updates', true);
        $this->withToken($token)->patchJson('/api/auth/preferences', ['sms_updates' => false])
            ->assertOk()->assertJsonPath('user.sms_updates', false);
        $this->assertDatabaseHas('audit_logs', ['action' => 'sms_updates_disabled']);

        $app = $this->readyApplication($citizen->fresh());
        $this->officerActs($app, 'request_correction', 'Please check your date of birth.');

        $this->assertSame([], $this->sentSms());
        // The in-app notice is still there.
        $this->assertDatabaseHas('notifications', ['application_id' => $app->id, 'type' => 'officer_correction']);
    }

    public function test_staff_and_people_without_a_mobile_get_no_sms(): void
    {
        $app = $this->readyApplication($this->makeUser('citizen'));
        $this->officerActs($app, 'approve');
        $this->assertSame([], $this->sentSms());
    }

    public function test_every_text_fits_one_english_sms_or_two_unicode_parts(): void
    {
        $user = new User(['preferred_language' => 'en']);
        foreach (StatusSms::types() as $type) {
            foreach (['en' => 160, 'te' => 134, 'hi' => 134] as $lang => $limit) {
                $user->preferred_language = $lang;
                $text = StatusSms::compose(new AppNotification(['type' => $type]), $user)['message'];
                $this->assertLessThanOrEqual($limit, mb_strlen($text), "{$type}/{$lang} is " . mb_strlen($text) . ' characters');
                if ($lang === 'en') {
                    // Plain GSM characters only, so it is not sent as a longer Unicode SMS.
                    $this->assertMatchesRegularExpression('/^[A-Za-z0-9 .,:;\/\-()?!]+$/', $text, "{$type} has a non-GSM character");
                }
            }
        }
    }

    public function test_unfinished_forms_get_two_reminders_then_stop(): void
    {
        $citizen = $this->citizenWithMobile();
        $app = Application::create([
            'user_id' => $citizen->id,
            'status' => ApplicationStatus::DRAFT,
            'language' => 'en',
            'current_step' => 3,
            'completed_steps' => [1, 2],
            'last_saved_at' => now()->subDays(2),
        ]);

        $this->artisan('pensionsetu:draft-reminders')->assertExitCode(0);
        $this->assertSame([], $this->sentSms(), 'too early');

        $this->travel(1)->days();
        $this->artisan('pensionsetu:draft-reminders');
        $this->artisan('pensionsetu:draft-reminders'); // same day: not twice
        $this->assertCount(1, $this->sentSms());
        $this->assertSame(8, $this->sentSms()[0]['priority']);
        $this->assertStringContainsString('saved but not finished', $this->sentSms()[0]['message']);
        $this->assertSame(1, $app->fresh()->draft_reminders_sent);
        $this->assertDatabaseHas('notifications', ['application_id' => $app->id, 'type' => 'draft_reminder', 'action_url' => "/onboarding/{$app->uuid}"]);

        $this->travel(4)->days(); // 7 idle days
        $this->artisan('pensionsetu:draft-reminders');
        $this->assertCount(2, $this->sentSms());

        $this->travel(5)->days();
        $this->artisan('pensionsetu:draft-reminders');
        $this->assertCount(2, $this->sentSms(), 'only two nudges');

        // They come back and stop again: the count starts over.
        $app->update(['last_saved_at' => now()]);
        $this->travel(3)->days();
        $this->artisan('pensionsetu:draft-reminders');
        $this->assertCount(3, $this->sentSms());
    }

    public function test_long_abandoned_and_finished_forms_are_left_alone(): void
    {
        $citizen = $this->citizenWithMobile();
        Application::create(['user_id' => $citizen->id, 'status' => ApplicationStatus::DRAFT, 'language' => 'en', 'last_saved_at' => now()->subDays(40)]);
        Application::create(['user_id' => $citizen->id, 'status' => ApplicationStatus::COMPLETED, 'language' => 'en', 'last_saved_at' => now()->subDays(3)]);

        $this->artisan('pensionsetu:draft-reminders');
        $this->assertSame([], $this->sentSms());
    }

    public function test_admin_adds_an_officer_who_then_signs_in_with_a_code(): void
    {
        $admin = $this->makeUser('admin');
        $this->withToken($this->tokenFor($admin))->postJson('/api/admin/staff', [
            'name' => 'Ravi Kumar',
            'email' => 'Ravi.Officer@Example.org',
            'mobile' => '9123456780',
            'role' => 'officer',
        ])->assertCreated()
            ->assertJsonPath('user.role', 'officer')
            ->assertJsonPath('user.email', 'ravi.officer@example.org')
            ->assertJsonPath('welcome_sms_sent', true);

        $welcome = $this->sentSms()[0];
        $this->assertSame('+919123456780', $welcome['to']);
        $this->assertStringContainsString('added as a verification officer', $welcome['message']);
        $this->assertStringContainsString('https://pensionsetu.qyverix.in/login', $welcome['message']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'staff_created']);

        // Found by an exact mobile number even though it is stored encrypted.
        $this->app['auth']->forgetGuards();
        $this->withToken($this->tokenFor($admin))->getJson('/api/admin/users?search=91234%2056780')
            ->assertOk()->assertJsonCount(1, 'users')->assertJsonPath('users.0.email', 'ravi.officer@example.org');

        // Same e-mail or mobile again is refused with a pointer to the role switch.
        $this->app['auth']->forgetGuards();
        $this->withToken($this->tokenFor($admin))->postJson('/api/admin/staff', [
            'name' => 'Someone Else', 'email' => 'other@example.org', 'mobile' => '9123456780', 'role' => 'officer',
        ])->assertStatus(422)->assertJsonValidationErrors('mobile');

        // The officer signs in with an SMS code.
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/auth/otp/request', ['mobile' => '9123456780'])->assertOk();
        $all = $this->sentSms();
        preg_match('/^(\d{6}) is your PensionSetu sign-in code/', end($all)['message'] ?? '', $m);
        $this->assertNotEmpty($m[1] ?? null);
        $this->postJson('/api/auth/otp/verify', ['mobile' => '9123456780', 'code' => $m[1]])
            ->assertOk()->assertJsonPath('user.role', 'officer');
    }

    public function test_only_admins_can_add_staff(): void
    {
        $officer = $this->makeUser('officer');
        $this->withToken($this->tokenFor($officer))->postJson('/api/admin/staff', [
            'name' => 'Ravi Kumar', 'email' => 'ravi@example.org', 'mobile' => '9123456780', 'role' => 'admin',
        ])->assertForbidden();
        $this->assertSame([], $this->sentSms());
    }

    public function test_create_admin_command_can_set_up_sign_in_by_code(): void
    {
        $this->artisan('pensionsetu:create-admin', [
            'email' => 'owner@example.org', '--name' => 'Site Owner', '--mobile' => '9000011111', '--code-only' => true,
        ])->assertExitCode(0);

        $admin = User::where('email', 'owner@example.org')->first();
        $this->assertSame('admin', $admin->roleSlug());
        $this->assertSame(PiiMasker::hashIdentifier('9000011111'), $admin->mobile_hash);

        $this->artisan('pensionsetu:create-admin', ['email' => 'x@example.org', '--code-only' => true])->assertExitCode(1);
    }
}
