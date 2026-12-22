<?php

namespace App\Services\Security;

class PiiMasker
{
    public static function maskMobile(?string $mobile): ?string
    {
        if (!$mobile) return null;
        $digits = preg_replace('/\D/', '', $mobile);
        if (strlen($digits) < 4) return 'XXXX';
        return str_repeat('X', max(4, strlen($digits) - 4)) . substr($digits, -4);
    }

    public static function maskEmail(?string $email): ?string
    {
        if (!$email || !str_contains($email, '@')) return $email;
        [$local, $domain] = explode('@', $email, 2);
        $prefix = substr($local, 0, min(2, strlen($local)));
        return $prefix . str_repeat('*', max(2, strlen($local) - 2)) . '@' . $domain;
    }

    public static function maskAccount(?string $account): ?string
    {
        if (!$account) return null;
        $clean = preg_replace('/\s+/', '', $account);
        if (strlen($clean) < 4) return 'XXXX';
        return 'XXXX XXXX ' . substr($clean, -4);
    }

    public static function maskReference(?string $ref): ?string
    {
        if (!$ref) return null;
        if (str_starts_with(strtoupper($ref), 'DEMO-')) {
            return strtoupper($ref);
        }
        if (strlen($ref) <= 4) return 'XXXX';
        return str_repeat('X', strlen($ref) - 4) . substr($ref, -4);
    }

    public static function hashIdentifier(string $value): string
    {
        return hash_hmac('sha256', strtolower(trim($value)), config('app.key', 'pensionsetu-demo-key'));
    }
}
