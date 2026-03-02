"""
Manim Worker — Phase 4
LLM writes Manim Python code → subprocess renders it → returns base64 .mp4

Requires: pip install manim manim-voiceover manim-physics
If Manim is not installed, falls back gracefully with ok=False.

P8-03: Disk cache — rendered animations are stored by content hash to avoid
re-rendering the same concept + subject + quality combination.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Optional

# ── Manim animation generation ────────────────────────────────────────────────

MANIM_SYSTEM_PROMPT = """You are a Manim Community (v0.18+) animation code generator.
Write a complete, self-contained Python file using Manim that visualises the concept.

Rules:
- Class name MUST be: AnimationScene
- Use 'from manim import *' at the top
- Keep it under 60 lines
- Use ONLY standard Manim shapes: Circle, Square, Arrow, Text, MathTex, NumberPlane, axes
- No external files, no images, no sounds
- Self-contained — no functions outside the class
- Return ONLY the Python code, no markdown fences
"""

def _llm_write_manim_code(concept: str, subject: str, context: str = "") -> str:
    """Call LLM to generate Manim animation code."""
    try:
        import httpx
        user_msg = (
            f"Subject: {subject}\nConcept: {concept}\n"
            f"Context: {context[:500] if context else 'None'}\n\n"
            "Write Manim Python code to animate this concept. Class name: AnimationScene."
        )
        resp = httpx.post(
            "http://127.0.0.1:11434/api/generate",
            json={
                "model": "phi3:mini",
                "system": MANIM_SYSTEM_PROMPT,
                "prompt": user_msg,
                "stream": False,
                "options": {"temperature": 0.3, "num_predict": 800},
            },
            timeout=60.0,
        )
        if resp.status_code == 200:
            raw = resp.json().get("response", "")
            # Strip markdown fences if present
            code = re.sub(r"```python\s*", "", raw)
            code = re.sub(r"```\s*$", "", code)
            return code.strip()
    except Exception as e:
        print(f"[ManimWorker] LLM error: {e}", flush=True)

    # Fallback: simple pre-written animation
    return _fallback_manim_code(concept, subject)


def _fallback_manim_code(concept: str, subject: str) -> str:
    """A simple title card animation when LLM fails."""
    safe = concept.replace('"', "'")
    subj = subject.replace('"', "'")
    return f'''from manim import *

class AnimationScene(Scene):
    def construct(self):
        title = Text("{safe}", font_size=40, color=WHITE)
        sub   = Text("{subj}", font_size=24, color=GRAY)
        sub.next_to(title, DOWN)
        self.play(Write(title), run_time=1)
        self.play(FadeIn(sub))
        self.wait(2)
        self.play(FadeOut(title), FadeOut(sub))
'''


def _is_manim_installed() -> bool:
    """Check if Manim Community is available."""
    try:
        result = subprocess.run(
            [sys.executable, "-m", "manim", "--version"],
            capture_output=True, text=True, timeout=10,
        )
        return result.returncode == 0
    except Exception:
        return False


# ── P8-03: Disk cache ────────────────────────────────────────────────────
def _cache_dir() -> Path:
    """Return the Manim render cache directory, creating it if needed."""
    base = Path(os.environ.get("EDUVEX_CHROMA_DIR", Path.home() / ".eduvex" / "chroma")).parent
    d = base / "manim_cache"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _cache_key(concept: str, subject: str, quality: str) -> str:
    """SHA-256 of the render parameters — used as filename."""
    payload = json.dumps({"c": concept.strip().lower(), "s": subject.lower(), "q": quality})
    return hashlib.sha256(payload.encode()).hexdigest()[:16]


def _cache_get(key: str) -> Optional[str]:
    """Return cached base64 video string if it exists, else None."""
    f = _cache_dir() / f"{key}.mp4"
    if f.exists():
        return base64.b64encode(f.read_bytes()).decode()
    return None


def _cache_put(key: str, video_bytes: bytes) -> None:
    """Persist rendered .mp4 bytes to cache."""
    f = _cache_dir() / f"{key}.mp4"
    try:
        f.write_bytes(video_bytes)
    except Exception as e:
        print(f"[ManimWorker] Cache write failed: {e}", flush=True)


def render_animation(
    concept: str,
    subject: str,
    context: str = "",
    quality: str = "l",  # l=low (480p fast), m=medium, h=high
) -> dict:
    """
    Generate and render a Manim animation.

    Args:
        concept: The concept to animate (e.g. "Pythagorean theorem")
        subject: Subject (e.g. "Mathematics")
        context: Extra context from RAG
        quality: Manim quality flag — l (480p), m (720p), h (1080p)

    Returns:
        { ok: bool, video_b64?: str, error?: str, code?: str }
    """
    if not _is_manim_installed():
        return {
            "ok": False,
            "error": "Manim not installed. Run: pip install manim",
            "video_b64": None,
        }

    # P8-03: Check disk cache first — avoids re-render of identical requests
    cache_key = _cache_key(concept, subject, quality)
    cached = _cache_get(cache_key)
    if cached:
        print(f"[ManimWorker] Cache HIT for key={cache_key}", flush=True)
        return {"ok": True, "video_b64": cached, "code": None, "cached": True}

    # Step 1: LLM writes Manim code
    code = _llm_write_manim_code(concept, subject, context)

    with tempfile.TemporaryDirectory() as tmpdir:
        script_path = Path(tmpdir) / "scene.py"
        script_path.write_text(code, encoding="utf-8")

        # Step 2: render with Manim CLI
        cmd = [
            sys.executable, "-m", "manim",
            str(script_path),
            "AnimationScene",
            f"-q{quality}",          # quality
            "--output_file", "output",
            "--media_dir", tmpdir,
            "--disable_caching",
        ]

        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=120,  # 2-minute timeout
                cwd=tmpdir,
            )
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Render timed out (>120s)", "video_b64": None, "code": code}

        if result.returncode != 0:
            return {
                "ok": False,
                "error": result.stderr[-1000:],  # last 1000 chars of stderr
                "video_b64": None,
                "code": code,
            }

        # Step 3: Find the rendered .mp4
        mp4_files = list(Path(tmpdir).rglob("*.mp4"))
        if not mp4_files:
            return {"ok": False, "error": "No .mp4 output found", "video_b64": None, "code": code}

        video_bytes = mp4_files[0].read_bytes()
        video_b64   = base64.b64encode(video_bytes).decode("utf-8")

        # P8-03: Persist to disk cache
        _cache_put(cache_key, video_bytes)

        return {
            "ok":        True,
            "video_b64": video_b64,
            "code":      code,
            "error":     None,
        }
