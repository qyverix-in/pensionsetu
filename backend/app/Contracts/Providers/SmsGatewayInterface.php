<?php

namespace App\Contracts\Providers;

interface SmsGatewayInterface
{
    /**
     * Deliver a transactional SMS. Implementations must never log the raw message
     * body in production because it may contain one-time codes.
     */
    public function send(string $mobile, string $message, array $meta = []): bool;
}
