<?php

namespace App\Services\Providers;

use App\Contracts\Providers\IdentityProviderInterface;
use App\Services\Security\PiiMasker;

/**
 * Local-development identity provider. It does NOT contact UIDAI / DigiLocker / CKYC:
 * it accepts any well-formed reference and echoes the applicant's own entered details.
 * Refused in production unless PENSIONSETU_ALLOW_SIMULATED_PROVIDERS=true.
 */
class MockIdentityProvider implements IdentityProviderInterface
{
    public function __construct(private readonly string $key = 'manual_upload') {}

    public function providerKey(): string
    {
        return $this->key;
    }

    public function verify(array $input): array
    {
        $reference = (string) ($input['reference'] ?? '');

        return [
            'success' => true,
            'status' => 'verified',
            'provider' => $this->key,
            'masked_reference' => PiiMasker::maskReference($reference),
            'fetched_summary' => array_filter([
                'full_name' => $input['full_name'] ?? null,
                'dob' => $input['dob'] ?? null,
            ]),
            'verified_at' => now()->toIso8601String(),
            'expires_at' => now()->addDays(7)->toIso8601String(),
            'simulated' => true,
        ];
    }
}
