<?php

namespace App\Services\Banking;

use App\Models\BankIfscDirectory;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Imports the IFSC directory from a CSV (e.g. the RBI / NPCI bank-branch master export).
 * Header names are matched case-insensitively; required columns: IFSC, BANK, BRANCH.
 * Optional: CITY (or CITY1 / CENTRE / DISTRICT), STATE.
 */
class IfscImporter
{
    private const ALIASES = [
        'ifsc_code' => ['ifsc', 'ifsc_code', 'ifsc code'],
        'bank_name' => ['bank', 'bank_name', 'bank name'],
        'branch_name' => ['branch', 'branch_name', 'branch name'],
        'city' => ['city', 'city1', 'centre', 'center', 'district'],
        'state' => ['state'],
    ];

    /**
     * @return array{imported: int, skipped: int}
     */
    public function import(string $path): array
    {
        $handle = @fopen($path, 'r');
        if (!$handle) {
            throw new RuntimeException('Unable to open IFSC file.');
        }

        $header = fgetcsv($handle);
        if (!$header) {
            throw new RuntimeException('IFSC file is empty.');
        }
        $header = array_map(fn ($h) => strtolower(trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $h))), $header);

        $map = [];
        foreach (self::ALIASES as $field => $aliases) {
            foreach ($aliases as $alias) {
                $idx = array_search($alias, $header, true);
                if ($idx !== false) {
                    $map[$field] = $idx;
                    break;
                }
            }
        }
        foreach (['ifsc_code', 'bank_name', 'branch_name'] as $required) {
            if (!isset($map[$required])) {
                fclose($handle);
                throw new RuntimeException("IFSC file is missing the required '{$required}' column.");
            }
        }

        $imported = 0;
        $skipped = 0;
        $batch = [];
        $now = now();

        $flush = function () use (&$batch) {
            if ($batch) {
                BankIfscDirectory::upsert($batch, ['ifsc_code'], ['bank_name', 'branch_name', 'city', 'state', 'is_demo', 'updated_at']);
                $batch = [];
            }
        };

        DB::transaction(function () use ($handle, $map, &$batch, &$imported, &$skipped, $now, $flush) {
            while (($row = fgetcsv($handle)) !== false) {
                $ifsc = strtoupper(trim((string) ($row[$map['ifsc_code']] ?? '')));
                if (!preg_match('/^[A-Z]{4}0[A-Z0-9]{6}$/', $ifsc)) {
                    $skipped++;
                    continue;
                }
                $batch[] = [
                    'ifsc_code' => $ifsc,
                    'bank_name' => mb_substr(trim((string) $row[$map['bank_name']]), 0, 120),
                    'branch_name' => mb_substr(trim((string) $row[$map['branch_name']]), 0, 120),
                    'city' => isset($map['city']) ? mb_substr(trim((string) ($row[$map['city']] ?? '')), 0, 80) : '',
                    'state' => isset($map['state']) ? mb_substr(trim((string) ($row[$map['state']] ?? '')), 0, 80) : '',
                    'is_demo' => false,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
                $imported++;
                if (count($batch) >= 500) {
                    $flush();
                }
            }
            $flush();
        });

        fclose($handle);

        return ['imported' => $imported, 'skipped' => $skipped];
    }
}
