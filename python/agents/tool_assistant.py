"""
Tool Assistant Agent — Enriches lesson steps with actionable visualization configs.

The Director produces steps with generic visualization hints like {"tool":"p5","config":{}}.
This agent analyzes step content and produces REAL config data:
  - GeoGebra: actual math expressions to plot
  - PhET: correct simulation slug for the topic
  - P5: concept description for OpenClaw code generation
  - Molecule: chemical formula or name for 3D viewer

Called by the Orchestrator AFTER step generation, BEFORE emitting to frontend.
Lightweight — uses keyword matching + optional 1 LLM call for complex cases.
"""

import re
import sys
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent.parent))

# ── PhET slug mapping: topic keywords → simulation slug ──────────────────────
PHET_TOPIC_MAP = {
    # Physics
    "gravity": "gravity-and-orbits",
    "orbit": "gravity-and-orbits",
    "planet": "gravity-and-orbits",
    "wave": "wave-interference",
    "sound wave": "wave-interference",
    "light wave": "wave-interference",
    "force": "forces-and-motion-basics",
    "newton": "forces-and-motion-basics",
    "friction": "forces-and-motion-basics",
    "motion": "forces-and-motion-basics",
    "projectile": "projectile-motion",
    "throw": "projectile-motion",
    "trajectory": "projectile-motion",
    "state of matter": "states-of-matter",
    "solid liquid gas": "states-of-matter",
    "boiling": "states-of-matter",
    "evaporation": "states-of-matter",
    "gas": "gas-properties",
    "pressure": "gas-properties",
    "capacitor": "capacitor-lab-basics",
    "ohm": "ohms-law",
    "resistance": "ohms-law",
    "circuit": "circuit-construction-kit-dc",
    "electric": "circuit-construction-kit-dc",
    "battery": "circuit-construction-kit-dc",
    # Chemistry
    "molecule shape": "molecule-shapes",
    "acid": "acid-base-solutions",
    "base": "acid-base-solutions",
    "ph": "acid-base-solutions",
    "atom": "atomic-interactions",
    "atomic": "atomic-interactions",
    "balance": "balancing-chemical-equations",
    "chemical equation": "balancing-chemical-equations",
    "build molecule": "build-a-molecule",
    # Math
    "graph": "graphing-lines",
    "slope": "graphing-lines",
    "linear equation": "graphing-lines",
    "area model": "area-model-algebra",
    "fraction": "fractions-intro",
    # Biology
    "natural selection": "natural-selection",
    "evolution": "natural-selection",
    "membrane": "membrane-channels",
    "cell membrane": "membrane-channels",
}

# ── Molecule name extraction patterns ────────────────────────────────────────
COMMON_MOLECULES = {
    "water": "water", "h2o": "water",
    "glucose": "glucose", "sugar": "glucose",
    "oxygen": "oxygen", "o2": "oxygen",
    "carbon dioxide": "carbon dioxide", "co2": "carbon dioxide",
    "methane": "methane", "ch4": "methane",
    "ethanol": "ethanol", "alcohol": "ethanol",
    "ammonia": "ammonia", "nh3": "ammonia",
    "sodium chloride": "sodium chloride", "salt": "sodium chloride", "nacl": "sodium chloride",
    "sulfuric acid": "sulfuric acid", "h2so4": "sulfuric acid",
    "hydrochloric acid": "hydrochloric acid", "hcl": "hydrochloric acid",
    "nitrogen": "nitrogen", "n2": "nitrogen",
    "hydrogen": "hydrogen", "h2": "hydrogen",
    "ozone": "ozone", "o3": "ozone",
    "acetic acid": "acetic acid", "vinegar": "acetic acid",
    "calcium carbonate": "calcium carbonate", "caco3": "calcium carbonate",
    "photosynthesis": "glucose",
    "respiration": "glucose",
    "dna": "dna",
    "protein": "protein",
    "amino acid": "amino acid",
    "chlorophyll": "chlorophyll",
    "haemoglobin": "hemoglobin", "hemoglobin": "hemoglobin",
    "cellulose": "cellulose",
    "starch": "starch",
}

