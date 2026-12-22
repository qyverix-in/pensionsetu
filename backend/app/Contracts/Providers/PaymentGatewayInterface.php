<?php

namespace App\Contracts\Providers;

interface PaymentGatewayInterface
{
    public function charge(float $amount, string $method, string $idempotencyKey, string $scenario = 'success'): array;
}
