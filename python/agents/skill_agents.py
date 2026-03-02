"""
skill_agents.py — P7-06
Subject-specific specialist agents that enhance lesson steps with deep domain
expertise, alternative analogies, and specialised tools (Mol*, equation
balancing, timeline generation, etc.).

Usage:
    from agents.skill_agents import get_skill_agent, enhance_with_skill

    agent  = get_skill_agent("Chemistry")
    result = agent.enrich_step(step, class_num=11)
"""

import sys
import json
import re
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent.parent))


# ── Base Skill Agent ──────────────────────────────────────────────────────────

class BaseSkillAgent:
    """
    Each skill agent has:
      - a system prompt tuned for its subject
      - an enrich_step(step, class_num) method
      - optional specialised tools (e.g. equation balancer)
      - a request_type that determines LLM routing:
        'explanation' → granite3.2-vision:2b (default)
        'math'        → llama3.2:3b (best reasoning)
        'code'        → qwen2.5-coder:3b
    """
    subject: str = "General"
    system_prompt: str = ""
    emoji: str = "📚"
    request_type: str = "explanation"   # override in subclass for math/code routing

    def _llm(self, user_msg: str, max_tokens: int = 400) -> str:
        from llm_router import route_completion
        messages = [
            {"role": "system", "content": self.system_prompt},
            {"role": "user",   "content": user_msg},
        ]
        try:
            result = route_completion(messages, max_tokens=max_tokens, request_type=self.request_type)
            return result.get("text", "").strip()
        except Exception as e:
            print(f"[{self.__class__.__name__}] LLM error: {e}", file=sys.stderr)
            return ""

    def enrich_step(self, step: dict, class_num: int = 9) -> dict:
        """
        Return an enriched copy of `step` with a `skill_note` field containing
        extra domain expertise, or the original step on failure.
        """
        content = step.get("content", "")
        if not content or len(content) < 20:
            return step

        note = self._generate_note(content, class_num)
        if note:
            return {**step, "skill_note": note, "skill_agent": self.subject}
        return step

    def _generate_note(self, content: str, class_num: int) -> str:
        """Override in subclass for specialised enrichment."""
        raise NotImplementedError


# ── Chemistry Agent ───────────────────────────────────────────────────────────

class ChemistryAgent(BaseSkillAgent):
    subject = "Chemistry"
    emoji   = "⚗️"
    system_prompt = """You are an expert NCERT Chemistry teacher (Classes 8–12).
For the given lesson content, provide one of:
1. A balanced chemical equation (if relevant) — format as: EQUATION: ...
2. An IUPAC name/structure note — format as: IUPAC: ...
3. A memory trick for the content — format as: TRICK: ...
Return ONLY the annotation line, nothing else. Max 2 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} Chemistry lesson excerpt:\n{content[:500]}\n\n"
            "Provide a chemistry annotation (equation, IUPAC, or memory trick):"
        )
        return self._llm(user, max_tokens=120)

    def balance_equation(self, equation: str) -> dict:
        """
        Attempt to balance a simple chemical equation string.
        Returns { ok, balanced, steps } — uses LLM for complex cases.
        """
        user = (
            f"Balance this chemical equation step-by-step:\n{equation}\n\n"
            "Return JSON: {\"balanced\": \"...\", \"steps\": [\"...\"]}"
        )
        raw = self._llm(user, max_tokens=200)
        try:
            m = re.search(r'\{.*\}', raw, re.DOTALL)
            if m:
                return {"ok": True, **json.loads(m.group())}
        except Exception:
            pass
        return {"ok": False, "balanced": equation, "steps": []}


# ── Biology Agent ─────────────────────────────────────────────────────────────

class BiologyAgent(BaseSkillAgent):
    subject = "Biology"
    emoji   = "🧬"
    system_prompt = """You are an expert NCERT Biology teacher (Classes 9–12).
For the given lesson content, provide ONE of:
- A labelled diagram description (as ASCII text) if the topic has a diagram
- A mnemonic for remembering a biological process or list
- A "real organism" example that illustrates the concept
Format: DIAGRAM: / MNEMONIC: / EXAMPLE: followed by the content.
Return ONLY the annotation. Max 3 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} Biology lesson:\n{content[:500]}\n\n"
            "Provide a biology annotation (diagram desc, mnemonic, or example):"
        )
        return self._llm(user, max_tokens=150)

    def get_molecule_id(self, name: str) -> Optional[str]:
        """
        Return a PubChem CID or ChEBI ID for Mol* rendering.
        Uses LLM knowledge only (no network call).
        """
        user = (
            f"What is the PubChem CID for: {name}?\n"
            "Return ONLY the integer CID (e.g. 5988), nothing else."
        )
        raw = self._llm(user, max_tokens=20)
        m = re.search(r'\d{3,8}', raw)
        return m.group() if m else None


