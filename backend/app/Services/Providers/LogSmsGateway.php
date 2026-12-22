<?php

namespace App\Services\Providers;

use App\Contracts\Providers\SmsGatewayInterface;
use App\Services\Security\PiiMasker;
use Illuminate\Support\Facades\Log;

/**
 * Default SMS driver: writes a masked delivery record to the application log.
 * Replace with a DLT-registered SMS provider adapter in production
 * (set PENSIONSETU_SMS_DRIVER and bind the adapter in AppServiceProvider).
 */
class LogSmsGateway implements SmsGatewayInterface
{
    public function send(string $mobile, string $message, array $meta = []): bool
    {
        $context = [
            'to' => PiiMasker::maskMobile($mobile),
            'template' => $meta['template'] ?? 'generic',
        ];
        // The OTP body is only written to the log outside production so local developers can sign in.
        if (!app()->environment('production')) {
            $context['body'] = $message;
        }
        Log::channel(config('pensionsetu.sms.log_channel', 'stack'))->info('SMS dispatched via log driver', $context);
        return true;
    }
}
