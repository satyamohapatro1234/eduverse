"""
Kokoro-82M TTS Engine — converts text to speech using the Kokoro ONNX model.
Optimized for low-latency local inference (< 300ms per sentence).

Install: pip install kokoro soundfile numpy
Model:   downloaded automatically on first use from HuggingFace.

If Kokoro is not installed, ImportError is raised and the caller
should fall back to the renderer's Web Speech API.
"""

import io
import base64
import os
import re
from pathlib import Path
from typing import Optional

# Kokoro voice IDs (af = American Female, am = American Male, etc.)
VOICE_MAP = {
    "af_heart":   "af_heart",    # default — warm American female
    "af_bella":   "af_bella",
    "af_sarah":   "af_sarah",
    "am_adam":    "am_adam",
    "am_michael": "am_michael",
    "bf_emma":    "bf_emma",     # British female
    "bm_george":  "bm_george",   # British male
}

_pipeline = None  # lazy-load singleton


def _get_pipeline(voice: str = "af_heart", speed: float = 1.0):
    """Lazy-load the Kokoro pipeline (downloads model on first call)."""
    global _pipeline
    if _pipeline is not None:
        return _pipeline
    try:
        from kokoro import KPipeline
    except ImportError as e:
        raise ImportError(
            "Kokoro not installed. Run: pip install kokoro soundfile"
        ) from e
    _pipeline = KPipeline(lang_code="a")  # "a" = American English
    return _pipeline


def _clean_for_tts(text: str) -> str:
    """Remove markdown and special chars that don't sound good spoken aloud."""
    # Remove markdown bold/italic
    text = re.sub(r'\*+', '', text)
    text = re.sub(r'_+', '', text)
    # Remove LaTeX constructs
    text = re.sub(r'\\\(.*?\\\)', lambda m: m.group().replace('\\(', '').replace('\\)', ''), text)
    text = re.sub(r'\$.*?\$', '', text)
    # Remove emoji-like Unicode that would be read as "emoji name"
    text = re.sub(r'[⚠️✅❌📐🔬📖🔤🌍📜⚖️💹⚡🧪🧬🌿]', '', text)
    # Collapse multiple spaces/newlines
    text = re.sub(r'\n+', ' ', text)
    text = re.sub(r' {2,}', ' ', text)
    return text.strip()


def synthesize(
    text: str,
    voice: str = "af_heart",
    speed: float = 1.0,
) -> Optional[str]:
    """
    Convert text to speech using Kokoro.
    Returns base64-encoded WAV audio string, or None if text is empty.

    Raises ImportError if Kokoro is not installed.
    """
    import soundfile as sf
    import numpy as np

    clean = _clean_for_tts(text)
    if not clean:
        return None

    voice_id = VOICE_MAP.get(voice, "af_heart")
    pipeline  = _get_pipeline(voice_id, speed)

    # Collect audio samples from the generator
    audio_chunks: list[np.ndarray] = []
    sample_rate = 24000  # Kokoro default

    # pipeline() returns a generator of (grapheme_str, phoneme_str, audio_array)
    for _gs, _ps, audio in pipeline(clean, voice=voice_id, speed=speed, split_pattern=r'\n+'):
        if audio is not None and len(audio) > 0:
            audio_chunks.append(audio)

    if not audio_chunks:
        return None

    full_audio = np.concatenate(audio_chunks, axis=0)

    # Encode to WAV in memory, then base64
    buf = io.BytesIO()
    sf.write(buf, full_audio, samplerate=sample_rate, format='WAV')
    buf.seek(0)
    return base64.b64encode(buf.read()).decode('utf-8')


def synthesize_streaming(
    sentences: list[str],
    voice: str = "af_heart",
    speed: float = 1.0,
):
    """
    Generator: yields base64 WAV for each sentence in order.
    Allows streaming playback — start playing sentence 1 while
    sentence 2 is being generated.
    """
    for sentence in sentences:
        audio_b64 = synthesize(sentence.strip(), voice=voice, speed=speed)
        if audio_b64:
            yield {"text": sentence, "audio_b64": audio_b64}


if __name__ == "__main__":
    # Quick test
    print("Testing Kokoro TTS...")
    audio = synthesize("Hello! I am Vex, your AI tutor. Let's learn together.")
    if audio:
        print(f"Audio generated: {len(audio)} base64 chars")
        # Save to file for testing
        wav_bytes = base64.b64decode(audio)
        Path("test_tts.wav").write_bytes(wav_bytes)
        print("Saved to test_tts.wav")
    else:
        print("No audio generated.")
