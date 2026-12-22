"""PensionSetu Telugu voice: Piper (open source) reading Telugu, on this server only.

Two CC-BY-4.0 voices, Padmavathi and Venkatesh (trained by PravalX on AI4Bharat
IndicVoices-R), loaded once at start. POST /speech returns MP3 for one or two sentences.

Only PensionSetu's web container may use it. The container sits on the default Docker
bridge (where the database is), so at start it writes its own address and a fresh random
token to a volume that only PensionSetu's web container mounts; a request without that
token is refused. Text is never logged: it is screen text, but nothing needs to keep it.
"""

from __future__ import annotations

import hmac
import io
import json
import os
import secrets
import socket
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import lameenc
from piper import PiperVoice, SynthesisConfig

PORT = int(os.environ.get("VOICE_PORT", "5005"))
ENDPOINT_FILE = os.environ.get("VOICE_ENDPOINT_FILE", "/run/pensionsetu-voice/endpoint.json")
MAX_CHARS = 400
VOICES = {name: PiperVoice.load(f"/models/{name}.onnx") for name in ("padmavathi", "venkatesh")}
DEFAULT = "padmavathi"
# A sentence takes well under a second; two at a time keeps the shared server responsive.
SLOTS = threading.BoundedSemaphore(int(os.environ.get("VOICE_CONCURRENCY", "2")))
TOKEN = secrets.token_urlsafe(32)


def own_address() -> str:
    """This container's address on the bridge (no packet is sent)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("172.17.0.1", 9))
        return s.getsockname()[0]


def publish_endpoint() -> None:
    os.makedirs(os.path.dirname(ENDPOINT_FILE), exist_ok=True)
    tmp = ENDPOINT_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"url": f"http://{own_address()}:{PORT}", "token": TOKEN, "voices": list(VOICES)}, f)
    os.chmod(tmp, 0o644)
    os.replace(tmp, ENDPOINT_FILE)


def synthesize(text: str, voice: str, speed: float) -> bytes:
    config = SynthesisConfig(length_scale=1.0 / speed)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        VOICES[voice].synthesize_wav(text, w, syn_config=config)
    buf.seek(0)
    with wave.open(buf, "rb") as r:
        pcm = r.readframes(r.getnframes())
        rate = r.getframerate()
    enc = lameenc.Encoder()
    enc.set_bit_rate(48)
    enc.set_in_sample_rate(rate)
    enc.set_channels(1)
    enc.set_quality(2)
    return bytes(enc.encode(pcm) + enc.flush())


class Handler(BaseHTTPRequestHandler):
    server_version = "pensionsetu-voice"
    sys_version = ""

    def _reply(self, code: int, body: bytes, kind: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, code: int, message: str) -> None:
        self._reply(code, json.dumps({"error": message}).encode())

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            return self._reply(200, json.dumps({"ok": True, "voices": list(VOICES)}).encode())
        self._error(404, "not found")

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/speech":
            return self._error(404, "not found")
        if not hmac.compare_digest(self.headers.get("X-Voice-Token", ""), TOKEN):
            return self._error(401, "unauthorised")
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 8192:
                return self._error(413, "too large")
            data = json.loads(self.rfile.read(length))
            text = " ".join(str(data.get("text", "")).split())
            voice = data.get("voice") if data.get("voice") in VOICES else DEFAULT
            speed = min(1.5, max(0.6, float(data.get("speed", 1.0))))
        except (ValueError, TypeError):
            return self._error(400, "bad request")
        if not text or len(text) > MAX_CHARS:
            return self._error(422, "text must be 1-400 characters")
        if not SLOTS.acquire(timeout=15):
            return self._error(503, "busy")
        try:
            audio = synthesize(text, voice, speed)
        except Exception:  # noqa: BLE001 - never echo the text back in an error
            return self._error(500, "synthesis failed")
        finally:
            SLOTS.release()
        self._reply(200, audio, "audio/mpeg")

    def log_message(self, *args) -> None:  # keep text and callers out of the logs
        return


if __name__ == "__main__":
    publish_endpoint()
    print(f"pensionsetu-voice: Telugu voices {', '.join(VOICES)} on port {PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
