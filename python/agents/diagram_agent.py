"""
Diagram Agent — Phase 4
Generates SVG diagrams for Biology, Chemistry, and Physics chapters.

Use cases:
- Biology: cell diagrams, organ systems, plant/animal anatomy
- Chemistry: atom/molecule diagrams, reaction arrows
- Physics: force diagrams, circuit diagrams, ray diagrams

Returns clean SVG string the renderer can display inline.
"""
from __future__ import annotations

import re
from typing import Optional

# ── System prompt ─────────────────────────────────────────────────────────────

DIAGRAM_SYSTEM_PROMPT = """\
You are an expert SVG diagram creator for NCERT school textbooks (Classes 6-12).
Generate a clean, educational SVG diagram for the concept described.

Rules:
1. viewBox must be "0 0 500 400"
2. Use only basic SVG shapes: rect, circle, ellipse, line, path, text, polygon
3. Use dark background: <rect width="500" height="400" fill="#0A0A0F"/>
4. Labels: white or light-colored text, font-size 12-14
5. Lines/shapes: use colors like #6C63FF (purple), #00D9FF (cyan), #22D3A0 (green), #FFAA00 (amber)
6. Include clickable <title> on each labeled part
7. Keep under 80 lines of SVG
8. Return ONLY the SVG code starting with <svg, no markdown, no explanation"""

# ── Pre-built fallback diagrams ───────────────────────────────────────────────

FALLBACK_DIAGRAMS: dict[str, str] = {
    "cell": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400">
  <rect width="500" height="400" fill="#0A0A0F"/>
  <ellipse cx="250" cy="200" rx="180" ry="140" fill="none" stroke="#22D3A0" stroke-width="2"/>
  <circle cx="250" cy="200" r="45" fill="#6C63FF" opacity="0.7"/>
  <text x="250" y="204" fill="white" text-anchor="middle" font-size="12">Nucleus</text>
  <circle cx="170" cy="150" r="12" fill="#00D9FF" opacity="0.8"/>
  <text x="155" y="130" fill="#00D9FF" font-size="10">Mitochondria</text>
  <rect x="300" y="170" width="60" height="20" rx="4" fill="#FFAA00" opacity="0.7"/>
  <text x="305" y="163" fill="#FFAA00" font-size="10">Endoplasmic</text>
  <text x="310" y="155" fill="#FFAA00" font-size="10">Reticulum</text>
  <text x="250" y="360" fill="#8080A8" text-anchor="middle" font-size="11">Animal Cell — NCERT Class 9</text>
</svg>""",

    "atom": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400">
  <rect width="500" height="400" fill="#0A0A0F"/>
  <circle cx="250" cy="200" r="20" fill="#FFAA00"/>
  <text x="250" y="205" fill="white" text-anchor="middle" font-size="11">Nucleus</text>
  <ellipse cx="250" cy="200" rx="120" ry="60" fill="none" stroke="#6C63FF" stroke-width="1.5" stroke-dasharray="4,2"/>
  <ellipse cx="250" cy="200" rx="80" ry="120" fill="none" stroke="#00D9FF" stroke-width="1.5" stroke-dasharray="4,2" transform="rotate(60 250 200)"/>
  <ellipse cx="250" cy="200" rx="80" ry="120" fill="none" stroke="#22D3A0" stroke-width="1.5" stroke-dasharray="4,2" transform="rotate(-60 250 200)"/>
  <circle cx="370" cy="200" r="6" fill="#6C63FF"/>
  <circle cx="290" cy="80"  r="6" fill="#00D9FF"/>
  <circle cx="210" cy="80"  r="6" fill="#22D3A0"/>
  <text x="250" y="370" fill="#8080A8" text-anchor="middle" font-size="11">Bohr Atomic Model — NCERT Class 9</text>
</svg>""",

    "heart": """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400">
  <rect width="500" height="400" fill="#0A0A0F"/>
  <path d="M250 320 C100 240 80 120 160 90 C200 75 240 100 250 130 C260 100 300 75 340 90 C420 120 400 240 250 320Z"
        fill="#FF4466" opacity="0.85"/>
  <line x1="250" y1="130" x2="250" y2="310" stroke="white" stroke-width="1" stroke-dasharray="3,2"/>
  <text x="150" y="200" fill="white" font-size="11" text-anchor="middle">Right</text>
  <text x="150" y="215" fill="white" font-size="11" text-anchor="middle">Ventricle</text>
  <text x="350" y="200" fill="white" font-size="11" text-anchor="middle">Left</text>
  <text x="350" y="215" fill="white" font-size="11" text-anchor="middle">Ventricle</text>
  <path d="M210 110 C200 80 160 70 150 100" fill="none" stroke="#00D9FF" stroke-width="2"/>
  <text x="120" y="68" fill="#00D9FF" font-size="10">Aorta</text>
  <text x="250" y="375" fill="#8080A8" text-anchor="middle" font-size="11">Human Heart — NCERT Class 10</text>
</svg>""",
}

