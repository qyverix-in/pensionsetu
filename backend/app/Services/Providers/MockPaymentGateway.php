<?php

namespace App\Services\Providers;

use App\Contracts\Providers\PaymentGatewayInterface;

/**
 * Local-development payment gateway: always succeeds without moving money.
 * Refused in production unless PENSIONSETU_ALLOW_SIMULATED_PROVIDERS=true.
 */
class MockPaymentGateway implements PaymentGatewayInterface
{
    public function charge(float $amount, string $method, string $idempotencyKey): array
    {
        return [
            'success' => true,
            'status' => 'success',
            'gateway_reference' => 'LOCAL-PAY-' . strtoupper(substr(hash('sha256', $idempotencyKey), 0, 10)),
            'amount' => $amount,
            'method' => $method,
            'paid_at' => now()->toIso8601String(),
            'simulated' => true,
        ];
    }
}
