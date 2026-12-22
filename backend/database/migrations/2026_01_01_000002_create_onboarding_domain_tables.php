<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applications', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->string('reference_number', 40)->unique();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('status', 40)->default('draft')->index();
            $table->string('kyc_route', 30)->nullable()->index();
            $table->string('language', 5)->default('en')->index();
            $table->unsignedTinyInteger('current_step')->default(1);
            $table->json('completed_steps')->nullable();
            $table->unsignedTinyInteger('readiness_score')->default(0);
            $table->json('readiness_breakdown')->nullable();
            $table->boolean('is_demo')->default(false)->index();
            $table->string('demo_scenario', 60)->nullable()->index();
            $table->boolean('assisted_mode')->default(false);
            $table->string('demo_pran', 40)->nullable()->unique();
            $table->string('idempotency_key', 100)->nullable()->unique();
            $table->unsignedInteger('version')->default(1);
            $table->boolean('esign_completed')->default(false);
            $table->timestamp('esign_at')->nullable();
            $table->timestamp('last_saved_at')->nullable();
            $table->timestamp('submitted_at')->nullable()->index();
            $table->timestamp('completed_at')->nullable()->index();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['user_id', 'status']);
        });

        Schema::create('applicant_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->unique()->constrained('applications')->cascadeOnDelete();
            $table->string('full_name', 150)->nullable();
            $table->date('dob')->nullable();
            $table->string('gender', 30)->nullable();
            $table->string('nationality', 80)->default('Indian');
            $table->string('place_of_birth', 120)->nullable();
            $table->text('mobile_encrypted')->nullable();
            $table->string('mobile_masked', 24)->nullable();
            $table->text('email_encrypted')->nullable();
            $table->string('email_masked', 120)->nullable();
            $table->string('marital_status', 40)->nullable();
            $table->string('occupation', 100)->nullable();
            $table->string('income_range', 80)->nullable();
            $table->text('pan_reference_encrypted')->nullable();
            $table->string('pan_reference_masked', 32)->nullable();
            $table->boolean('pep_declaration')->default(false);
            $table->boolean('tax_resident_india_only')->default(true);
            $table->boolean('fatca_declared')->default(false);
            $table->boolean('ckyc_consent')->default(false);
            $table->timestamps();
        });

        Schema::create('addresses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('type', 20); // permanent | correspondence
            $table->string('line1', 200)->nullable();
            $table->string('line2', 200)->nullable();
            $table->string('city', 100)->nullable();
            $table->string('district', 100)->nullable();
            $table->string('state', 100)->nullable();
            $table->string('pin_code', 10)->nullable()->index();
            $table->string('country', 80)->default('India');
            $table->boolean('same_as_permanent')->default(false);
            $table->timestamps();
            $table->unique(['application_id', 'type']);
        });

        Schema::create('identity_verifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('provider', 40)->index();
            $table->string('masked_reference', 60)->nullable();
            $table->text('reference_encrypted')->nullable();
            $table->string('status', 40)->default('pending')->index();
            $table->text('fetched_payload_encrypted')->nullable();
            $table->json('fetched_summary')->nullable();
            $table->string('error_code', 60)->nullable();
            $table->unsignedTinyInteger('attempt_count')->default(1);
            $table->timestamp('verified_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });

        Schema::create('documents', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('doc_type', 40)->index();
            $table->string('storage_disk', 30)->default('local');
            $table->string('storage_path', 255);
            $table->string('original_filename', 180);
            $table->string('mime_type', 80);
            $table->unsignedBigInteger('file_size');
            $table->string('sha256_hash', 64)->index();
            $table->unsignedInteger('width')->nullable();
            $table->unsignedInteger('height')->nullable();
            $table->unsignedTinyInteger('quality_score')->default(0);
            $table->json('quality_flags')->nullable();
            $table->boolean('is_blurry')->default(false);
            $table->boolean('is_glared')->default(false);
            $table->boolean('is_low_brightness')->default(false);
            $table->boolean('is_incomplete')->default(false);
            $table->string('status', 40)->default('uploaded')->index();
            $table->unsignedTinyInteger('version')->default(1);
            $table->foreignId('replaced_by_id')->nullable()->constrained('documents')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('document_extractions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('document_id')->constrained('documents')->cascadeOnDelete();
            $table->string('engine', 60)->default('tesseract.js-local');
            $table->text('raw_text_encrypted')->nullable();
            $table->json('extracted_fields')->nullable();
            $table->json('field_confidences')->nullable();
            $table->unsignedTinyInteger('overall_confidence')->default(0);
            $table->boolean('user_confirmed')->default(false);
            $table->timestamp('confirmed_at')->nullable();
            $table->unsignedInteger('processing_ms')->default(0);
            $table->timestamps();
        });

        Schema::create('validation_results', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('rule_code', 60)->index();
            $table->string('category', 40)->index();
            $table->string('field_path', 80);
            $table->unsignedTinyInteger('step_number')->default(1);
            $table->string('severity', 30)->index(); // passed | warning | correction_required | human_review_required
            $table->string('status', 20)->default('open')->index(); // open | resolved | waived
            $table->string('message_en', 500);
            $table->string('message_te', 500);
            $table->string('message_hi', 500);
            $table->string('suggestion_en', 500)->nullable();
            $table->string('suggestion_te', 500)->nullable();
            $table->string('suggestion_hi', 500)->nullable();
            $table->string('expected_value', 200)->nullable();
            $table->string('actual_value', 200)->nullable();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->string('resolution_note', 400)->nullable();
            $table->timestamps();
        });

        Schema::create('bank_ifsc_directory', function (Blueprint $table) {
            $table->id();
            $table->string('ifsc_code', 11)->unique();
            $table->string('bank_name', 120);
            $table->string('branch_name', 120);
            $table->string('city', 80);
            $table->string('state', 80);
            $table->boolean('is_demo')->default(true);
            $table->timestamps();
        });

        Schema::create('bank_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->unique()->constrained('applications')->cascadeOnDelete();
            $table->string('bank_name', 120)->nullable();
            $table->text('account_number_encrypted')->nullable();
            $table->string('account_masked', 40)->nullable();
            $table->string('account_holder_name', 150)->nullable();
            $table->string('ifsc_code', 15)->nullable();
            $table->string('branch_name', 120)->nullable();
            $table->string('verification_status', 40)->default('pending');
            $table->unsignedTinyInteger('name_match_score')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
        });

        Schema::create('nominees', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('full_name', 150)->nullable();
            $table->string('relationship', 60)->nullable();
            $table->date('dob')->nullable();
            $table->unsignedTinyInteger('age_at_entry')->nullable();
            $table->boolean('is_minor')->default(false);
            $table->unsignedTinyInteger('share_percentage')->default(100);
            $table->timestamps();
        });

        Schema::create('guardian_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('nominee_id')->unique()->constrained('nominees')->cascadeOnDelete();
            $table->string('full_name', 150)->nullable();
            $table->string('relationship', 60)->nullable();
            $table->date('dob')->nullable();
            $table->string('address', 300)->nullable();
            $table->text('mobile_encrypted')->nullable();
            $table->string('mobile_masked', 24)->nullable();
            $table->string('id_reference_masked', 40)->nullable();
            $table->timestamps();
        });

        Schema::create('pension_preferences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->unique()->constrained('applications')->cascadeOnDelete();
            $table->boolean('tier_i_enabled')->default(true);
            $table->boolean('tier_ii_enabled')->default(false);
            $table->string('fund_manager_code', 30)->nullable();
            $table->string('fund_manager_name', 140)->nullable();
            $table->string('investment_choice', 20)->default('auto'); // auto | active
            $table->string('lifecycle_fund', 40)->default('LC50_Moderate');
            $table->unsignedTinyInteger('equity_pct')->default(50);
            $table->unsignedTinyInteger('corp_bond_pct')->default(30);
            $table->unsignedTinyInteger('gov_bond_pct')->default(20);
            $table->unsignedTinyInteger('alt_assets_pct')->default(0);
            $table->decimal('contribution_amount', 12, 2)->default(1000.00);
            $table->string('contribution_frequency', 30)->default('monthly');
            $table->boolean('tax_residency_declared')->default(false);
            $table->boolean('illustrative_disclaimer_accepted')->default(false);
            $table->timestamps();
        });

        Schema::create('contributions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->string('tier', 20)->default('tier_1');
            $table->decimal('amount', 12, 2);
            $table->string('currency', 3)->default('INR');
            $table->string('status', 30)->default('pending')->index();
            $table->timestamps();
        });

        Schema::create('payment_transactions', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->foreignId('contribution_id')->nullable()->constrained('contributions')->nullOnDelete();
            $table->string('idempotency_key', 100)->unique();
            $table->string('gateway_reference', 80)->index();
            $table->decimal('amount', 12, 2);
            $table->string('status', 30)->default('initiated')->index();
            $table->string('payment_method', 40)->default('simulated_upi');
            $table->string('failure_reason', 255)->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_transactions');
        Schema::dropIfExists('contributions');
        Schema::dropIfExists('pension_preferences');
        Schema::dropIfExists('guardian_details');
        Schema::dropIfExists('nominees');
        Schema::dropIfExists('bank_details');
        Schema::dropIfExists('bank_ifsc_directory');
        Schema::dropIfExists('validation_results');
        Schema::dropIfExists('document_extractions');
        Schema::dropIfExists('documents');
        Schema::dropIfExists('identity_verifications');
        Schema::dropIfExists('addresses');
        Schema::dropIfExists('applicant_profiles');
        Schema::dropIfExists('applications');
    }
};
