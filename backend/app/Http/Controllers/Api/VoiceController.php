<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Read-aloud in a natural voice made on the Qyverix server (Kokoro-82M behind the Qyverix AI
 * API), so English and Hindi sound the same on every phone. Nothing goes to a third party.
 *
 * Only on-screen instructions are sent here, never what a citizen typed. The text is not
 * logged. Answers are cached on disk by a hash of (language, voice, speed, text): the same
 * screens are read again and again, and a cached sentence costs the shared server nothing.
 * Telugu is not offered: the server model has no Telugu voice, and the device voice is used.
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
    ];

    public static function enabled(): bool
    {
        return (bool) config('pensionsetu.voice.enabled')
            && filled(config('pensionsetu.voice.url'))
            && filled(config('pensionsetu.voice.key'));
    }

    public function status(): JsonResponse
    {
        $on = self::enabled();

        return response()->json([
            'available' => $on,
            'languages' => $on ? array_keys(self::VOICES) : [],
            'voices' => $on ? self::VOICES : (object) [],
            'max_chars' => (int) config('pensionsetu.voice.max_chars', 400),
        ])->header('Cache-Control', 'public, max-age=300');
    }

    public function speech(Request $request): Response|JsonResponse
    {
        if (! self::enabled()) {
            return response()->json(['message' => 'Server voice is not available.'], 503);
        }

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
            $upstream = Http::withToken((string) config('pensionsetu.voice.key'))
                ->timeout((int) config('pensionsetu.voice.timeout', 20))
                ->connectTimeout(4)
                ->accept('audio/mpeg')
                ->post(rtrim((string) config('pensionsetu.voice.url'), '/').'/voice/speech', [
                    'text' => $text,
                    'voice' => $voice,
                    'speed' => $speed,
                ]);
        } catch (\Throwable $e) {
            Log::warning('voice.unreachable', ['error' => mb_substr($e->getMessage(), 0, 160)]);

            return response()->json(['message' => 'Server voice did not answer.'], 503);
        }

        $body = $upstream->body();
        if (! $upstream->successful() || $body === '' || ! str_contains((string) $upstream->header('Content-Type'), 'audio')) {
            Log::warning('voice.failed', ['status' => $upstream->status()]);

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
