<?php

namespace App\Services\Providers;

use App\Contracts\Providers\SmsGatewayInterface;
use App\Services\Security\PiiMasker;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Sends SMS through the Qyverix SMS Gateway (https://sms.qyverix.in/api/v1).
 *
 * The gateway queues the message (HTTP 202) and delivers it through its modem worker, so this
 * call is quick. Sign-in codes go out at the highest priority. The message body is never logged.
 * Returns false when the gateway refuses or cannot be reached, so the caller can tell the
 * citizen to use another way to sign in instead of waiting for a code that will not come.
 */
class QyverixSmsGateway implements SmsGatewayInterface
{
    public function send(string $mobile, string $message, array $meta = []): bool
    {
        $url = rtrim((string) config('pensionsetu.sms.qyverix.url'), '/');
        $key = (string) config('pensionsetu.sms.qyverix.key');
        $masked = PiiMasker::maskMobile($mobile);
        $template = (string) ($meta['template'] ?? 'generic');

        if ($url === '' || $key === '') {
            Log::error('SMS gateway is not configured (SMS_GATEWAY_URL / SMS_GATEWAY_KEY).', ['to' => $masked]);
            return false;
        }

        $request = Http::withToken($key)
            ->acceptJson()
            ->timeout((int) config('pensionsetu.sms.qyverix.timeout', 8));
        if (!empty($meta['idempotency_key'])) {
            $request = $request->withHeaders(['Idempotency-Key' => (string) $meta['idempotency_key']]);
        }

        try {
            $response = $request->post($url . '/sms/send', [
                'to' => '+91' . $mobile,
                'message' => $message,
                'priority' => (int) ($meta['priority'] ?? 1),
                'reference' => $template,
                'metadata' => ['product' => 'pensionsetu', 'template' => $template],
            ]);
        } catch (Throwable $e) {
            Log::warning('SMS gateway unreachable.', ['to' => $masked, 'template' => $template, 'error' => class_basename($e)]);
            return false;
        }

        if ($response->successful()) {
            Log::info('SMS queued at gateway.', [
                'to' => $masked,
                'template' => $template,
                'message_id' => $response->json('message_id'),
                'mode' => $response->json('mode'),
            ]);
            return true;
        }

        Log::warning('SMS gateway refused the message.', [
            'to' => $masked,
            'template' => $template,
            'status' => $response->status(),
            'code' => $response->json('error.code'),
            'reason' => $response->json('error.message'),
        ]);
        return false;
    }
}
