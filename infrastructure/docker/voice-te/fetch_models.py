"""Download the two Telugu Piper voices at a pinned revision and check them."""

import hashlib
import sys
import urllib.request

REVISION = "97f2183611472245675bc257b5849a85ad0e853e"
BASE = f"https://huggingface.co/rhasspy/piper-voices/resolve/{REVISION}/te/te_IN"
MODELS = {
    "padmavathi": "414aa5960d91ceb6e45bbdf8c27fdc71af09f205130d7be4e99470f3c2cfa57d",
    "venkatesh": "dfaa5b7833cd48d946f3fe18c9c934aaa4e8590aac6922fddf34783a694c3c87",
}

for name, sha in MODELS.items():
    stem = f"{BASE}/{name}/medium/te_IN-{name}-medium.onnx"
    urllib.request.urlretrieve(stem, f"/models/{name}.onnx")
    urllib.request.urlretrieve(stem + ".json", f"/models/{name}.onnx.json")
    with open(f"/models/{name}.onnx", "rb") as f:
        got = hashlib.sha256(f.read()).hexdigest()
    if got != sha:
        sys.exit(f"{name}: checksum mismatch ({got})")
    print(f"{name}: ok")
