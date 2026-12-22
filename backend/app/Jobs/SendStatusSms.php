<?php

namespace App\Jobs;

use App\Contracts\Providers\SmsGatewayInterface;
use App\Models\AppNotification;
use App\Services\Notifications\StatusSms;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

/**
 * Sends the short SMS copy of one notification, off the request path. The gateway
 * Idempotency-Key is tied to the notification, so a retried job never sends twice.
 */
class SendStatusSms implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public array $backoff = [60, 300];

    public function __construct(public readonly int $notificationId) {}

    public function handle(SmsGatewayInterface $sms): void
    {
        $notification = AppNotification::with('user')->find($this->notificationId);
        $user = $notification?->user;
        if (!$notification || !$user || !$user->is_active || !$user->sms_updates || empty($user->mobile_encrypted)) {
            return;
        }
        // Staff accounts get their work in the portal, not by SMS.
        if ($user->roleSlug() !== 'citizen') {
            return;
        }

        $text = StatusSms::compose($notification, $user);
        if (!$text) {
            return;
        }

        $sent = $sms->send($user->mobile_encrypted, $text['message'], [
            'template' => 'status_' . $notification->type,
            'priority' => $text['priority'],
            'idempotency_key' => 'pensionsetu-update-' . $notification->id,
        ]);

        if (!$sent) {
            // The in-app notice and e-mail already exist; an SMS that cannot be sent is not retried
            // forever. Log only the notification id, never the number.
            Log::info('Status SMS not sent', ['notification_id' => $notification->id, 'type' => $notification->type]);
        }
    }
}