# ── Physics Agent ─────────────────────────────────────────────────────────────

class PhysicsAgent(BaseSkillAgent):
    subject = "Physics"
    emoji   = "⚛️"
    request_type = "math"   # Physics numericals route to llama3.2:3b
    system_prompt = """You are an expert NCERT Physics teacher (Classes 9–12).
For the given lesson excerpt, do ONE of:
- Solve a sample numerical problem that arises from this topic (show formula + numbers)
  Format: NUMERICAL: [problem] → SOLUTION: [steps]
- State the dimensional formula of the key quantity
  Format: DIMENSION: [quantity] = [formula]
- Name real-world applications (max 2)
  Format: APPLICATIONS: [app1], [app2]
Return ONLY the annotation. Max 4 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} Physics lesson:\n{content[:500]}\n\n"
            "Provide a physics annotation (numerical, dimension, or application):"
        )
        return self._llm(user, max_tokens=180)

    def solve_numerical(self, problem: str, given: dict) -> dict:
        """Solve a physics numerical using LLM. Returns {solution, formula, answer}."""
        given_str = "\n".join(f"{k} = {v}" for k, v in given.items())
        user = (
            f"Solve this physics problem:\n{problem}\n\n"
            f"Given:\n{given_str}\n\n"
            'Return JSON: {"formula": "...", "solution": "...", "answer": "..."}'
        )
        raw = self._llm(user, max_tokens=250)
        try:
            m = re.search(r'\{.*\}', raw, re.DOTALL)
            if m:
                return {"ok": True, **json.loads(m.group())}
        except Exception:
            pass
        return {"ok": False, "solution": raw, "formula": "", "answer": ""}


# ── History Agent ─────────────────────────────────────────────────────────────

class HistoryAgent(BaseSkillAgent):
    subject = "History"
    emoji   = "🏛️"
    system_prompt = """You are an expert NCERT History/Social Studies teacher (Classes 6–12).
For the given lesson excerpt, provide ONE of:
- A compact timeline of key events (3–5 items)
  Format: TIMELINE: [year] — [event] | [year] — [event] | ...
- A map note identifying geographical locations mentioned
  Format: MAP: [location1] = [significance], [location2] = [significance]
- A causes-effects table for a historical event
  Format: CAUSES: ... EFFECTS: ...
Return ONLY the annotation. Max 5 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} History/SST lesson:\n{content[:500]}\n\n"
            "Provide a history annotation (timeline, map note, or causes-effects):"
        )
        return self._llm(user, max_tokens=200)

    def build_timeline(self, topic: str, class_num: int) -> list[dict]:
        """Return a list of {year, event} dicts for a topic."""
        user = (
            f"List the 5–8 most important historical events for NCERT Class {class_num} topic:\n"
            f"{topic}\n\n"
            'Return JSON array: [{"year": "...", "event": "..."}, ...]'
        )
        raw = self._llm(user, max_tokens=300)
        try:
            m = re.search(r'\[.*\]', raw, re.DOTALL)
            if m:
                return json.loads(m.group())
        except Exception:
            pass
        return []


# ── Mnemonics Agent ───────────────────────────────────────────────────────────

class MnemonicsAgent(BaseSkillAgent):
    subject = "Mnemonics"
    emoji   = "🧠"
    system_prompt = """You are a memory-technique specialist for Indian NCERT students.
For the given content, create ONE highly memorable mnemonic using:
- Acronym (e.g. ROYGBIV for rainbow colours)
- Story/narrative (short, vivid, silly story)
- Rhyme or song-line
Format: TYPE: [acronym/story/rhyme] → MNEMONIC: [the mnemonic]
Keep it ultra-short and student-friendly. Return ONLY the mnemonic line."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} lesson content:\n{content[:400]}\n\n"
            "Create a memorable mnemonic to help the student remember this:"
        )
        return self._llm(user, max_tokens=100)

    def generate_for_list(self, items: list[str]) -> str:
        """Create a mnemonic acronym/story for a list of items."""
        items_str = ", ".join(items)
        user = (
            f"Create a mnemonic to remember these items in order:\n{items_str}\n\n"
            "Return ONLY the mnemonic text."
        )
        return self._llm(user, max_tokens=80)


# ── Mathematics Agent ─────────────────────────────────────────────────────────

class MathAgent(BaseSkillAgent):
    subject = "Mathematics"
    emoji   = "📐"
    request_type = "math"   # routes to llama3.2:3b for stronger reasoning
    system_prompt = """You are an expert NCERT Mathematics teacher (Classes 6–12).
