<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SmsSignInTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\BaselineSeeder::class);
        config([
            'pensionsetu.sms.driver' => 'qyverix',
            'pensionsetu.sms.qyverix.url' => 'https://sms.example.test/api/v1',
            'pensionsetu.sms.qyverix.key' => 'qsk_test_dummy',
        ]);
    }

    public function test_sign_in_code_goes_to_the_gateway_at_top_priority(): void
    {
        Http::fake(['sms.example.test/*' => Http::response(['success' => true, 'message_id' => 'msg_1', 'mode' => 'test', 'status' => 'queued'], 202)]);

        $this->postJson('/api/auth/otp/request', ['mobile' => '9876543210'])->assertOk();

        Http::assertSent(function (HttpRequest $r) {
            return $r->url() === 'https://sms.example.test/api/v1/sms/send'
                && $r->hasHeader('Authorization', 'Bearer qsk_test_dummy')
                && str_starts_with($r->header('Idempotency-Key')[0] ?? '', 'pensionsetu-signin-')
                && $r['to'] === '+919876543210'
                && $r['priority'] === 1
                && preg_match('/^\d{6} is your PensionSetu sign-in code\./', $r['message']) === 1
                && !str_contains(strtolower($r['message']), 'otp');
        });
    }

    public function test_gateway_failure_tells_the_citizen_to_use_another_way(): void
    {
        Http::fake(['sms.example.test/*' => Http::response(['error' => ['code' => 'daily_limit_reached', 'message' => 'limit']], 429)]);

        $this->postJson('/api/auth/otp/request', ['mobile' => '9876543210'])
            ->assertStatus(503)
            ->assertJsonPath('code', 'sms_unavailable');

        // The undelivered code cannot be used.
        $this->assertDatabaseMissing('otp_verifications', ['expires_at' => null]);
        $this->assertSame(0, \App\Models\OtpVerification::where('expires_at', '>', now())->count());
    }

    public function test_sign_in_code_option_is_hidden_when_sms_is_off_in_production(): void
    {
        $this->getJson('/api/public/config')->assertJsonPath('sms_sign_in', true);

        config(['pensionsetu.sms.driver' => 'log']);
        $this->app['env'] = 'production';
        $this->getJson('/api/public/config')->assertJsonPath('sms_sign_in', false);
    }
}
