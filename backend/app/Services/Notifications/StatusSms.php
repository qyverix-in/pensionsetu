<?php

namespace App\Services\Notifications;

use App\Models\AppNotification;
use App\Models\User;

/**
 * Short SMS versions of the in-app notifications that need the citizen to act.
 *
 * Texts are fixed: they never carry the officer's free-text comment, names, PRAN or
 * reference numbers, so nothing personal sits in the SMS inbox or the gateway's log.
 * English stays within one 160-character SMS; Telugu and Hindi within two Unicode parts.
 */
class StatusSms
{
    /** type => [priority, en, te, hi]; {url} is replaced with the site address. */
    private const TEXTS = [
        'officer_correction' => [5,
            'PensionSetu: an officer has asked you to change something in your NPS application. Sign in to see what is needed: {url}',
            'PensionSetu: మీ NPS దరఖాస్తులో అధికారి ఒక మార్పు కోరారు. చూడటానికి సైన్ ఇన్ చేయండి: {url}',
            'PensionSetu: अधिकारी ने आपके NPS आवेदन में बदलाव माँगा है। देखने के लिए साइन इन करें: {url}',
        ],
        'clarification' => [5,
            'PensionSetu: an officer has a question about your NPS application. Sign in to reply: {url}',
            'PensionSetu: మీ NPS దరఖాస్తుపై అధికారికి ఒక ప్రశ్న ఉంది. జవాబు ఇవ్వడానికి సైన్ ఇన్ చేయండి: {url}',
            'PensionSetu: अधिकारी का आपके NPS आवेदन पर एक प्रश्न है। जवाब देने के लिए साइन इन करें: {url}',
        ],
        'officer_approved' => [5,
            'PensionSetu: an officer has checked your NPS application. Sign in for the next step: {url}',
            'PensionSetu: అధికారి మీ NPS దరఖాస్తును తనిఖీ చేశారు. తదుపరి దశ కోసం సైన్ ఇన్ చేయండి: {url}',
            'PensionSetu: अधिकारी ने आपका NPS आवेदन जाँच लिया है। अगले चरण के लिए साइन इन करें: {url}',
        ],
        'tatkal_pran_generated' => [5,
            'PensionSetu: your PRAN is ready. Sign in to finish your remaining profile details: {url}',
            'PensionSetu: మీ PRAN సిద్ధంగా ఉంది. మిగిలిన వివరాలు పూర్తి చేయడానికి సైన్ ఇన్ చేయండి: {url}',
            'PensionSetu: आपका PRAN तैयार है। बाकी विवरण पूरे करने के लिए साइन इन करें: {url}',
        ],
        'registration_completed' => [5,
            'PensionSetu: your NPS registration is complete. Your PRAN is in your account: {url}',
            'PensionSetu: మీ NPS నమోదు పూర్తయింది. మీ PRAN మీ ఖాతాలో ఉంది: {url}',
            'PensionSetu: आपका NPS पंजीकरण पूरा हुआ। आपका PRAN आपके खाते में है: {url}',
        ],
        'profile_reminder' => [8,
            'PensionSetu: some NPS profile details are still pending. Please complete them before your deadline: {url}',
            'PensionSetu: కొన్ని NPS ప్రొఫైల్ వివరాలు ఇంకా మిగిలి ఉన్నాయి. గడువులోపు పూర్తి చేయండి: {url}',
            'PensionSetu: कुछ NPS प्रोफ़ाइल विवरण अभी बाकी हैं। समय-सीमा से पहले पूरा करें: {url}',
        ],
        'draft_reminder' => [8,
            'PensionSetu: your NPS form is saved but not finished. Continue where you left off: {url}',
            'PensionSetu: మీ NPS ఫారం సేవ్ అయింది, కానీ పూర్తి కాలేదు. ఆపిన చోట నుంచి కొనసాగించండి: {url}',
            'PensionSetu: आपका NPS फ़ॉर्म सेव है, पर पूरा नहीं हुआ। जहाँ छोड़ा था वहीं से जारी रखें: {url}',
        ],
    ];

    public static function supports(string $type): bool
    {
        return isset(self::TEXTS[$type]);
    }

    public static function types(): array
    {
        return array_keys(self::TEXTS);
    }

    /** @return array{message:string, priority:int}|null */
    public static function compose(AppNotification $notification, ?User $user): ?array
    {
        $entry = self::TEXTS[$notification->type] ?? null;
        if (!$entry) {
            return null;
        }
        $lang = $user?->preferred_language;
        $index = ['en' => 1, 'te' => 2, 'hi' => 3][$lang] ?? 1;
        $url = self::siteUrl();

        return ['message' => str_replace('{url}', $url, $entry[$index]), 'priority' => $entry[0]];
    }

    /** The bare site address keeps the SMS short and puts no application id in it. */
    public static function siteUrl(): string
    {
        return rtrim((string) config('pensionsetu.frontend_url', config('app.url')), '/');
    }
}
