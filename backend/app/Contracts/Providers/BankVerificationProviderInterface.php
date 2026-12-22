<?php

namespace App\Contracts\Providers;

interface BankVerificationProviderInterface
{
    public function verifyAccount(string $accountNumber, string $ifsc, string $holderName, string $applicantName, string $scenario = 'success'): array;
}
