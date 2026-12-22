<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\VoiceController;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class VoiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'pensionsetu.voice.enabled' => true,
            'pensionsetu.voice.url' => 'https://ai.example.test/api/v1',
            'pensionsetu.voice.key' => 'qv_test_key',
        ]);
        File::deleteDirectory(VoiceController::cacheDir());
    }

    protected function tearDown(): void
    {
        File::deleteDirectory(VoiceController::cacheDir());
        parent::tearDown();
    }

    private function fakeVoice(): void
    {
        Http::fake(['ai.example.test/*' => Http::response('ID3-fake-mp3', 200, ['Content-Type' => 'audio/mpeg'])]);
    }

    public function test_status_lists_english_and_hindi_only(): void
    {
        $this->getJson('/api/voice')
            ->assertOk()
            ->assertJsonPath('available', true)
            ->assertJsonPath('languages', ['en', 'hi'])
            ->assertJsonPath('voices.hi.0.id', 'hf_alpha');
    }

    public function test_off_without_a_key(): void
    {
        config(['pensionsetu.voice.key' => null]);
        $this->getJson('/api/voice')->assertOk()->assertJsonPath('available', false);
        $this->postJson('/api/voice/speech', ['text' => 'Hello', 'lang' => 'en'])->assertStatus(503);
    }

    public function test_speaks_through_the_server_voice_and_caches(): void
    {
        $this->fakeVoice();

        $first = $this->post('/api/voice/speech', ['text' => 'Your pension,  one step at a time.', 'lang' => 'en', 'speed' => 0.97]);
        $first->assertOk()->assertHeader('Content-Type', 'audio/mpeg')->assertHeader('X-Voice-Cache', 'miss');
        $this->assertSame('ID3-fake-mp3', $first->getContent());

        Http::assertSent(function (HttpRequest $r) {
            return $r->url() === 'https://ai.example.test/api/v1/voice/speech'
                && $r->hasHeader('Authorization', 'Bearer qv_test_key')
                && $r['text'] === 'Your pension, one step at a time.'
                && $r['voice'] === 'bf_emma'
                && abs($r['speed'] - 0.95) < 0.001;
        });

        // Same sentence, speed within the same step: served from the cache.
        $this->post('/api/voice/speech', ['text' => 'Your pension, one step at a time.', 'lang' => 'en', 'speed' => 0.96])
            ->assertOk()->assertHeader('X-Voice-Cache', 'hit');
        Http::assertSentCount(1);
    }

    public function test_only_known_voices_and_languages(): void
    {
        $this->fakeVoice();
        $this->post('/api/voice/speech', ['text' => 'नमस्ते', 'lang' => 'hi', 'voice' => 'something_else'])->assertOk();
        Http::assertSent(fn (HttpRequest $r) => $r['voice'] === 'hf_alpha');

        $this->postJson('/api/voice/speech', ['text' => 'నమస్కారం', 'lang' => 'te'])->assertStatus(422);
        $this->postJson('/api/voice/speech', ['text' => str_repeat('a', 401), 'lang' => 'en'])->assertStatus(422);
    }

    public function test_upstream_failure_is_a_clean_503(): void
    {
        Http::fake(['ai.example.test/*' => Http::response(['detail' => 'Server voice is not set up'], 503)]);
        $this->postJson('/api/voice/speech', ['text' => 'Hello', 'lang' => 'en'])->assertStatus(503);
        $this->assertDirectoryDoesNotExist(VoiceController::cacheDir());
    }
}
