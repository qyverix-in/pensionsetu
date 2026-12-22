<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('pensionsetu:health', function () {
    try {
        DB::connection()->getPdo();
        $this->info('PensionSetu backend healthy (DB connected).');
        return 0;
    } catch (Throwable $e) {
        $this->error('Database unreachable: ' . $e->getMessage());
        return 1;
    }
})->purpose('Check database connectivity for container health checks.');