# ── GeoGebra expression extraction ──────────────────────────────────────────
MATH_EXPRESSION_PATTERNS = [
    # y = mx + b, y = ax^2 + bx + c, etc.
    r'y\s*=\s*[^\.,;]+',
    # f(x) = ...
    r'f\s*\(\s*x\s*\)\s*=\s*[^\.,;]+',
    # Explicit equations
    r'(?:equation|formula|expression)\s*(?:is|:)\s*([^\.,;]+)',
    # Simple: x^2, sin(x), etc.
    r'\b((?:\d*x\^?\d*\s*[+\-*/]\s*)+\d*x?\^?\d*)',
]

# ── Common p5 concept descriptions for subjects ─────────────────────────────
P5_CONCEPT_TEMPLATES = {
    "english": "An animated story scene with characters, text labels showing key vocabulary, colorful background",
    "hindi": "An animated scene with Hindi text labels, cultural illustrations, vibrant colors",
    "evs": "An animated nature/environment scene with labeled parts, educational illustration",
    "history": "An animated timeline with dates, events, historical figures shown as labeled icons",
    "geography": "An animated map or landscape illustration with labeled geographic features",
    "civics": "An animated infographic showing governance concepts with icons and labels",
    "economics": "An animated chart or infographic showing economic concepts with flowing data",
    "art": "A creative animated canvas with colorful shapes, patterns, and artistic elements",
}


def _find_phet_slug(content: str, subject: str) -> Optional[str]:
    """Match step content to the best PhET simulation slug."""
    text = content.lower()
    # Try exact topic matches — prefer earliest mention, then longest keyword
    matches = []
    for keyword, slug in PHET_TOPIC_MAP.items():
        pos = text.find(keyword)
        if pos >= 0:
            matches.append((pos, -len(keyword), slug))
    if matches:
        matches.sort()  # earliest position wins, then longest keyword
        return matches[0][2]
    return None


def _find_molecule(content: str) -> Optional[str]:
    """Extract molecule/compound name from step content."""
    text = content.lower()
    # Prefer earliest mention in text, then longest keyword
    matches = []
    for keyword, mol in COMMON_MOLECULES.items():
        pos = text.find(keyword)
        if pos >= 0:
            matches.append((pos, -len(keyword), mol))
    if matches:
        matches.sort()  # earliest position wins
        return matches[0][2]
    return None


def _extract_math_expression(content: str) -> Optional[str]:
    """Try to extract a plottable math expression from step content."""
    for pattern in MATH_EXPRESSION_PATTERNS:
        m = re.search(pattern, content, re.IGNORECASE)
        if m:
            expr = m.group(0) if m.lastindex is None else m.group(1)
            expr = expr.strip().rstrip('.')
            # Basic validation — should have x and some operator
            if 'x' in expr and len(expr) > 3:
                return expr
    return None


def _get_p5_concept(content: str, subject: str) -> str:
    """Generate a rich concept description for p5.js code generation."""
    subj_lower = subject.lower()

    # Get subject-specific template if available
    template = ""
    for key, tmpl in P5_CONCEPT_TEMPLATES.items():
        if key in subj_lower:
            template = tmpl
            break

    # Build rich concept from content
    concept = content[:200].strip()
    if template:
        concept = f"{concept}. Style: {template}"
    return concept


