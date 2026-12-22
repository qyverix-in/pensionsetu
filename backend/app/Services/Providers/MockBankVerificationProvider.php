<?php

namespace App\Services\Providers;

use App\Contracts\Providers\BankVerificationProviderInterface;
use App\Models\BankIfscDirectory;
use App\Services\Security\PiiMasker;

class MockBankVerificationProvider implements BankVerificationProviderInterface
{
    public function verifyAccount(string $accountNumber, string $ifsc, string $holderName, string $applicantName): array
    {
        // Local-development bank check: validates IFSC against the imported directory and
        // compares names; it does not perform a real penny-drop.
        $upperIfsc = strtoupper(trim($ifsc));
        $directory = app(\App\Services\Banking\IfscResolver::class)->find($upperIfsc);

        if (!$directory) {
            return [
                'success' => false,
                'status' => 'invalid_ifsc',
                'error_code' => 'IFSC_NOT_FOUND',
                'message' => 'IFSC code not found. Check the code printed on your cheque book or passbook.',
            ];
        }

        $matchPct = self::nameSimilarityPercent($holderName, $applicantName);

        return [
            'success' => true,
            'status' => $matchPct >= 75 ? 'verified' : 'name_mismatch',
            'bank_name' => $directory->bank_name,
            'branch_name' => $directory->branch_name,
            'account_masked' => PiiMasker::maskAccount($accountNumber),
            'name_match_score' => $matchPct,
            'verified_at' => now()->toIso8601String(),
            'simulated' => true,
        ];
    }

    public static function nameSimilarityPercent(string $a, string $b): int
    {
        return \App\Services\Matching\NameMatcher::score($a, $b);
    }
}
