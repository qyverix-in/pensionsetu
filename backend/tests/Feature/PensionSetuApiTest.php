<?php

namespace Tests\Feature;

use App\Contracts\Providers\PaymentGatewayInterface;
use App\Contracts\Providers\SmsGatewayInterface;
use App\Models\EvaluationRun;
use App\Models\OfficerAssignment;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\BuildsApplications;
use Tests\TestCase;

class PensionSetuApiTest extends TestCase
{
    use BuildsApplications, RefreshDatabase;

    /** @var array<int, array{mobile: string, message: string}> */
    private array $sentSms = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);

        $sent = &$this->sentSms;
        $this->app->instance(SmsGatewayInterface::class, new class($sent) implements SmsGatewayInterface {
            public function __construct(private array &$sent) {}

            public function send(string $mobile, string $message, array $meta = []): bool
            {
                $this->sent[] = ['mobile' => $mobile, 'message' => $message];

                return true;
            }
        });
    }

    public function test_public_config_exposes_no_sandbox_settings(): void
    {
        $cfg = $this->getJson('/api/public/config')->assertOk();
        $cfg->assertJsonPath('app_name', 'PensionSetu')
            ->assertJsonMissingPath('demo_mode_enabled')
            ->assertJsonPath('fund_managers.0.code', 'SBI');

        $this->getJson('/api/demo/session')->assertNotFound();
        $this->postJson('/api/demo/session', ['role' => 'citizen'])->assertNotFound();
    }

    public function test_evaluation_benchmark_is_admin_only(): void
    {
        $this->getJson('/api/public/evaluation/latest')->assertNotFound();

        $citizen = $this->tokenFor($this->makeUser('citizen'));
        $this->withToken($citizen)->getJson('/api/admin/evaluation/latest')->assertForbidden();

        $admin = $this->tokenFor($this->makeUser('admin'));
        $this->withToken($admin)->getJson('/api/admin/evaluation/latest')
            ->assertOk()
            ->assertJsonPath('run.total_cases', 24)
            ->assertJsonPath('run.baseline_metrics.problems_detected', 4)
            ->assertJsonPath('run.pensionsetu_metrics.problems_detected', 14)
            ->assertJsonPath('run.pensionsetu_metrics.fp', 0);
    }

    public function test_register_login_otp_and_logout_all(): void
    {
        $reg = $this->postJson('/api/auth/register', [
            'name' => 'Sita Devi',
            'email' => 'sita@example.org',
            'mobile' => '9876501234',
            'password' => 'StrongPass#123',
            'password_confirmation' => 'StrongPass#123',
            'preferred_language' => 'hi',
            'device_name' => 'phpunit',
        ])->assertCreated();

        $token = $reg->json('token');
        $this->withToken($token)->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.role', 'citizen');

        $this->postJson('/api/auth/login', [
            'email' => 'sita@example.org',
            'password' => 'WrongPassword',
        ])->assertUnauthorized();

        $otpReq = $this->postJson('/api/auth/otp/request', [
            'mobile' => '9876501234',
            'purpose' => 'login',
        ])->assertOk();
        $otpReq->assertJsonMissingPath('demo_otp_preview');

        $this->assertCount(1, $this->sentSms);
        $this->assertSame('9876501234', $this->sentSms[0]['mobile']);
        preg_match('/\b(\d{6})\b/', $this->sentSms[0]['message'], $m);
        $this->assertNotSame('123456', $m[1], 'OTPs must be random.');

        $this->postJson('/api/auth/otp/verify', [
            'mobile' => '9876501234',
            'code' => $m[1] === '000000' ? '111111' : '000000',
            'purpose' => 'login',
        ])->assertStatus(422);

        $this->postJson('/api/auth/otp/verify', [
            'mobile' => '9876501234',
            'code' => $m[1],
            'purpose' => 'login',
        ])->assertOk();

        $this->withToken($token)->postJson('/api/auth/logout-all')->assertOk();
    }

    public function test_dob_mismatch_fix_submit_idempotency_and_pdf(): void
    {
        $app = $this->readyApplication(null, ['dob' => '1986-08-15', 'kyc_dob' => '1985-08-15']);
        $token = $this->tokenFor($app->user);

        $show = $this->withToken($token)->getJson("/api/applications/{$app->uuid}")->assertOk();
        $dobFlag = collect($show->json('application.validation_results'))->firstWhere('rule_code', 'MATCH_DOB_DOC');
        $this->assertSame('correction_required', $dobFlag['severity']);
        // The message names both dates so the applicant knows exactly what to fix.
        $this->assertStringContainsString('15/08/1986', $dobFlag['message_en']);
        $this->assertStringContainsString('15/08/1985', $dobFlag['message_en']);
        $this->assertStringContainsString('15/08/1985', $dobFlag['message_te']);

        // Blocked while the mismatch is open.
        $this->withToken($token)->withHeader('Idempotency-Key', 'pay-blocked-1')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())
            ->assertStatus(422)
            ->assertJsonFragment(['code' => 'MATCH_DOB_DOC']);

        $fixed = $this->withToken($token)->withHeader('Idempotency-Key', 'test-fix-dob-1')
            ->putJson("/api/applications/{$app->uuid}/step", [
                'step' => 3,
                'mark_complete' => true,
                'profile' => ['dob' => '1985-08-15'],
            ])->assertOk();

        $this->withToken($token)->withHeader('Idempotency-Key', 'test-fix-dob-1')
            ->putJson("/api/applications/{$app->uuid}/step", ['step' => 3, 'profile' => ['dob' => '1985-08-15']])
            ->assertOk()->assertJson(['deduplicated' => true]);

        $this->assertSame('passed', collect($fixed->json('application.validation_results'))->firstWhere('rule_code', 'MATCH_DOB_DOC')['severity']);

        // Declined payment leaves the application payable.
        $realGateway = $this->app->make(PaymentGatewayInterface::class);
        $this->app->instance(PaymentGatewayInterface::class, new class implements PaymentGatewayInterface {
            public function charge(float $amount, string $method, string $idempotencyKey): array
            {
                return ['success' => false, 'status' => 'failed', 'gateway_reference' => 'DECLINED-1', 'error_code' => 'DECLINED', 'message' => 'Card declined'];
            }
        });
        $this->withToken($token)->withHeader('Idempotency-Key', 'pay-fail-1')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())
            ->assertStatus(402);

        $this->app->instance(PaymentGatewayInterface::class, $realGateway);
        $paid = $this->withToken($token)->withHeader('Idempotency-Key', 'pay-ok-1')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())
            ->assertOk()
            ->assertJsonPath('application.status', 'registration_completed');

        $pran = $paid->json('application.pran');
        $this->assertMatchesRegularExpression('/^\d{12}$/', $pran);

        $this->withToken($token)->withHeader('Idempotency-Key', 'pay-ok-2')
            ->postJson("/api/applications/{$app->uuid}/submit", $this->payload())
            ->assertOk()->assertJson(['deduplicated' => true]);

        $pdf = $this->withToken($token)->get("/api/applications/{$app->uuid}/acknowledgement")->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $pdf->headers->get('Content-Type'));
    }

    public function test_ownership_rbac_and_officer_assignment_isolation(): void
    {
        $app = $this->readyApplication();
        $officer = $this->makeUser('officer');
        OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'status' => 'active',
            'assigned_at' => now(),
        ]);

        $other = $this->tokenFor($this->makeUser('citizen'));
        $this->withToken($other)->getJson("/api/applications/{$app->uuid}")->assertForbidden();
        $this->withToken($other)->getJson('/api/admin/analytics')->assertForbidden();
        $this->withToken($other)->getJson('/api/officer/cases')->assertForbidden();

        $unassigned = $this->tokenFor($this->makeUser('officer'));
        $this->withToken($unassigned)->getJson("/api/officer/cases/{$app->uuid}")->assertForbidden();

        $assigned = $this->tokenFor($officer);
        $this->withToken($assigned)->postJson("/api/officer/cases/{$app->uuid}/action", [
            'action' => 'request_correction',
            'comment' => 'Please upload a clearer signature.',
        ])->assertOk()->assertJsonPath('application.status', 'correction_required');

        $this->assertDatabaseHas('notifications', [
            'application_id' => $app->id,
            'type' => 'officer_correction',
        ]);
    }

    public function test_officer_approval_hands_back_to_payment_without_issuing_pran(): void
    {
        $app = $this->readyApplication();
        $app->update(['status' => 'under_officer_review']);
        $officer = $this->makeUser('officer');
        OfficerAssignment::create([
            'application_id' => $app->id,
            'officer_user_id' => $officer->id,
            'status' => 'active',
            'assigned_at' => now(),
        ]);

        $this->withToken($this->tokenFor($officer))
            ->postJson("/api/officer/cases/{$app->uuid}/action", ['action' => 'approve'])
            ->assertOk()
            ->assertJsonPath('application.status', 'ready_to_submit');

        $this->assertNull($app->fresh()->pran);
        $this->assertDatabaseHas('notifications', ['application_id' => $app->id, 'type' => 'officer_approved']);
    }

    public function test_document_upload_private_storage_and_admin_analytics(): void
    {
        Storage::fake('local');
        $app = $this->readyApplication();
        $token = $this->tokenFor($app->user);

        $upload = $this->withToken($token)->postJson("/api/applications/{$app->uuid}/documents", [
            'doc_type' => 'photo',
            'file' => UploadedFile::fake()->image('photo.png', 600, 800),
            'quality_score' => 92,
        ])->assertCreated();

        $this->withToken($token)->get("/api/documents/{$upload->json('document.uuid')}/content")->assertOk();

        $admin = $this->tokenFor($this->makeUser('admin'));
        $this->withToken($admin)->getJson('/api/admin/analytics')
            ->assertOk()
            ->assertJsonPath('kpis.total_applications', 1);

        $before = EvaluationRun::count();
        $this->withToken($admin)->postJson('/api/admin/evaluation/run')
            ->assertOk()
            ->assertJsonPath('run.pensionsetu_metrics.problems_detected', 14);
        $this->assertSame($before + 1, EvaluationRun::count());
    }

    public function test_identity_verification_requires_a_real_reference(): void
    {
        $app = $this->readyApplication();
        $token = $this->tokenFor($app->user);

        $this->withToken($token)->postJson("/api/applications/{$app->uuid}/verify-identity", [
            'provider' => 'aadhaar_otp',
            'consent_granted' => true,
            'reference' => 'DEMO-ID-0001',
        ])->assertStatus(422)->assertJsonValidationErrors('reference');

        $this->withToken($token)->postJson("/api/applications/{$app->uuid}/verify-identity", [
            'provider' => 'aadhaar_otp',
            'consent_granted' => true,
            'reference' => '2345 6789 0123',
        ])->assertOk()
            ->assertJsonPath('verification.masked_reference', 'XXXXXXXX0123')
            ->assertJsonPath('result.fetched_summary.full_name', 'Asha Verma');
    }

    public function test_simulated_providers_are_refused_in_production(): void
    {
        $this->app['env'] = 'production';
        config(['pensionsetu.providers.allow_simulated_in_production' => false]);

        try {
            $this->app->make(PaymentGatewayInterface::class);
            $this->fail('Mock payment gateway must not resolve in production.');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('simulated', $e->getMessage());
        }

        config(['pensionsetu.providers.allow_simulated_in_production' => true]);
        $this->assertInstanceOf(PaymentGatewayInterface::class, $this->app->make(PaymentGatewayInterface::class));
    }
}