def enrich_step_visualization(step: dict, subject: str, class_num: int) -> dict:
    """
    Enrich a single lesson step's visualization config with actionable data.

    Takes a step with generic {"tool":"p5","config":{}} and returns a step
    where config has actual data the frontend can use.

    This is the main entry point called by the Orchestrator.
    """
    viz = step.get("visualization")
    if not viz:
        return step

    tool = viz.get("tool", "")
    config = dict(viz.get("config") or {})
    content = step.get("content", "")
    step_type = step.get("type", "explain")

    # Skip quiz/interact steps — they don't need visualization
    if step_type in ("quiz", "interact"):
        return step

    enriched_tool = tool
    enriched_config = config

    # ── Route based on tool type ─────────────────────────────────────────
    if tool in ("geogebra",):
        # Try to extract a math expression from the content
        expr = _extract_math_expression(content)
        if expr:
            # Route to Mafs (React graph) — GeoGebra iframe is unreliable
            enriched_tool = "mafs"
            # Clean expression for Mafs: needs JS-safe math like "x**2 + 3*x"
            mafs_expr = expr.replace("y=", "").replace("y =", "").replace("f(x)=", "").replace("f(x) =", "").strip()
            mafs_expr = mafs_expr.replace("^", "**")
            enriched_config = {
                "functions": [{"expr": mafs_expr, "color": "indigo"}],
                "showAxes": True,
            }
        else:
            # For math topics without explicit expressions, switch to p5
            # so OpenClaw can generate an animated explanation
            enriched_tool = "p5"
            enriched_config = {"concept": _get_p5_concept(content, subject)}

    elif tool in ("phet", "phet_sim"):
        # Find the right PhET sim based on content
        slug = _find_phet_slug(content, subject)
        if slug:
            enriched_config["sim"] = slug
        else:
            # No matching PhET sim → fall back to p5
            enriched_tool = "p5"
            enriched_config = {"concept": _get_p5_concept(content, subject)}

    elif tool in ("molecule", "molstar", "chemistry3d", "biology3d"):
        mol = _find_molecule(content)
        if mol:
            enriched_config["molecule"] = mol
        else:
            enriched_config["molecule"] = subject.lower()

    elif tool in ("p5", "p5js"):
        # Add a rich concept description for OpenClaw
        enriched_config["concept"] = _get_p5_concept(content, subject)

    elif tool in ("diagram",):
        enriched_config["concept"] = content[:150]

    elif tool in ("manim",):
        enriched_config["concept"] = content[:200]
        enriched_config["subject"] = subject

    # ── Chemistry steps: try molecule viewer first ───────────────────────
    if "chemistry" in subject.lower() and tool not in ("molecule", "molstar"):
        mol = _find_molecule(content)
        if mol:
            enriched_tool = "molecule"
            enriched_config = {"molecule": mol}

    step = dict(step)
    step["visualization"] = {"tool": enriched_tool, "config": enriched_config}
    return step


def enrich_all_steps(steps: list, subject: str, class_num: int) -> list:
    """
    Enrich visualization configs for all steps in a lesson.
    Called by the Orchestrator after step generation.
    """
    enriched = []
    for step in steps:
        enriched.append(enrich_step_visualization(step, subject, class_num))
    return enriched


# ── LLM-powered enrichment (optional, for complex cases) ────────────────────

def _llm_suggest_visualization(content: str, subject: str, class_num: int) -> Optional[dict]:
    """
    Ask the LLM to suggest the best visualization tool and config for a step.
    Only used when keyword matching fails and content is complex.

    Returns {"tool": "...", "config": {...}} or None.
    """
    try:
        from llm_router import route_completion

        prompt = f"""Given this lesson step content for Class {class_num} {subject}:
"{content[:300]}"

What visualization would help explain this? Reply with ONLY a JSON object:
{{"tool": "p5", "concept": "brief description of what to animate"}}

Available tools: p5 (animated illustration), geogebra (math graph), phet (physics/chemistry simulation), molecule (3D molecular viewer)
Choose the most appropriate. For p5, describe something visually interesting to animate.
JSON only:"""

        messages = [
            {"role": "system", "content": "You are a visualization expert. Reply with ONLY a JSON object, nothing else."},
            {"role": "user", "content": prompt},
        ]

        result = route_completion(messages, max_tokens=100, request_type="code")
        text = result.get("text", "").strip()

        # Parse response
        import json
        text = text.replace("```json", "").replace("```", "").strip()
        data = json.loads(text)
        if isinstance(data, dict) and "tool" in data:
            return data
    except Exception as e:
        print(f"[ToolAssistant] LLM suggestion failed: {e}", file=sys.stderr)

    return None
