<?php

namespace App\Services\Security;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;

class AuditLogger
{
    private const REDACTED_KEYS = [
        'password', 'password_confirmation', 'otp', 'code', 'token',
        'account_number', 'raw_text', 'mobile', 'email', 'pan', 'reference',
        'fetched_payload', 'authorization', 'cookie',
    ];

    public static function log(
        string $action,
        ?User $actor = null,
        ?string $entityType = null,
        string|int|null $entityId = null,
        array $metadata = [],
        ?Request $request = null,
    ): void {
        $req = $request ?? (app()->runningInConsole() ? null : request());
        AuditLog::create([
            'user_id' => $actor?->id,
            'actor_role' => $actor?->roleSlug(),
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId !== null ? (string) $entityId : null,
            'metadata' => self::redact($metadata),
            'ip_address' => $req?->ip(),
            'user_agent' => $req ? substr((string) $req->userAgent(), 0, 250) : null,
            'created_at' => now(),
        ]);
    }

    public static function redact(array $data): array
    {
        $clean = [];
        foreach ($data as $key => $val) {
            $k = strtolower((string) $key);
            $isSensitive = false;
            foreach (self::REDACTED_KEYS as $bad) {
                if (str_contains($k, $bad)) {
                    $isSensitive = true;
                    break;
                }
            }
            if ($isSensitive) {
                $clean[$key] = '[REDACTED]';
            } elseif (is_array($val)) {
                $clean[$key] = self::redact($val);
            } else {
                $clean[$key] = $val;
            }
        }
        return $clean;
    }
}
