<?php

namespace App\Contracts\Providers;

interface IdentityProviderInterface
{
    public function providerKey(): string;

    /**
     * Verify the applicant against the KYC source (Aadhaar OTP, DigiLocker, CKYC, bank KYC).
     *
     * @param  array{reference: string, full_name?: ?string, dob?: ?string, otp?: ?string}  $input
     * @return array{success: bool, status: string, masked_reference?: string, fetched_summary?: array, error_code?: string, message?: string}
     */
    public function verify(array $input): array;
}
