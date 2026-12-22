<?php

namespace App\Services\Banking;

use App\Models\BankIfscDirectory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Resolves an IFSC to its bank and branch.
 *
 * 1. the local directory (filled by `php artisan pensionsetu:import-ifsc` from the RBI master);
 * 2. if not found and enabled, the public Razorpay IFSC API (open data, no key). Only the
 *    IFSC code is sent — never any applicant data. Hits are stored locally, so each code is
 *    fetched once. Misses are cached briefly so typos cannot hammer the remote service.
 */
class IfscResolver
{
    public const PATTERN = '/^[A-Z]{4}0[A-Z0-9]{6}$/';

    public function find(string $code): ?BankIfscDirectory
    {
        $code = strtoupper(trim($code));
        if (!preg_match(self::PATTERN, $code)) {
            return null;
        }

        $local = BankIfscDirectory::where('ifsc_code', $code)->first();
        if ($local || !config('pensionsetu.ifsc.remote_lookup')) {
            return $local;
        }

        if (Cache::has("ifsc-miss:{$code}")) {
            return null;
        }

        try {
            $res = Http::timeout(4)->acceptJson()->get(rtrim((string) config('pensionsetu.ifsc.remote_url'), '/') . '/' . $code);
        } catch (\Throwable $e) {
            Log::warning('IFSC remote lookup failed', ['error' => $e->getMessage()]);
            return null;
        }

        if (!$res->ok() || !is_array($res->json()) || empty($res->json('BANK'))) {
            Cache::put("ifsc-miss:{$code}", true, now()->addHour());
            return null;
        }

        return BankIfscDirectory::updateOrCreate(
            ['ifsc_code' => $code],
            [
                'bank_name' => mb_substr((string) $res->json('BANK'), 0, 120),
                'branch_name' => mb_substr((string) ($res->json('BRANCH') ?? ''), 0, 120),
                'city' => mb_substr((string) ($res->json('CITY') ?? $res->json('DISTRICT') ?? ''), 0, 100),
                'state' => mb_substr((string) ($res->json('STATE') ?? ''), 0, 100),
                'is_demo' => false,
            ]
        );
    }
}
