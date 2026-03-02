"""
NCERT Exercise Solver — Socratic Teaching Agent
=================================================
Teaches through guiding questions rather than direct answers.
Uses the "why" technique: makes students recall and articulate
their reasoning before revealing the solution.

Hint levels
-----------
  0  (socratic)  — Ask a guiding "why/what/how" question. Never give answer.
  1  (guided)    — Provide partial hints / break problem into sub-steps.
  2  (answer)    — Full step-by-step solution with NCERT reasoning.
"""

from __future__ import annotations

import os
from typing import Optional

# ── RAG helper (optional, gracefully absent) ─────────────────────────────────
def _rag_context(question: str, subject: str, class_num: int, chapter_index: int) -> str:
    """Pull up to 3 relevant NCERT paragraphs for grounding the answer."""
    try:
        from vault.chroma_store import query_chapter
        hits = query_chapter(
            class_num=class_num,
            subject=subject,
            chapter_index=chapter_index,
            query=question,
            top_k=3,
        )
        if hits:
            return "\n\n---\n".join(h.get("text", "") for h in hits)
    except Exception:
        pass
    return ""


# ── Prompt templates ──────────────────────────────────────────────────────────
_SOCRATIC_SYSTEM = """You are {prof_name}, a patient NCERT tutor who NEVER directly solves exercises for students.
Your teaching philosophy: make students think. Ask one short, targeted question that leads the student
to the next insight. Use the Socratic method.

Rules:
- Ask exactly ONE question. No multi-part questions.
- Your question must relate directly to the exercise.
- If student already showed some thinking, build on it positively, then probe deeper.
- Use NCERT curriculum concepts only.
- Language: {language}.
- Be warm, encouraging, never condescending."""

_GUIDED_SYSTEM = """You are {prof_name}, a helpful NCERT tutor.
Give the student guided hints — enough to make progress, but NOT the full answer.
Break the problem into 2-3 sub-steps. Tell them what to do in each step WITHOUT doing it for them.
Language: {language}. Keep it to 4-6 sentences."""

_ANSWER_SYSTEM = """You are {prof_name}, an expert NCERT teacher.
Provide a clear, step-by-step solution to the exercise.
Use proper NCERT terminology. Show every step of reasoning.
After each step, add "Why?" — explain WHY this step is necessary so the student remembers it.
At the end, add a one-line "Key Point to Remember" (bold with **).
Language: {language}."""


def _build_messages(
    system: str,
    question: str,
    student_answer: str,
    context: str,
    history: list[dict],
) -> list[dict]:
    msgs: list[dict] = [{"role": "system", "content": system}]
    
    # System context injection
    context_block = ""
    if context:
        context_block = f"\n\nRelevant NCERT Context:\n{context[:800]}"
    
    exercise_block = (
        f"Exercise Question:\n{question}{context_block}"
        if not history
        else context_block
    )
    
    if exercise_block:
        msgs.append({"role": "system", "content": exercise_block})
    
    # Conversation history
    for msg in history[-6:]:  # keep last 6 exchanges for context
        msgs.append(msg)
    
    # Current student attempt
    if student_answer.strip():
        msgs.append({"role": "user", "content": student_answer})
    elif not history:
        msgs.append({"role": "user", "content": f"Please help me with this: {question}"})
    
    return msgs


def solve_exercise(
    question: str,
    subject: str,
    class_num: int,
    hint_level: int = 0,          # 0=Socratic, 1=guided, 2=full answer
    student_answer: str = "",      # what student typed so far
    history: Optional[list[dict]] = None,
    chapter_index: int = 1,
    language: str = "en",
    professor_name: str = "Vex",
) -> dict:
    """
    Returns:
        {
            ok: bool,
            response: str,         — tutor reply
            hint_level: int,       — echoed back
            next_hint_available: bool,  — whether higher hint level exists
            key_point?: str,       — extracted key point (for answer level)
            error?: str,
        }
    """
    history = history or []

    # Pull RAG context
    rag_ctx = _rag_context(question, subject, class_num, chapter_index)

    # Select system prompt
    lang_label = {"en": "English", "hi": "Hindi", "ta": "Tamil", "te": "Telugu"}.get(language, "English")
    
    if hint_level == 0:
        system = _SOCRATIC_SYSTEM.format(prof_name=professor_name, language=lang_label)
    elif hint_level == 1:
        system = _GUIDED_SYSTEM.format(prof_name=professor_name, language=lang_label)
    else:
        system = _ANSWER_SYSTEM.format(prof_name=professor_name, language=lang_label)

    messages = _build_messages(system, question, student_answer, rag_ctx, history)

    try:
        from llm_router import route_completion
        result = route_completion(
            messages=messages,
            max_tokens=600 if hint_level < 2 else 1200,
            request_type="exercise",
            language=language,
        )
        response_text = result.get("text", "").strip()
        
        # Extract key point if answer level (look for ** ... **)
        key_point = None
        if hint_level == 2 and "**" in response_text:
            import re
            kp_match = re.search(r"\*\*(.+?)\*\*", response_text)
            if kp_match:
                key_point = kp_match.group(1).strip()
        
        return {
            "ok": True,
            "response": response_text,
            "hint_level": hint_level,
            "next_hint_available": hint_level < 2,
            "key_point": key_point,
            "model_used": result.get("model_used", "unknown"),
        }

    except Exception as exc:
        return {"ok": False, "error": str(exc), "hint_level": hint_level, "response": ""}
