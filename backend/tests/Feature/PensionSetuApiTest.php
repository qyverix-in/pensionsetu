<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\EvaluationRun;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PensionSetuApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('pensionsetu.demo_mode', true);
        $this->seed(DatabaseSeeder::class);
    }

    public function test_public_config_and_live_evaluation_benchmark(): void
    {
        $cfg = $this->getJson('/api/public/config')->assertOk();
        $cfg->assertJson(['app_name' => 'PensionSetu', 'demo_mode_enabled' => true]);

        $eval = $this->getJson('/api/public/evaluation/latest')->assertOk();
        $eval->assertJsonPath('run.total_cases', 24)
            ->assertJsonPath('run.baseline_metrics.problems_detected', 4)
            ->assertJsonPath('run.baseline_metrics.tn', 8)
            ->assertJsonPath('run.baseline_metrics.fp', 0)
            ->assertJsonPath('run.pensionsetu_metrics.problems_detected', 14)
            ->assertJsonPath('run.pensionsetu_metrics.tn', 8)
            ->assertJsonPath('run.pensionsetu_metrics.fp', 0);
    }

    public function test_demo_endpoint_blocked_when_demo_mode_disabled(): void
    {
        Config::set('pensionsetu.demo_mode', false);
        $this->postJson('/api/demo/session', ['role' => 'citizen'])->assertStatus(403);
    }

    public function test_register_login_otp_and_logout_all(): void
    {
        $reg = $this->postJson('/api/auth/register', [
            'name' => 'Sita Devi',
            'email' => 'sita@example.test',
            'mobile' => '9876501234',
            'password' => 'StrongPass#123',
            'password_confirmation' => 'StrongPass#123',
            'preferred_language' => 'hi',
        ])->assertCreated();

        $token = $reg->json('token');
        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.role', 'citizen');

        $this->postJson('/api/auth/login', [
            'email' => 'sita@example.test',
            'password' => 'WrongPassword',
        ])->assertUnauthorized();

        $otpReq = $this->postJson('/api/auth/otp/request', [
            'mobile' => '9876501234',
            'purpose' => 'login',
        ])->assertOk();

        $this->postJson('/api/auth/otp/verify', [
            'mobile' => '9876501234',
            'code' => $otpReq->json('demo_otp_preview'),
            'purpose' => 'login',
        ])->assertOk();

        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/auth/logout-all')
            ->assertOk();
    }

    public function test_lakshmi_dob_mismatch_fix_submit_idempotency_and_pdf(): void
    {
        $demo = $this->postJson('/api/demo/session', ['role' => 'citizen'])->assertOk();
        $token = $demo->json('token');

        $lakshmi = Application::where('reference_number', 'PS-DEMO-LAKSHMI')->firstOrFail();

        $show = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson("/api/applications/{$lakshmi->uuid}")
            ->assertOk();

        $dobFlag = collect($show->json('application.validation_results'))
            ->firstWhere('rule_code', 'MATCH_DOB_DOC');
        $this->assertNotNull($dobFlag);
        $this->assertEquals('correction_required', $dobFlag['severity']);
        $this->assertStringContainsString('మీ పుట్టిన సంవత్సరం సరిపోలడం లేదు', $dobFlag['message_te']);

        // Correct DOB to match specimen (1985-08-15) with idempotent checkpoint key
        $fixed = $this->withHeader('Authorization', "Bearer {$token}")
            ->withHeader('Idempotency-Key', 'test-fix-dob-1')
            ->putJson("/api/applications/{$lakshmi->uuid}/step", [
                'step' => 3,
                'mark_complete' => true,
                'profile' => ['dob' => '1985-08-15'],
            ])->assertOk();

        // Duplicate idempotency replay is deduplicated cleanly
        $this->withHeader('Authorization', "Bearer {$token}")
            ->withHeader('Idempotency-Key', 'test-fix-dob-1')
            ->putJson("/api/applications/{$lakshmi->uuid}/step", [
                'step' => 3,
                'profile' => ['dob' => '1985-08-15'],
            ])->assertOk()->assertJson(['deduplicated' => true]);

        $newDobFlag = collect($fixed->json('application.validation_results'))
            ->firstWhere('rule_code', 'MATCH_DOB_DOC');
        $this->assertEquals('passed', $newDobFlag['severity']);

        // Submit simulated failure then success + duplicate prevention
        $this->withHeader('Authorization', "Bearer {$token}")
            ->withHeader('Idempotency-Key', 'pay-fail-1')
            ->postJson("/api/applications/{$lakshmi->uuid}/submit", [
                'payment_method' => 'simulated_upi',
                'scenario' => 'failure',
                'esign_accepted' => true,
            ])->assertStatus(402);

        $paid = $this->withHeader('Authorization', "Bearer {$token}")
            ->withHeader('Idempotency-Key', 'pay-ok-1')
            ->postJson("/api/applications/{$lakshmi->uuid}/submit", [
                'payment_method' => 'simulated_upi',
                'scenario' => 'success',
                'esign_accepted' => true,
            ])->assertOk();

        $pran = $paid->json('application.demo_pran');
        $this->assertStringStartsWith('DEMO-PRAN-', $pran);

        // Second submission returns existing record idempotently without creating duplicate payment!
        $this->withHeader('Authorization', "Bearer {$token}")
            ->withHeader('Idempotency-Key', 'pay-ok-2')
            ->postJson("/api/applications/{$lakshmi->uuid}/submit", [
                'payment_method' => 'simulated_upi',
                'scenario' => 'success',
                'esign_accepted' => true,
            ])->assertOk()->assertJson(['deduplicated' => true]);

        // Acknowledgement PDF generation works
        $pdf = $this->withHeader('Authorization', "Bearer {$token}")
            ->get("/api/applications/{$lakshmi->uuid}/acknowledgement")
            ->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $pdf->headers->get('Content-Type'));
    }

    public function test_ownership_rbac_and_officer_assignment_isolation(): void
    {
        $lakshmi = Application::where('reference_number', 'PS-DEMO-LAKSHMI')->firstOrFail();

        // Another citizen cannot view Lakshmi's application
        $otherRole = Role::where('slug', 'citizen')->firstOrFail();
        $otherCitizen = User::create([
            'name' => 'Other Citizen',
            'email' => 'other@example.test',
            'password' => 'Password#123',
            'role_id' => $otherRole->id,
        ]);
        $otherToken = $otherCitizen->createToken('test')->plainTextToken;

        $this->withHeader('Authorization', "Bearer {$otherToken}")
            ->getJson("/api/applications/{$lakshmi->uuid}")
            ->assertForbidden();

        // Citizen cannot hit admin or officer portals
        $this->withHeader('Authorization', "Bearer {$otherToken}")
            ->getJson('/api/admin/analytics')
            ->assertForbidden();
        $this->withHeader('Authorization', "Bearer {$otherToken}")
            ->getJson('/api/officer/cases')
            ->assertForbidden();

        // Unassigned officer cannot inspect Lakshmi's case
        $this->app['auth']->forgetGuards();
        $unassignedOfficer = User::where('email', 'officer2.synth@pensionsetu.local')->firstOrFail();
        $unassignedToken = $unassignedOfficer->createToken('test')->plainTextToken;
        $this->withHeader('Authorization', "Bearer {$unassignedToken}")
            ->getJson("/api/officer/cases/{$lakshmi->uuid}")
            ->assertForbidden();

        // Assigned demo officer CAN review Lakshmi and approve demo verification -> citizen notified!
        $this->app['auth']->forgetGuards();
        $demoOfficer = $this->postJson('/api/demo/session', ['role' => 'officer'])->assertOk()->json('token');
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$demoOfficer}")
            ->postJson("/api/officer/cases/{$lakshmi->uuid}/action", [
                'action' => 'request_correction',
                'comment' => 'Confirm birth year 1985 against specimen ID.',
            ])->assertOk()
            ->assertJsonPath('application.status', 'correction_required');

        $this->assertDatabaseHas('notifications', [
            'application_id' => $lakshmi->id,
            'type' => 'officer_correction',
        ]);
    }

    public function test_document_upload_private_storage_and_admin_analytics(): void
    {
        Storage::fake('local');
        $demo = $this->postJson('/api/demo/session', ['role' => 'citizen'])->assertOk()->json('token');
        $app = Application::where('reference_number', 'PS-DEMO-LAKSHMI')->firstOrFail();

        $file = UploadedFile::fake()->image('specimen.png', 1000, 620);
        $upload = $this->withHeader('Authorization', "Bearer {$demo}")
            ->postJson("/api/applications/{$app->uuid}/documents", [
                'doc_type' => 'identity_proof',
                'file' => $file,
                'quality_score' => 92,
            ])->assertCreated();

        $docUuid = $upload->json('document.uuid');
        $this->withHeader('Authorization', "Bearer {$demo}")
            ->get("/api/documents/{$docUuid}/content")
            ->assertOk();

        // Admin analytics & live re-run evaluation
        $this->app['auth']->forgetGuards();
        $admin = $this->postJson('/api/demo/session', ['role' => 'admin'])->assertOk()->json('token');
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$admin}")
            ->getJson('/api/admin/analytics')
            ->assertOk()
            ->assertJsonPath('kpis.total_applications', 104);

        $beforeCount = EvaluationRun::count();
        $this->withHeader('Authorization', "Bearer {$admin}")
            ->postJson('/api/admin/evaluation/run')
            ->assertOk()
            ->assertJsonPath('run.pensionsetu_metrics.problems_detected', 14);
        $this->assertEquals($beforeCount + 1, EvaluationRun::count());
    }
}
