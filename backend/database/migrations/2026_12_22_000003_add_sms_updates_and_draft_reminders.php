<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * SMS status updates and unfinished-form reminders.
 *
 *  users.sms_updates                 the person wants short SMS alerts about their application
 *                                    (on by default; switched off in Settings)
 *  applications.draft_reminders_sent nudges sent since the citizen last worked on the form
 *                                    (reset to 0 when they come back)
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('sms_updates')->default(true)->after('accessibility_settings');
        });
        Schema::table('applications', function (Blueprint $table) {
            $table->unsignedTinyInteger('draft_reminders_sent')->default(0)->after('last_reminder_at');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('sms_updates');
        });
        Schema::table('applications', function (Blueprint $table) {
            $table->dropColumn('draft_reminders_sent');
        });
    }
};
