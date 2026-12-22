<?php

namespace App\Contracts\Providers;

interface CraProviderInterface
{
    public function issueDemoPran(string $applicationReference, ?string $existingPran = null): array;
}