For the given lesson excerpt, do ONE of:
- State the key formula and define every variable
  Format: FORMULA: [formula] where [variables]
- Provide a step-by-step worked example with actual numbers
  Format: EXAMPLE: Problem → Step 1 → Step 2 → Answer
- Identify the common mistake students make on this topic
  Format: PITFALL: [mistake] → CORRECT: [how to avoid]
Return ONLY the annotation. Max 5 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} Mathematics lesson:\n{content[:500]}\n\n"
            "Provide a math annotation (formula, worked example, or common pitfall):"
        )
        return self._llm(user, max_tokens=200)

    def solve_step_by_step(self, problem: str) -> dict:
        """Solve a math problem step-by-step. Returns {steps, answer}."""
        user = (
            f"Solve step-by-step:\n{problem}\n\n"
            'Return JSON: {"steps": ["Step 1: ...", "Step 2: ..."], "answer": "..."}'
        )
        raw = self._llm(user, max_tokens=300)
        try:
            m = re.search(r'\{.*\}', raw, re.DOTALL)
            if m:
                return {"ok": True, **json.loads(m.group())}
        except Exception:
            pass
        return {"ok": False, "steps": [], "answer": raw}


# ── Economics Agent ───────────────────────────────────────────────────────────

class EconomicsAgent(BaseSkillAgent):
    subject = "Economics"
    emoji   = "📊"
    system_prompt = """You are an expert NCERT Economics teacher (Classes 9–12).
For the given lesson excerpt, do ONE of:
- Define the key economic term with an Indian economy example
  Format: TERM: [term] → DEFINITION: ... INDIA EXAMPLE: ...
- Draw a simple demand/supply curve description (ASCII art OK)
  Format: GRAPH: [description of the curve and axes]
- State causes and effects for an economic event
  Format: CAUSES: ... | EFFECTS: ...
Return ONLY the annotation. Max 4 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} Economics lesson:\n{content[:500]}\n\n"
            "Provide an economics annotation (term definition, graph, or causes-effects):"
        )
        return self._llm(user, max_tokens=180)


# ── Geography Agent ───────────────────────────────────────────────────────────

class GeographyAgent(BaseSkillAgent):
    subject = "Geography"
    emoji   = "🗺️"
    system_prompt = """You are an expert NCERT Geography teacher (Classes 6–12).
For the given lesson excerpt, do ONE of:
- Identify key locations with their significance
  Format: MAP: [location] — [significance] (repeat per location, max 3)
- Explain a physical/human geography process (water cycle, urbanisation, etc.)
  Format: PROCESS: [name] → [step1] → [step2] → [step3]
- State a data fact from NCERT India maps or statistics
  Format: FACT: [statistic or geographic fact]
Return ONLY the annotation. Max 4 lines."""

    def _generate_note(self, content: str, class_num: int) -> str:
        user = (
            f"Class {class_num} Geography lesson:\n{content[:500]}\n\n"
            "Provide a geography annotation (map locations, process, or data fact):"
        )
        return self._llm(user, max_tokens=180)


# ── Registry ──────────────────────────────────────────────────────────────────

_REGISTRY: dict[str, type[BaseSkillAgent]] = {
    "chemistry":   ChemistryAgent,
    "biology":     BiologyAgent,
    "physics":     PhysicsAgent,
    "history":     HistoryAgent,
    "mnemonics":   MnemonicsAgent,
    "mathematics": MathAgent,
    "math":        MathAgent,
    "economics":   EconomicsAgent,
    "geography":   GeographyAgent,
    # aliases
    "social":      HistoryAgent,
    "sst":         HistoryAgent,
    "polsci":      HistoryAgent,
    "civics":      HistoryAgent,
    "science":     BiologyAgent,   # general science → biology as base
}

_instances: dict[str, BaseSkillAgent] = {}


def get_skill_agent(subject: str) -> Optional[BaseSkillAgent]:
    """Return a singleton skill agent for the given subject, or None."""
    key = subject.lower()
    if key not in _REGISTRY:
        return None
    if key not in _instances:
        _instances[key] = _REGISTRY[key]()
    return _instances[key]


def enhance_with_skill(step: dict, subject: str, class_num: int = 9) -> dict:
    """
    Run the appropriate skill agent on a step if one exists for the subject.
    Safe; always returns a step dict.
    """
    agent = get_skill_agent(subject)
    if agent is None:
        return step
    try:
        return agent.enrich_step(step, class_num)
    except Exception as e:
        print(f"[SkillAgent] {subject} enrichment failed: {e}", file=sys.stderr)
        return step
