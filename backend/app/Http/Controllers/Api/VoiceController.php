<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Read-aloud in natural voices made on the Qyverix server, so it sounds the same on every
 * phone. Nothing goes to a third party:
 *  - English and Hindi: Kokoro-82M behind the Qyverix AI API (an API key in the site .env);
 *  - Telugu: Piper with two CC-BY-4.0 voices in the `voice-te` container of this stack,
 *    found through the address file it writes into a volume only `web` mounts.
 *
 * Only on-screen instructions are sent here, never what a citizen typed. The text is not
 * logged. Answers are cached on disk by a hash of (language, voice, speed, text): the same
 * screens are read again and again, and a cached sentence costs the shared server nothing.
 * A language whose voice is down is simply not offered; the browser then uses the device voice.
 */
class VoiceController extends Controller
{
    /** Voices offered per language, best first. Ids are the server model's. */
    public const VOICES = [
        'en' => [
            ['id' => 'bf_emma', 'name' => 'Emma', 'gender' => 'female'],
            ['id' => 'bm_george', 'name' => 'George', 'gender' => 'male'],
            ['id' => 'af_heart', 'name' => 'Heart', 'gender' => 'female'],
            ['id' => 'am_michael', 'name' => 'Michael', 'gender' => 'male'],
        ],
        'hi' => [
            ['id' => 'hf_alpha', 'name' => 'Alpha', 'gender' => 'female'],
            ['id' => 'hm_omega', 'name' => 'Omega', 'gender' => 'male'],
        ],
        'te' => [
            ['id' => 'padmavathi', 'name' => 'Padmavathi', 'gender' => 'female'],
            ['id' => 'venkatesh', 'name' => 'Venkatesh', 'gender' => 'male'],
        ],
    ];

    /** English and Hindi through the Qyverix AI API. */
    public static function enabled(): bool
    {
        return (bool) config('pensionsetu.voice.enabled')
            && filled(config('pensionsetu.voice.url'))
            && filled(config('pensionsetu.voice.key'));
    }

    /**
     * The Telugu voice's address and token, if its container is up. The file is rewritten
     * every time that container starts; a quick health check (remembered for 30 seconds)
     * keeps a stale file from being trusted.
     *
     * @return array{url: string, token: string}|null
     */
    public static function teluguEndpoint(): ?array
    {
        if (! config('pensionsetu.voice.enabled')) {
            return null;
        }
        $file = (string) config('pensionsetu.voice.te_endpoint_file');
        if ($file === '' || ! is_readable($file)) {
            return null;
        }
        $data = json_decode((string) @file_get_contents($file), true);
        if (! is_array($data) || ! is_string($data['url'] ?? null) || ! is_string($data['token'] ?? null)
            || ! preg_match('#^http://[0-9.]+:\d+$#', $data['url'])) {
            return null;
        }
        $healthy = Cache::remember('voice-te-health:'.md5($data['url']), 30, function () use ($data) {
            try {
                return Http::timeout(2)->connectTimeout(1)->get($data['url'].'/health')->successful() ? 1 : 0;
            } catch (\Throwable) {
                return 0;
            }
        });

        return $healthy ? ['url' => $data['url'], 'token' => $data['token']] : null;
    }

    /** @return list<string> */
    public static function languages(): array
    {
        $langs = self::enabled() ? ['en', 'hi'] : [];
        if (self::teluguEndpoint() !== null) {
            $langs[] = 'te';
        }

        return $langs;
    }

    public function status(): JsonResponse
    {
        $langs = self::languages();

        return response()->json([
            'available' => $langs !== [],
            'languages' => $langs,
            'voices' => $langs ? array_intersect_key(self::VOICES, array_flip($langs)) : (object) [],
            'max_chars' => (int) config('pensionsetu.voice.max_chars', 400),
        ])->header('Cache-Control', 'no-store');
    }

