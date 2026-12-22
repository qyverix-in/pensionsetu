<?php

namespace App\Contracts\Providers;

interface CraProviderInterface
{
    /**
     * Request a PRAN from the Central Recordkeeping Agency. Must be idempotent:
     * when $existingPran is given it is returned unchanged.
     */
    public function issuePran(string $applicationReference, ?string $existingPran = null): array;
}
