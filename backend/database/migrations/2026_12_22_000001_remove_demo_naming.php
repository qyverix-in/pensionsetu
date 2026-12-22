<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Production naming: PRANs are real identifiers issued by the CRA, and a finished
 * application is simply "registration_completed".
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('applications', 'demo_pran')) {
            Schema::table('applications', function ($table) {
                $table->renameColumn('demo_pran', 'pran');
            });
        }

        DB::table('applications')->where('status', 'demo_registration_completed')->update(['status' => 'registration_completed']);
        DB::table('application_status_history')->where('to_status', 'demo_registration_completed')->update(['to_status' => 'registration_completed']);
        DB::table('application_status_history')->where('from_status', 'demo_registration_completed')->update(['from_status' => 'registration_completed']);
    }

    public function down(): void
    {
        DB::table('applications')->where('status', 'registration_completed')->update(['status' => 'demo_registration_completed']);
        DB::table('application_status_history')->where('to_status', 'registration_completed')->update(['to_status' => 'demo_registration_completed']);
        DB::table('application_status_history')->where('from_status', 'registration_completed')->update(['from_status' => 'demo_registration_completed']);

        if (Schema::hasColumn('applications', 'pran')) {
            Schema::table('applications', function ($table) {
                $table->renameColumn('pran', 'demo_pran');
            });
        }
    }
};