    public function speech(Request $request): Response|JsonResponse
    {
        $max = (int) config('pensionsetu.voice.max_chars', 400);
        $data = $request->validate([
            'text' => ['required', 'string', 'max:'.$max],
            'lang' => ['required', 'in:'.implode(',', array_keys(self::VOICES))],
            'voice' => ['nullable', 'string', 'max:40'],
            'speed' => ['nullable', 'numeric', 'between:0.5,2'],
        ]);

        $text = trim(preg_replace('/\s+/u', ' ', $data['text']) ?? '');
        if ($text === '') {
            return response()->json(['message' => 'Nothing to read.'], 422);
        }
        $telugu = $data['lang'] === 'te' ? self::teluguEndpoint() : null;
        if ($data['lang'] === 'te' ? $telugu === null : ! self::enabled()) {
            return response()->json(['message' => 'Server voice is not available.'], 503);
        }

        $ids = array_column(self::VOICES[$data['lang']], 'id');
        $voice = in_array($data['voice'] ?? '', $ids, true) ? $data['voice'] : $ids[0];
        // Speeds snap to 0.05 steps so the cache is shared between readers.
        $speed = round(max(0.6, min(1.5, (float) ($data['speed'] ?? 1))) * 20) / 20;

        $hash = hash('sha256', implode('|', [$data['lang'], $voice, number_format($speed, 2), $text]));
        $dir = self::cacheDir();
        $path = $dir.DIRECTORY_SEPARATOR.substr($hash, 0, 2).DIRECTORY_SEPARATOR.$hash.'.mp3';

        if (is_file($path) && filesize($path) > 0) {
            @touch($path);

            return $this->audio((string) file_get_contents($path), true);
        }

        try {
            $payload = ['text' => $text, 'voice' => $voice, 'speed' => $speed];
            $upstream = $telugu !== null
                ? Http::withHeaders(['X-Voice-Token' => $telugu['token']])
                    ->timeout(20)->connectTimeout(2)->accept('audio/mpeg')
                    ->post($telugu['url'].'/speech', $payload)
                : Http::withToken((string) config('pensionsetu.voice.key'))
                    ->timeout((int) config('pensionsetu.voice.timeout', 20))
                    ->connectTimeout(4)
                    ->accept('audio/mpeg')
                    ->post(rtrim((string) config('pensionsetu.voice.url'), '/').'/voice/speech', $payload);
        } catch (\Throwable $e) {
            Log::warning('voice.unreachable', ['lang' => $data['lang'], 'error' => mb_substr($e->getMessage(), 0, 160)]);

            return response()->json(['message' => 'Server voice did not answer.'], 503);
        }

        $body = $upstream->body();
        if (! $upstream->successful() || $body === '' || ! str_contains((string) $upstream->header('Content-Type'), 'audio')) {
            Log::warning('voice.failed', ['lang' => $data['lang'], 'status' => $upstream->status()]);

            return response()->json(['message' => 'Server voice did not answer.'], 503);
        }

        try {
            File::ensureDirectoryExists(dirname($path));
            file_put_contents($path.'.tmp', $body);
            rename($path.'.tmp', $path);
        } catch (\Throwable) {
            // A full disk only loses the cache.
        }

        // The cache lives in this container; tidy it now and then instead of on a schedule.
        if (random_int(1, 500) === 1) {
            self::prune((int) config('pensionsetu.voice.cache_days', 30));
        }

        return $this->audio($body, false);
    }

    public static function cacheDir(): string
    {
        return storage_path('framework/cache/voice');
    }

    /** Remove cached speech not played for a while. Returns how many files went. */
    public static function prune(int $days): int
    {
        $dir = self::cacheDir();
        if (! is_dir($dir)) {
            return 0;
        }
        $cutoff = time() - $days * 86400;
        $removed = 0;
        foreach (File::allFiles($dir) as $file) {
            if ($file->getMTime() < $cutoff) {
                @unlink($file->getPathname());
                $removed++;
            }
        }

        return $removed;
    }

    private function audio(string $bytes, bool $cached): Response
    {
        return response($bytes, 200, [
            'Content-Type' => 'audio/mpeg',
            'Cache-Control' => 'private, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
            'X-Voice-Cache' => $cached ? 'hit' : 'miss',
        ]);
    }
}
