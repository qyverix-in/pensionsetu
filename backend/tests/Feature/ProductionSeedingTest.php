<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\BankIfscDirectory;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\BaselineSeeder;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductionSeedingTest extends TestCase
{
    use RefreshDatabase;

    public function test_seed_creates_reference_data_without_accounts(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertEqualsCanonicalizing(['citizen', 'officer', 'admin'], Role::pluck('slug')->all());
        $this->assertSame(0, User::count(), 'Seeding must never create user accounts.');
        $this->assertSame(0, Application::count());
        $this->assertSame(0, BankIfscDirectory::count(), 'No fictional banks are seeded.');

        // Registration works because the citizen role exists.
        $this->postJson('/api/auth/register', [
            'name' => 'Real Person', 'email' => 'real@example.org', 'mobile' => '9876512345',
            'password' => 'StrongPass123', 'password_confirmation' => 'StrongPass123',
        ])->assertCreated();
    }

    public function test_baseline_seeder_is_idempotent(): void
    {
        $this->seed(BaselineSeeder::class);
        $this->seed(BaselineSeeder::class);
        $this->assertSame(3, Role::count());
    }

    public function test_ifsc_import_command_loads_csv_and_skips_invalid_rows(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'ifsc');
        file_put_contents($path, "\xEF\xBB\xBFBANK,IFSC,BRANCH,CITY1,STATE\nState Bank of India,SBIN0000001,Main Branch,Mumbai,Maharashtra\nBad Row,NOTANIFSC,X,Y,Z\nHDFC Bank,hdfc0000002,Fort,Mumbai,Maharashtra\n");

        $this->artisan('pensionsetu:import-ifsc', ['path' => $path])->assertExitCode(0);
        // Re-import is an upsert, not a duplicate.
        $this->artisan('pensionsetu:import-ifsc', ['path' => $path])->assertExitCode(0);
        unlink($path);

        $this->assertSame(2, BankIfscDirectory::count());
        $this->assertSame('HDFC Bank', BankIfscDirectory::where('ifsc_code', 'HDFC0000002')->value('bank_name'));
    }

    public function test_purge_demo_data_requires_force(): void
    {
        $this->seed(BaselineSeeder::class);
        $sandbox = User::create([
            'name' => 'Old Sandbox', 'email' => 'lakshmi.demo@pensionsetu.local', 'password' => 'x',
            'role_id' => Role::where('slug', 'citizen')->value('id'), 'is_demo' => true,
        ]);
        $real = User::create([
            'name' => 'Real', 'email' => 'real@example.org', 'password' => 'x',
            'role_id' => Role::where('slug', 'citizen')->value('id'),
        ]);

        $this->artisan('pensionsetu:purge-demo-data')->assertExitCode(0);
        $this->assertNotNull(User::find($sandbox->id));

        $this->artisan('pensionsetu:purge-demo-data', ['--force' => true])->assertExitCode(0);
        $this->assertNull(User::withTrashed()->find($sandbox->id));
        $this->assertNotNull(User::find($real->id));
    }
}
