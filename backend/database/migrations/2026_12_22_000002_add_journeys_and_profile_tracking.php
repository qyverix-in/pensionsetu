<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Registration journeys and post-PRAN profile tracking.
 *
 *  journey_type        regular        full guided registration, PRAN at the end
 *                      tatkal         instant PRAN on existing bank KYC; profile completed afterwards
 *                      existing_pran  citizen already has a PRAN with an incomplete profile
 *  pran_generated_at   start of the one-year window to complete the profile (Tatkal / existing PRAN)
 *  profile_completed_at  all outstanding profile requirements were submitted
 *  reminder_consent    citizen agreed to profile-completion reminders
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applications', function (Blueprint $table) {
            $table->string('journey_type', 20)->default('regular')->after('kyc_route')->index();
            $table->timestamp('pran_generated_at')->nullable()->after('pran');
            $table->timestamp('profile_completed_at')->nullable()->after('pran_generated_at');
            $table->boolean('reminder_consent')->default(false)->after('profile_completed_at');
            $table->timestamp('last_reminder_at')->nullable()->after('reminder_consent');
        });

        Schema::table('validation_results', function (Blueprint $table) {
            // When the applicant confirmed a "please confirm" item themselves (e.g. both name
            // spellings are theirs). Officer resolutions keep using resolved_by.
            $table->timestamp('acknowledged_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('applications', function (Blueprint $table) {
            $table->dropIndex(['journey_type']);
            $table->dropColumn(['journey_type', 'pran_generated_at', 'profile_completed_at', 'reminder_consent', 'last_reminder_at']);
        });
        Schema::table('validation_results', function (Blueprint $table) {
            $table->dropColumn('acknowledged_at');
        });
    }
};
