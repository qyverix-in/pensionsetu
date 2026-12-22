<?php

namespace App\Contracts\Providers;

interface IdentityProviderInterface
{
    public function providerKey(): string;
    public function verify(array $input, string $scenario = 'success'): array;
}
