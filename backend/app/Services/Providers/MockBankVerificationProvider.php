<?php

namespace App\Services\Providers;

use App\Contracts\Providers\BankVerificationProviderInterface;
use App\Models\BankIfscDirectory;
use App\Services\Security\PiiMasker;

class MockBankVerificationProvider implements BankVerificationProviderInterface
{
    public function verifyAccount(string $accountNumber, string $ifsc, string $holderName, string $applicantName, string $scenario = 'success'): array
    {
        if (!app()->runningUnitTests()) {
            usleep(180000);
        }

        $upperIfsc = strtoupper(trim($ifsc));
        $directory = BankIfscDirectory::where('ifsc_code', $upperIfsc)->first();

        if (!$directory) {
            return [
                'success' => false,
                'status' => 'invalid_ifsc',
                'error_code' => 'IFSC_NOT_FOUND',
                'message' => 'IFSC not found in demo bank directory. Try DEMO0001024, DEMO0002048, or DEMO0003096.',
            ];
        }

        if ($scenario === 'record_unavailable') {
            return [
                'success' => false,
                'status' => 'unavailable',
                'error_code' => 'BANK_TIMEOUT',
                'message' => 'Simulated bank verification timed out. Please retry shortly.',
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
        $na = self::normalize($a);
        $nb = self::normalize($b);
        if ($na === '' || $nb === '') return 0;
        if ($na === $nb) return 100;
        similar_text($na, $nb, $percent);
        return (int) round($percent);
    }

    private static function normalize(string $s): string
    {
        $s = strtolower(trim($s));
        $s = preg_replace('/\b(mr|mrs|ms|shri|smt|dr)\b\.?/', '', $s);
        $s = preg_replace('/[^a-z0-9\s]/', ' ', $s);
        return trim(preg_replace('/\s+/', ' ', $s));
    }
}
