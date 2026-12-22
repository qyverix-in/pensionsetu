<?php

namespace App\Services\Notifications;

use App\Models\AppNotification;
use App\Models\Application;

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
        return AppNotification::create([
            'user_id' => $app->user_id,
            'application_id' => $app->id,
            'type' => $type,
            'title_en' => $titleEn,
            'title_te' => $titleTe,
            'title_hi' => $titleHi,
            'body_en' => $bodyEn,
            'body_te' => $bodyTe,
            'body_hi' => $bodyHi,
            'action_url' => $actionUrl ?? "/tracking/{$app->uuid}",
        ]);
    }
}
