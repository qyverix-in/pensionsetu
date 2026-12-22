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
            'pensionsetu.voice.te_endpoint_file' => $this->teFile(),
        ]);
        @unlink($this->teFile());
        File::deleteDirectory(VoiceController::cacheDir());
    }

    private function teFile(): string
    {
        return sys_get_temp_dir().DIRECTORY_SEPARATOR.'pensionsetu-voice-te-test.json';
    }

    private function teluguUp(): void
    {
        file_put_contents($this->teFile(), json_encode(['url' => 'http://172.17.0.99:5005', 'token' => 'tok-123', 'voices' => ['padmavathi', 'venkatesh']]));
    }

    protected function tearDown(): void
    {
        @unlink($this->teFile());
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
            ->assertJsonMissingPath('voices.te')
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

        // Telugu with its container down: not offered, and refused cleanly.
        $this->postJson('/api/voice/speech', ['text' => 'నమస్కారం', 'lang' => 'te'])->assertStatus(503);
        $this->postJson('/api/voice/speech', ['text' => 'Bonjour', 'lang' => 'fr'])->assertStatus(422);
        $this->postJson('/api/voice/speech', ['text' => str_repeat('a', 401), 'lang' => 'en'])->assertStatus(422);
    }

    public function test_telugu_goes_to_the_piper_container_with_its_token(): void
    {
        $this->teluguUp();
        Http::fake([
            '172.17.0.99:5005/health' => Http::response(['ok' => true]),
            '172.17.0.99:5005/speech' => Http::response('ID3-telugu', 200, ['Content-Type' => 'audio/mpeg']),
            'ai.example.test/*' => Http::response('ID3-fake-mp3', 200, ['Content-Type' => 'audio/mpeg']),
        ]);

        $this->getJson('/api/voice')->assertOk()
            ->assertJsonPath('languages', ['en', 'hi', 'te'])
            ->assertJsonPath('voices.te.1.id', 'venkatesh');

        $this->post('/api/voice/speech', ['text' => 'మీ పెన్షన్', 'lang' => 'te', 'voice' => 'venkatesh', 'speed' => 1.15])
            ->assertOk()->assertHeader('X-Voice-Cache', 'miss');
        $this->assertSame('ID3-telugu', $this->post('/api/voice/speech', ['text' => 'మీ పెన్షన్', 'lang' => 'te', 'voice' => 'venkatesh', 'speed' => 1.15])->getContent());

        Http::assertSent(fn (HttpRequest $r) => $r->url() === 'http://172.17.0.99:5005/speech'
            && $r->hasHeader('X-Voice-Token', 'tok-123')
            && ! $r->hasHeader('Authorization')
            && $r['voice'] === 'venkatesh' && $r['text'] === 'మీ పెన్షన్');
        Http::assertNotSent(fn (HttpRequest $r) => str_contains($r->url(), 'ai.example.test') && $r['text'] === 'మీ పెన్షన్');
    }

    public function test_telugu_is_not_offered_when_its_container_does_not_answer(): void
    {
        $this->teluguUp();
        Http::fake(['172.17.0.99:5005/*' => Http::response('', 502)]);
        $this->getJson('/api/voice')->assertOk()->assertJsonPath('languages', ['en', 'hi']);

        config(['pensionsetu.voice.key' => null]);
        $this->getJson('/api/voice')->assertOk()->assertJsonPath('available', false);
    }

    public function test_upstream_failure_is_a_clean_503(): void
    {
        Http::fake(['ai.example.test/*' => Http::response(['detail' => 'Server voice is not set up'], 503)]);
        $this->postJson('/api/voice/speech', ['text' => 'Hello', 'lang' => 'en'])->assertStatus(503);
        $this->assertDirectoryDoesNotExist(VoiceController::cacheDir());
    }
}
