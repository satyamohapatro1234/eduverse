"""
Doubt Engine — Phase 6 doubt resolution system.
4 escalating strategies: re-explain → analogy → example → Socratic.
6 doubt types (A-F): conceptual, step-zoom, example-request, prerequisite, curiosity, debate.
Uses RAG to find related content, then calls LLM with the chosen strategy.
Online escalation when strategy attempts >= 4: routes to cloud LLM.
"""

import sys
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent.parent))

# ── Doubt types (Phase 6) ─────────────────────────────────────────────────────

DOUBT_TYPES = {
    "A": {
        "name":  "Conceptual",
        "desc":  "Student doesn't understand the core concept",
        "hint":  "Re-explain from first principles using a simpler mental model",
    },
    "B": {
        "name":  "Step Zoom",
        "desc":  "Student is lost at a specific step or derivation",
        "hint":  "Show the specific step in slow motion with every sub-step visible",
    },
    "C": {
        "name":  "Example Request",
        "desc":  "Student wants a worked example or practice problem",
        "hint":  "Provide a concrete numeric worked example matching NCERT style",
    },
    "D": {
        "name":  "Prerequisite Gap",
        "desc":  "Student lacks foundational knowledge needed for this concept",
        "hint":  "Quickly fill the prerequisite gap then bridge back to current topic",
    },
    "E": {
        "name":  "Curiosity",
        "desc":  "Student is curious about extensions beyond the textbook",
        "hint":  "Satisfy curiosity with a fascinating real-world connection, keep it brief",
    },
    "F": {
        "name":  "Debate / Disagree",
        "desc":  "Student disagrees with or challenges the explanation",
        "hint":  "Acknowledge the student's view, then logically walk through why the explanation is correct",
    },
}


def classify_doubt(question: str, step: dict, subject: str = "") -> str:
    """
    Classify a student's doubt into type A-F using LLM.
    Falls back to 'A' (Conceptual) on any error.
    """
    from llm_router import route_completion

    type_list = "\n".join(f"  {k}: {v['name']} — {v['desc']}" for k, v in DOUBT_TYPES.items())
    step_content = step.get("content", "")[:300]

    prompt = (
        f"You are classifying a student's doubt. Lesson context:\n{step_content}\n\n"
        f"Student question: {question}\n\n"
        f"Doubt types:\n{type_list}\n\n"
        "Reply with just the single letter (A, B, C, D, E, or F) that best matches."
    )
    try:
        result = route_completion(
            [{"role": "user", "content": prompt}],
            max_tokens=5,
            request_type="doubt",
        )
        letter = result.get("text", "A").strip().upper()
        if letter and letter[0] in DOUBT_TYPES:
            return letter[0]
    except Exception as e:
        print(f"[DoubtEngine] classify failed: {e}", file=sys.stderr)
    return "A"


# ── Strategy prompts ──────────────────────────────────────────────────────────

STRATEGIES = {
    "reexplain": {
        "label": "Re-explanation",
        "system": (
            "You are Vex, a patient NCERT tutor. The student didn't understand an explanation. "
            "Re-explain the same concept using simpler language and shorter sentences. "
            "Avoid jargon. Max 4 sentences. Be encouraging. Return ONLY the explanation."
        ),
    },
    "analogy": {
        "label": "Analogy",
        "system": (
            "You are Vex. The student still doesn't understand. "
            "Explain using a vivid real-life analogy that an Indian student aged 12-18 can relate to "
            "(cricket, street food, local transport, Bollywood, etc.). "
            "Max 4 sentences. Return ONLY the analogy-based explanation."
        ),
    },
    "example": {
        "label": "Worked Example",
        "system": (
            "You are Vex. Give a clear worked example that demonstrates the concept step-by-step. "
            "Use simple numbers or real objects. Show each step on a new line. "
            "Max 8 lines. Return ONLY the worked example."
        ),
    },
    "socratic": {
        "label": "Socratic Questions",
        "system": (
            "You are Vex using the Socratic method. Ask 2-3 guiding questions that lead the student "
            "to discover the answer themselves. Questions should build on each other. "
            "Start each question on a new line with a number. Return ONLY the questions."
        ),
    },
}

# Type-specific system prompts (Phase 6)
TYPE_SYSTEMS: dict[str, str] = {
    "A": (
        "You are Vex. Build a conceptual ladder — start from the most basic idea the student "
        "certainly knows, then ascend step-by-step to the target concept. "
        "Max 5 steps. Be clear and encouraging."
    ),
    "B": (
        "You are Vex. Zoom into the exact step the student is confused about. "
        "Show every micro-step, making the implicit explicit. "
        "Use '→' arrows between sub-steps. Max 8 lines."
    ),
    "C": (
        "You are Vex. Provide a clear NCERT-style worked example with actual numbers. "
        "Label each step (Step 1, Step 2 ...). Apply the formula explicitly. "
        "End with the boxed final answer."
    ),
    "D": (
        "You are Vex. The student has a prerequisite gap. In 2-3 lines, explain the prerequisite "
        "concept simply. Then in 2-3 lines, bridge it back to the current topic."
    ),
    "E": (
        "You are Vex. Satisfy the student's curiosity with 1-2 fascinating real-world or science "
        "connections beyond the textbook. Keep it exciting but brief (3-4 sentences). "
        "End by gently returning focus to the lesson."
    ),
    "F": (
        "You are Vex. The student disagrees. Acknowledge their viewpoint respectfully, "
        "then walk through the logic clearly to show why the NCERT explanation is correct. "
        "Be diplomatic, not dismissive. Max 5 sentences."
    ),
}

