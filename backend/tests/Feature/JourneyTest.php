<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\AppNotification;
use App\Models\BankIfscDirectory;
use App\Models\OfficerAssignment;
use App\Services\Matching\NameMatcher;
use App\Support\ApplicationStatus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\BuildsApplications;
use Tests\TestCase;

class JourneyTest extends TestCase
{
    use BuildsApplications;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\BaselineSeeder::class);
    }

    public function test_name_matcher_tolerates_real_world_variations_and_never_matches_strangers(): void
    {
        $this->assertSame(NameMatcher::MATCH, NameMatcher::compare('Ramesh Kumar', 'Kumar Ramesh')['verdict']);
        $this->assertSame(NameMatcher::MATCH, NameMatcher::compare('K. Ramesh', 'Kotha Ramesh')['verdict']);
        $this->assertSame(NameMatcher::MATCH, NameMatcher::compare('Lakshmi Devi', 'Laxmi Devi')['verdict']);
        $this->assertSame(NameMatcher::MATCH, NameMatcher::compare('Smt. Anitha Reddy', 'Anitha Reddy')['verdict']);
        $this->assertSame(NameMatcher::CONFIRM, NameMatcher::compare('Rahul', 'Rahul Verma')['verdict']);
        $this->assertSame(NameMatcher::REVIEW, NameMatcher::compare('Ramesh Kumar', 'Suresh Babu')['verdict']);
    }

    public function test_name_variation_asks_for_confirmation_and_applicant_can_confirm(): void
    {
        $app = $this->readyApplication();
        $app->identityVerifications()->first()->update(['fetched_summary' => ['full_name' => 'Asha', 'dob' => '1988-04-12']]);
        $token = $this->tokenFor($app->user);

        $res = $this->withToken($token)->postJson("/api/applications/{$app->uuid}/validate")->assertOk();
        $flag = collect($res->json('application.validation_results'))->firstWhere('rule_code', 'MATCH_NAME_DOC');
        $this->assertSame('warning', $flag['severity']);
        $this->assertStringContainsString('confirm', $flag['message_en']);

        $res = $this->withToken($token)->postJson("/api/applications/{$app->uuid}/issues/{$flag['id']}/acknowledge")->assertOk();
        $after = collect($res->json('application.validation_results'))->firstWhere('rule_code', 'MATCH_NAME_DOC');
        $this->assertSame('acknowledged', $after['status']);

        // Survives re-validation (autosave) while the names are unchanged.
        $res = $this->withToken($token)->postJson("/api/applications/{$app->uuid}/validate")->assertOk();
        $this->assertSame('acknowledged', collect($res->json('application.validation_results'))->firstWhere('rule_code', 'MATCH_NAME_DOC')['status']);
    }

    public function test_correction_items_cannot_be_self_confirmed(): void
    {
        $app = $this->readyApplication(null, ['dob' => '1986-08-15', 'kyc_dob' => '1985-08-15']);
        $token = $this->tokenFor($app->user);
        $flag = $app->validationResults()->where('rule_code', 'MATCH_DOB_DOC')->first();

        $this->withToken($token)->postJson("/api/applications/{$app->uuid}/issues/{$flag->id}/acknowledge")->assertStatus(422);
    }

    public function test_existing_pran_journey_tracks_deadline_and_completes_profile(): void
    {
        $citizen = $this->makeUser('citizen', ['name' => 'Asha Verma']);
        $token = $this->tokenFor($citizen);

        $this->withToken($token)->postJson('/api/applications', ['journey_type' => 'existing_pran', 'existing_pran' => '1234'])
            ->assertStatus(422)->assertJsonValidationErrors(['existing_pran', 'pran_generated_on']);

        $res = $this->withToken($token)->postJson('/api/applications', [
            'journey_type' => 'existing_pran',
            'existing_pran' => '110012345678',
            'pran_generated_on' => now()->subDays(300)->toDateString(),
        ])->assertCreated();
        $uuid = $res->json('application.uuid');
        $this->assertSame(ApplicationStatus::PRAN_PROFILE_PENDING, $res->json('application.status'));

        $report = $this->withToken($token)->getJson("/api/applications/{$uuid}/profile-completeness")->assertOk();
        $this->assertSame('due_soon', $report->json('deadline_state'));
        $this->assertSame(65, $report->json('days_remaining'));
        $this->assertSame('XXXX XXXX 5678', $report->json('pran_masked'));
        $this->assertFalse($report->json('can_complete'));

        // Regular submission is refused for a PRAN holder.
        $this->withToken($token)->getJson("/api/applications/{$uuid}/submission-check")
            ->assertOk()->assertJsonPath('allowed', false);

        $this->withToken($token)->postJson("/api/applications/{$uuid}/profile/complete", ['declaration_accepted' => true])
            ->assertStatus(422)->assertJsonFragment(['message' => 'Some profile details are still missing.']);
    }

    public function test_officer_review_of_a_pran_holder_never_returns_to_payment(): void
    {
        $citizen = $this->makeUser('citizen', ['name' => 'Asha Verma']);
        $token = $this->tokenFor($citizen);
        $uuid = $this->withToken($token)->postJson('/api/applications', [
            'journey_type' => 'existing_pran',
            'existing_pran' => '110012345678',
            'pran_generated_on' => now()->subDays(30)->toDateString(),
        ])->assertCreated()->json('application.uuid');

        // Citizen asks an officer to check something.
        $this->withToken($token)->postJson("/api/applications/{$uuid}/request-human-review")->assertOk();
        $app = Application::where('uuid', $uuid)->first();
        $this->assertSame(ApplicationStatus::UNDER_OFFICER_REVIEW, $app->status);

        $officer = $this->makeUser('officer');
        OfficerAssignment::updateOrCreate(
            ['application_id' => $app->id, 'status' => 'active'],
            ['officer_user_id' => $officer->id, 'assigned_at' => now()],
        );
        $officerToken = $this->tokenFor($officer);

        // A correction request keeps the PRAN case editable and shows on the profile page.
        $this->withToken($officerToken)
            ->postJson("/api/officer/cases/{$uuid}/action", ['action' => 'request_correction', 'comment' => 'Use the name on your bank passbook.', 'step_number' => 3])
            ->assertOk()->assertJsonPath('application.status', ApplicationStatus::PRAN_PROFILE_PENDING);
        $this->app['auth']->forgetGuards();
        $report = $this->withToken($token)->getJson("/api/applications/{$uuid}/profile-completeness")->assertOk();
        $this->assertSame('Use the name on your bank passbook.', $report->json('officer_requests.0.message'));
        $this->assertSame(3, $report->json('officer_requests.0.step'));
        $this->assertFalse($report->json('can_complete'));

        // Citizen sends it back; the officer approves even though profile items are still open.
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->postJson("/api/applications/{$uuid}/request-human-review")->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withToken($officerToken)
            ->postJson("/api/officer/cases/{$uuid}/action", ['action' => 'approve'])
            ->assertOk()->assertJsonPath('application.status', ApplicationStatus::PRAN_PROFILE_PENDING);

        $this->assertSame('110012345678', $app->fresh()->pran);
        $this->app['auth']->forgetGuards();
        $this->assertSame([], $this->withToken($token)->getJson("/api/applications/{$uuid}/profile-completeness")->json('officer_requests'));
        $this->assertDatabaseHas('notifications', ['application_id' => $app->id, 'type' => 'officer_approved', 'action_url' => "/profile-completeness/{$uuid}"]);
    }

    public function test_profile_completes_when_every_item_is_done(): void
    {
        $app = $this->readyApplication();
        $app->update(['journey_type' => 'existing_pran', 'pran' => '110099998888', 'pran_generated_at' => now()->subDays(10), 'status' => ApplicationStatus::PRAN_PROFILE_PENDING]);
        $app->profile->update(['occupation' => 'Teacher', 'fatca_declared' => true]);
        $token = $this->tokenFor($app->user);

        $report = $this->withToken($token)->getJson("/api/applications/{$app->uuid}/profile-completeness")->assertOk();
        $this->assertSame(100, $report->json('percent'), json_encode($report->json('items')));
        $this->assertTrue($report->json('can_complete'));

        $this->withToken($token)->postJson("/api/applications/{$app->uuid}/profile/complete", ['declaration_accepted' => true])
            ->assertOk()->assertJsonPath('application.status', ApplicationStatus::COMPLETED);
        $this->assertNotNull($app->fresh()->profile_completed_at);
    }

    public function test_tatkal_generates_pran_on_bank_kyc_then_profile_is_pending(): void
    {
        $app = $this->readyApplication();
        $app->identityVerifications()->update(['provider' => 'bank_kyc']);
        $app->update(['journey_type' => 'tatkal', 'kyc_route' => 'bank_kyc', 'status' => ApplicationStatus::DRAFT]);
        $token = $this->tokenFor($app->user);

        $this->withToken($token)->getJson("/api/applications/{$app->uuid}/tatkal")->assertOk()->assertJsonPath('allowed', true);

        // Tatkal never goes through regular submission.
        $this->withToken($token)->withHeader('Idempotency-Key', 'tatkal-regular-1')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())->assertStatus(422);

        $res = $this->withToken($token)->postJson("/api/applications/{$app->uuid}/tatkal/activate", [
            'payment_method' => 'upi', 'amount' => 500, 'declaration_accepted' => true,
        ])->assertOk();

        $this->assertSame(ApplicationStatus::PRAN_PROFILE_PENDING, $res->json('application.status'));
        $this->assertNotEmpty($res->json('application.pran'));
        $this->assertNotNull($res->json('application.pran_generated_at'));

        // Notifications never carry the full PRAN.
        $note = AppNotification::where('user_id', $app->user_id)->where('type', 'tatkal_pran_generated')->firstOrFail();
        $this->assertStringNotContainsString($res->json('application.pran'), $note->message_en ?? $note->body_en ?? json_encode($note->toArray()));

        // Idempotent.
        $this->withToken($token)->postJson("/api/applications/{$app->uuid}/tatkal/activate", [
            'payment_method' => 'upi', 'declaration_accepted' => true,
        ])->assertOk()->assertJsonPath('deduplicated', true);
    }

    public function test_tatkal_lists_what_is_missing(): void
    {
        $citizen = $this->makeUser('citizen');
        $token = $this->tokenFor($citizen);
        $uuid = $this->withToken($token)->postJson('/api/applications', ['journey_type' => 'tatkal'])->assertCreated()->json('application.uuid');

        $this->assertSame('bank_kyc', Application::where('uuid', $uuid)->value('kyc_route'));
        $codes = collect($this->withToken($token)->getJson("/api/applications/{$uuid}/tatkal")->json('blockers'))->pluck('code');
        $this->assertTrue($codes->contains('BANK_KYC_MISSING'));
        $this->assertTrue($codes->contains('BANK_ACCOUNT_MISSING'));
    }

    public function test_reminder_consent_and_scheduled_reminders(): void
    {
        $app = $this->readyApplication();
        $app->update(['journey_type' => 'tatkal', 'pran' => '110077776666', 'pran_generated_at' => now()->subDays(365 - 30), 'status' => ApplicationStatus::PRAN_PROFILE_PENDING]);
        $token = $this->tokenFor($app->user);

        $this->artisan('pensionsetu:profile-reminders')->expectsOutput('Profile reminders sent: 0')->assertExitCode(0);

        $this->withToken($token)->patchJson("/api/applications/{$app->uuid}/reminders", ['consent' => true])->assertOk();
        $this->artisan('pensionsetu:profile-reminders')->expectsOutput('Profile reminders sent: 1')->assertExitCode(0);
        // Not twice in a row.
        $this->artisan('pensionsetu:profile-reminders')->expectsOutput('Profile reminders sent: 0')->assertExitCode(0);

        $this->assertDatabaseHas('consents', ['application_id' => $app->id, 'purpose' => 'profile_reminders', 'granted' => true]);
    }

    public function test_ifsc_falls_back_to_remote_directory_and_caches_it(): void
    {
        config(['pensionsetu.ifsc.remote_lookup' => true]);
        Http::fake([
            'ifsc.razorpay.com/HDFC0000123' => Http::response(['BANK' => 'HDFC Bank', 'BRANCH' => 'Ameerpet', 'CITY' => 'Hyderabad', 'STATE' => 'Telangana']),
            'ifsc.razorpay.com/*' => Http::response('Not Found', 404),
        ]);

        $this->getJson('/api/public/ifsc/HDFC0000123')->assertOk()->assertJsonPath('bank.bank_name', 'HDFC Bank');
        $this->assertDatabaseHas('bank_ifsc_directory', ['ifsc_code' => 'HDFC0000123']);
        $this->getJson('/api/public/ifsc/ABCD0000000')->assertNotFound();
        $this->getJson('/api/public/ifsc/not-an-ifsc')->assertNotFound();

        Http::assertSentCount(2);
        $this->assertSame(1, BankIfscDirectory::count());
    }

    public function test_public_config_exposes_simulated_services_for_labelling(): void
    {
        $this->getJson('/api/public/config')->assertOk()
            ->assertJsonPath('profile_completion_days', 365)
            ->assertJsonFragment(['simulated_providers' => ['identity', 'bank', 'payment', 'cra']]);
    }
}
