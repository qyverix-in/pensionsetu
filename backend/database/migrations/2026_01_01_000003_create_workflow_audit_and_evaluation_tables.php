<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('application_id')->nullable()->constrained('applications')->cascadeOnDelete();
            $table->string('purpose', 80)->index();
            $table->string('consent_version', 20)->default('2026.1');
            $table->boolean('granted')->default(true);
            $table->string('ip_address', 45)->nullable();
            $table->json('details')->nullable();
            $table->timestamp('granted_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('application_status_history', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('from_status', 40)->nullable();
            $table->string('to_status', 40)->index();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_role', 30)->nullable();
            $table->string('reason', 200)->nullable();
            $table->text('comment')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('officer_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->foreignId('officer_user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('assigned_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('priority', 20)->default('normal')->index();
            $table->string('status', 20)->default('active')->index();
            $table->timestamp('assigned_at')->useCurrent();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['officer_user_id', 'status']);
        });

        Schema::create('review_comments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('visibility', 20)->default('citizen'); // internal | citizen
            $table->string('section', 60)->nullable();
            $table->text('comment');
            $table->timestamps();
        });

        Schema::create('correction_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->foreignId('officer_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('field_path', 80)->nullable();
            $table->unsignedTinyInteger('step_number')->nullable();
            $table->string('reason_code', 60)->nullable();
            $table->text('message');
            $table->string('status', 20)->default('open')->index(); // open | addressed | verified
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });

        Schema::create('notifications', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('application_id')->nullable()->constrained('applications')->cascadeOnDelete();
            $table->string('type', 40)->index();
            $table->string('title_en', 180);
            $table->string('title_te', 180);
            $table->string('title_hi', 180);
            $table->string('body_en', 500);
            $table->string('body_te', 500);
            $table->string('body_hi', 500);
            $table->string('action_url', 200)->nullable();
            $table->timestamp('read_at')->nullable()->index();
            $table->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_role', 30)->nullable();
            $table->string('action', 80)->index();
            $table->string('entity_type', 60)->nullable()->index();
            $table->string('entity_id', 60)->nullable();
            $table->json('metadata')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 255)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });

        Schema::create('application_checkpoints', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->unsignedTinyInteger('step_number');
            $table->unsignedInteger('client_revision')->default(1);
            $table->string('idempotency_key', 100)->nullable()->unique();
            $table->json('summary')->nullable();
            $table->timestamp('saved_at')->useCurrent();
            $table->timestamps();
        });

        Schema::create('evaluation_cases', function (Blueprint $table) {
            $table->id();
            $table->string('case_code', 30)->unique();
            $table->string('category', 60)->index();
            $table->string('title', 160);
            $table->text('description');
            $table->json('input_payload');
            $table->json('simulated_ocr_payload');
            $table->boolean('expected_has_issue')->index();
            $table->string('expected_issue_type', 60)->nullable();
            $table->boolean('is_known_limitation')->default(false);
            $table->timestamps();
        });

        Schema::create('evaluation_runs', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('run_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('dataset_version', 40);
            $table->unsignedInteger('total_cases');
            $table->json('baseline_metrics');
            $table->json('pensionsetu_metrics');
            $table->text('notes')->nullable();
            $table->timestamp('ran_at')->useCurrent();
            $table->timestamps();
        });

        Schema::create('evaluation_results', function (Blueprint $table) {
            $table->id();
            $table->foreignId('evaluation_run_id')->constrained('evaluation_runs')->cascadeOnDelete();
            $table->foreignId('evaluation_case_id')->constrained('evaluation_cases')->cascadeOnDelete();
            $table->string('engine_name', 30)->index(); // baseline | pensionsetu
            $table->boolean('predicted_has_issue');
            $table->json('triggered_rules')->nullable();
            $table->string('outcome', 5); // tp | fp | tn | fn
            $table->text('explanation')->nullable();
            $table->timestamps();
        });

        Schema::create('system_settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 80)->unique();
            $table->json('value');
            $table->string('description', 255)->nullable();
            $table->boolean('is_public')->default(false);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('system_settings');
        Schema::dropIfExists('evaluation_results');
        Schema::dropIfExists('evaluation_runs');
        Schema::dropIfExists('evaluation_cases');
        Schema::dropIfExists('application_checkpoints');
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('notifications');
        Schema::dropIfExists('correction_requests');
        Schema::dropIfExists('review_comments');
        Schema::dropIfExists('officer_assignments');
        Schema::dropIfExists('application_status_history');
        Schema::dropIfExists('consents');
    }
};
