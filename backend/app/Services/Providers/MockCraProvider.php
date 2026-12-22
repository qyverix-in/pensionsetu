<?php

namespace App\Services\Providers;

use App\Contracts\Providers\CraProviderInterface;

/**
 * Local-development CRA: generates a placeholder PRAN-format identifier (12 digits, prefixed
 * with 9999 so it can never collide with a real CRA-issued PRAN).
 * Refused in production unless PENSIONSETU_ALLOW_SIMULATED_PROVIDERS=true.
 */
class MockCraProvider implements CraProviderInterface
{
    public function issuePran(string $applicationReference, ?string $existingPran = null): array
    {
        if ($existingPran) {
            return ['pran' => $existingPran, 'issued' => false];
        }

        $digits = substr(preg_replace('/\D/', '', (string) hexdec(substr(hash('sha256', $applicationReference), 0, 12))), 0, 8);

        return [
            'pran' => '9999' . str_pad($digits, 8, '0', STR_PAD_LEFT),
            'issued' => true,
            'simulated' => true,
        ];
    }
}
