"""Starts the image's own server, but has Japanese text read by misaki instead of the English reader. Everything else is unchanged."""
import re
import runpy

from kokoro_onnx import Kokoro
from misaki.cutlet import Cutlet

JAPANESE = re.compile(r"[\u3040-\u30ff\u3400-\u9fff]")
read = Cutlet()
create = Kokoro.create


def create_ja(self, text, voice, *args, **kwargs):
    if isinstance(voice, str) and voice.startswith("j") and JAPANESE.search(text):
        text, kwargs["is_phonemes"] = read(text)[0], True
    return create(self, text, voice, *args, **kwargs)


Kokoro.create = create_ja
runpy.run_path("/app/wrapper.py", run_name="__main__")
