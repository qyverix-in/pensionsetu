<?php

namespace App\Services\Providers;

use App\Contracts\Providers\PaymentGatewayInterface;
use Illuminate\Support\Str;

class MockPaymentGateway implements PaymentGatewayInterface
{
    public function charge(float $amount, string $method, string $idempotencyKey, string $scenario = 'success'): array
    {
        if (!app()->runningUnitTests()) {
            usleep(220000);
        }

        $ref = 'DEMO-PAY-' . strtoupper(substr(md5($idempotencyKey), 0, 8));

        if ($scenario === 'failure') {
            return [
                'success' => false,
                'status' => 'failed',
                'gateway_reference' => $ref,
                'failure_reason' => 'Simulated payment declined by sandbox issuer. You may retry safely without duplicate debit.',
            ];
        }

        return [
            'success' => true,
            'status' => 'success',
            'gateway_reference' => $ref,
            'amount' => $amount,
            'method' => $method,
            'paid_at' => now()->toIso8601String(),
            'transaction_hint' => strtoupper(Str::random(6)),
            'simulated' => true,
        ];
    }
}
