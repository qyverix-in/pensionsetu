<?php

namespace App\Services\Notifications;

use App\Jobs\SendStatusSms;
use App\Models\AppNotification;
use App\Models\Application;
use App\Models\User;
use App\Notifications\CitizenStatusMail;
use Illuminate\Support\Facades\Log;

class NotificationService
{
    public static function notifyCitizen(
        Application $app,
        string $type,
        string $titleEn,
        string $titleTe,
        string $titleHi,
        string $bodyEn,
        string $bodyTe,
        string $bodyHi,
        ?string $actionUrl = null,
    ): AppNotification {
        return self::notifyUser(
            $app->user_id,
            $app->id,
            $type,
            [$titleEn, $titleTe, $titleHi],
            [$bodyEn, $bodyTe, $bodyHi],
            $actionUrl ?? "/tracking/{$app->uuid}",
        );
    }

    /**
     * Create an in-app notification and, where the user has a deliverable address,
     * queue an e-mail copy. Notices that need the citizen to act also get a short SMS
     * (see StatusSms) unless they switched SMS updates off. Mail failures never break the calling workflow.
     *
     * @param  array{0:string,1:string,2:string}  $titles  en, te, hi
     * @param  array{0:string,1:string,2:string}  $bodies  en, te, hi
     */
    public static function notifyUser(
        int $userId,
        ?int $applicationId,
        string $type,
        array $titles,
        array $bodies,
        ?string $actionUrl = null,
    ): AppNotification {
        $notification = AppNotification::create([
            'user_id' => $userId,
            'application_id' => $applicationId,
            'type' => $type,
            'title_en' => $titles[0],
            'title_te' => $titles[1] ?? $titles[0],
            'title_hi' => $titles[2] ?? $titles[0],
            'body_en' => $bodies[0],
            'body_te' => $bodies[1] ?? $bodies[0],
            'body_hi' => $bodies[2] ?? $bodies[0],
            'action_url' => $actionUrl,
        ]);

        if (config('pensionsetu.notifications.email_enabled', true)) {
            $user = User::find($userId);
            if ($user && self::hasDeliverableEmail($user)) {
                try {
                    $user->notify(new CitizenStatusMail($notification));
                } catch (\Throwable $e) {
                    Log::warning('Notification e-mail could not be queued', ['notification_id' => $notification->id, 'error' => $e->getMessage()]);
                }
            }
        }

        if (config('pensionsetu.notifications.sms_enabled', true) && StatusSms::supports($type)) {
            try {
                SendStatusSms::dispatch($notification->id)->afterCommit();
            } catch (\Throwable $e) {
                Log::warning('Status SMS could not be queued', ['notification_id' => $notification->id, 'error' => $e->getMessage()]);
            }
        }

        return $notification;
    }

    public static function hasDeliverableEmail(User $user): bool
    {
        if (empty($user->email)) {
            return false;
        }
        // Placeholder domains used by OTP-only and deleted accounts.
        return !preg_match('/@([a-z0-9-]+\.)*(local|test|invalid|example)$/i', $user->email);
    }
}
