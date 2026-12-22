<?php

namespace App\Notifications;

use App\Models\AppNotification;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Queued e-mail copy of an in-app notification, in the user's preferred language.
 */
class CitizenStatusMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(private readonly AppNotification $notification) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $lang = in_array($notifiable->preferred_language ?? 'en', ['en', 'te', 'hi'], true)
            ? $notifiable->preferred_language
            : 'en';
        $title = $this->notification->{"title_{$lang}"} ?: $this->notification->title_en;
        $body = $this->notification->{"body_{$lang}"} ?: $this->notification->body_en;
        $url = rtrim((string) config('pensionsetu.frontend_url'), '/') . ($this->notification->action_url ?: '/dashboard');

        return (new MailMessage())
            ->subject('PensionSetu: ' . $title)
            ->greeting($title)
            ->line($body)
            ->action('Open PensionSetu', $url)
            ->line('You are receiving this because you have an onboarding application on PensionSetu.');
    }
}
