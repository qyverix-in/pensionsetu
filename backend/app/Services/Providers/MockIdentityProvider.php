<?php

namespace App\Services\Providers;

use App\Contracts\Providers\IdentityProviderInterface;

class MockIdentityProvider implements IdentityProviderInterface
{
    public function __construct(private readonly string $key) {}

    public function providerKey(): string
    {
        return $this->key;
    }

    public function verify(array $input, string $scenario = 'success'): array
    {
        // Keep simulated delay tiny in automated tests
        if (!app()->runningUnitTests()) {
            usleep(220000);
        }

        if ($scenario === 'invalid_otp') {
            return [
                'success' => false,
                'status' => 'failed',
                'error_code' => 'INVALID_OTP',
                'message' => 'Simulated OTP verification failed. Enter demo OTP 123456 or retry.',
            ];
        }

        if ($scenario === 'expired') {
            return [
                'success' => false,
                'status' => 'expired',
                'error_code' => 'VERIFICATION_EXPIRED',
                'message' => 'Simulated verification session expired. Please initiate a fresh consent request.',
            ];
        }

        if ($scenario === 'record_unavailable') {
            return [
                'success' => false,
                'status' => 'unavailable',
                'error_code' => 'RECORD_UNAVAILABLE',
                'message' => 'Simulated registry returned no matching fictional record. Try manual sample document upload.',
            ];
        }

        $isLakshmi = ($input['scenario_profile'] ?? '') === 'lakshmi' || str_contains(strtolower($input['full_name'] ?? ''), 'lakshmi');

        // Notice: Lakshmi's sample ID holds 1985-08-15 to illustrate DOB mismatch detection when she enters 1986-08-15!
        $summary = $isLakshmi
            ? [
                'full_name' => 'Lakshmi Narayanan',
                'dob' => '1985-08-15',
                'gender' => 'Female',
                'city' => 'Hyderabad',
                'district' => 'Hyderabad',
                'state' => 'Telangana',
                'pin_code' => '500033',
                'line1' => 'Flat 304, Lotus Residency, Jubilee Hills',
                'demo_id' => 'DEMO-ID-0001',
            ]
            : [
                'full_name' => $input['full_name'] ?? 'Ravi Shankar Reddy',
                'dob' => $input['dob'] ?? '1990-04-22',
                'gender' => $input['gender'] ?? 'Male',
                'city' => $input['city'] ?? 'Visakhapatnam',
                'district' => $input['district'] ?? 'Visakhapatnam',
                'state' => $input['state'] ?? 'Andhra Pradesh',
                'pin_code' => $input['pin_code'] ?? '530003',
                'line1' => $input['line1'] ?? '18-4-92, Green Park Colony',
                'demo_id' => $input['demo_ref'] ?? 'DEMO-ID-' . strtoupper(substr(md5($this->key . ($input['full_name'] ?? 'x')), 0, 4)),
            ];

        return [
            'success' => true,
            'status' => 'verified',
            'provider' => $this->key,
            'masked_reference' => 'DEMO-' . strtoupper(substr($this->key, 0, 3)) . '-' . substr(strtoupper(md5($summary['demo_id'])), 0, 4),
            'fetched_summary' => $summary,
            'verified_at' => now()->toIso8601String(),
            'expires_at' => now()->addDays(7)->toIso8601String(),
            'simulated' => true,
        ];
    }
}