STRATEGY_ORDER = ["reexplain", "analogy", "example", "socratic"]


# ── Core resolution ───────────────────────────────────────────────────────────

def resolve_doubt(
    question:     str,
    current_step: dict,
    subject:      str,
    class_num:    int,
    attempt:      int = 0,
    chapter_index: int = 1,
) -> dict:
    """
    Resolve a student's doubt using the appropriate strategy.

    Args:
        question:      The student's doubt/question text.
        current_step:  The current lesson step dict.
        subject:       e.g. "Mathematics"
        class_num:     e.g. 9
        attempt:       0-3, selects strategy from STRATEGY_ORDER.
        chapter_index: For RAG context retrieval.

    Returns:
        {
            "strategy": str,
            "response": str,
            "resolved": bool,    # true when attempt >= 3 (escalate)
            "next_attempt": int,
        }
    """
    from llm_router import route_completion

    # ── Online escalation after 4 failed attempts ─────────────────────────────
    if attempt >= 4:
        try:
            from llm_router import route_completion as cloud_call
            resp = cloud_call(
                [
                    {"role": "system", "content": "You are an expert NCERT tutor. Answer clearly and thoroughly."},
                    {"role": "user",   "content": f"Subject: {subject}, Class {class_num}\nQuestion: {question}"},
                ],
                max_tokens=600,
                force_cloud=True,
            )
            return {
                "strategy":    "cloud_escalation",
                "label":       "Expert Answer (Cloud)",
                "response":    resp.get("text", "").strip(),
                "resolved":    True,
                "next_attempt": attempt + 1,
                "doubt_type":  "A",
            }
        except Exception as e:
            print(f"[DoubtEngine] Cloud escalation failed: {e}", file=sys.stderr)

    # ── Classify doubt type ───────────────────────────────────────────────────
    doubt_type = "A"
    try:
        doubt_type = classify_doubt(question, current_step, subject)
    except Exception:
        pass

    # ── Pick strategy ─────────────────────────────────────────────────────────
    strategy_key = STRATEGY_ORDER[min(attempt, len(STRATEGY_ORDER) - 1)]
    strategy     = STRATEGIES[strategy_key]

    # Use type-specific system prompt if this is the first attempt
    system_prompt = TYPE_SYSTEMS.get(doubt_type, strategy["system"]) if attempt == 0 else strategy["system"]

    # ── Build context from RAG ────────────────────────────────────────────────
    rag_context = ""
    try:
        from vault.chroma_store import query_chapter
        chunks = query_chapter(class_num, subject, chapter_index, question, top_k=3)
        if chunks:
            rag_context = "\n\n".join(c["text"] for c in chunks)[:1500]
    except Exception as e:
        print(f"[DoubtEngine] RAG failed: {e}", file=sys.stderr)

    # ── Build user message ────────────────────────────────────────────────────
    step_content = current_step.get("content", "")

    user_msg = (
        f"Subject: {subject}, Class {class_num}\n"
        f"Current lesson content:\n{step_content[:600]}\n\n"
        f"Student's doubt ({DOUBT_TYPES[doubt_type]['name']}): {question}\n"
    )
    if rag_context:
        user_msg += f"\nNCERT context:\n{rag_context}\n"

    user_msg += f"\nApply the '{strategy['label']}' strategy to resolve this doubt:"

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user",   "content": user_msg},
    ]

    # ── Call LLM ─────────────────────────────────────────────────────────────
    response_text = ""
    try:
        result        = route_completion(messages, max_tokens=400)
        response_text = result.get("text", "").strip()
    except Exception as e:
        print(f"[DoubtEngine] LLM failed: {e}", file=sys.stderr)
        response_text = (
            f"Let me try a different explanation. {step_content[:200]}... "
            "Does that make more sense?"
        )

    if not response_text:
        response_text = (
            "Hmm, let me re-read the NCERT section with you. "
            f"The key idea here is: {step_content[:150]}."
        )

    next_attempt = attempt + 1
    resolved     = next_attempt >= len(STRATEGY_ORDER)

    return {
        "strategy":    strategy_key,
        "label":       strategy["label"],
        "response":    response_text,
        "resolved":    resolved,
        "next_attempt": next_attempt,
        "doubt_type":  doubt_type,
    }
