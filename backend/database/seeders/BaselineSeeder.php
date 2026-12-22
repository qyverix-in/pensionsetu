<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * Production-safe seeder: reference data only, never user accounts.
 * Run on every deploy: php artisan db:seed --class=Database\\Seeders\\BaselineSeeder --force
 */
class BaselineSeeder extends Seeder
{
    public function run(): void
    {
        $seeder = new DatabaseSeeder();
        $seeder->setContainer($this->container);
        if ($this->command) {
            $seeder->setCommand($this->command);
        }
        $seeder->seedBaseline();
    }
}