# ── Keyword → fallback map ────────────────────────────────────────────────────

KEYWORD_MAP: dict[str, str] = {
    "cell":      "cell",
    "nucleus":   "cell",
    "organelle": "cell",
    "atom":      "atom",
    "electron":  "atom",
    "orbital":   "atom",
    "heart":     "heart",
    "cardiac":   "heart",
}


# ── Main generator ────────────────────────────────────────────────────────────

def generate_diagram(
    concept: str,
    subject: str,
    context: str = "",
) -> dict:
    """
    Generate an SVG diagram for a concept.

    Args:
        concept: What to diagram (e.g. "animal cell", "atom structure")
        subject: Subject (e.g. "Biology", "Chemistry")
        context: Additional NCERT context (optional)

    Returns:
        { ok, svg: str, label: str, source: str }
    """
    # ── Try LLM first ─────────────────────────────────────────────────────────
    svg = _llm_generate_svg(concept, subject, context)
    if svg:
        return {"ok": True, "svg": svg, "label": concept, "source": "llm"}

    # ── Fallback to pre-built diagrams ────────────────────────────────────────
    lower = concept.lower()
    for keyword, key in KEYWORD_MAP.items():
        if keyword in lower:
            return {
                "ok":     True,
                "svg":    FALLBACK_DIAGRAMS[key],
                "label":  concept,
                "source": "fallback",
            }

    # ── Ultimate fallback: text card ──────────────────────────────────────────
    return {
        "ok":     True,
        "svg":    _text_card_svg(concept, subject),
        "label":  concept,
        "source": "text_card",
    }


def _llm_generate_svg(concept: str, subject: str, context: str) -> str | None:
    """Ask LLM to generate SVG. Returns SVG string or None."""
    try:
        from llm_router import route_completion
        user_msg = (
            f"Subject: {subject}\nCreate an SVG diagram showing: {concept}\n"
            f"NCERT context: {context[:400] if context else 'None'}\n"
            "Return ONLY the SVG code starting with <svg"
        )
        result = route_completion(
            messages=[
                {"role": "system", "content": DIAGRAM_SYSTEM_PROMPT},
                {"role": "user",   "content": user_msg},
            ],
            max_tokens=600,
            request_type="diagram",
        )
        raw = result.get("text", "")
        # Extract SVG block
        match = re.search(r"<svg[\s\S]*?</svg>", raw, re.IGNORECASE)
        if match:
            svg = match.group()
            # Basic safety check — reject if too short
            if len(svg) > 100:
                return svg
    except Exception as e:
        print(f"[DiagramAgent] LLM error: {e}", flush=True)
    return None


def _text_card_svg(concept: str, subject: str) -> str:
    """Generate a simple text-card SVG as last resort."""
    safe = concept.replace("<", "&lt;").replace(">", "&gt;")[:40]
    subj = subject.replace("<", "&lt;").replace(">", "&gt;")[:30]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400">
  <rect width="500" height="400" fill="#0A0A0F"/>
  <rect x="50" y="100" width="400" height="200" rx="12" fill="#12121A" stroke="#6C63FF" stroke-width="1.5"/>
  <text x="250" y="185" fill="#6C63FF" text-anchor="middle" font-size="14" font-weight="bold">📊 {safe}</text>
  <text x="250" y="215" fill="#8080A8" text-anchor="middle" font-size="12">{subj}</text>
  <text x="250" y="250" fill="#404060" text-anchor="middle" font-size="11">Diagram will be generated</text>
  <text x="250" y="268" fill="#404060" text-anchor="middle" font-size="11">when AI generates it</text>
</svg>"""
