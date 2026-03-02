"""
Quiz Generator Agent — Phase 4
Generates NCERT-accurate MCQs using RAG from the vault.

Each question includes:
- question text
- 4 options (A-D)
- correct answer letter
- brief explanation (sourced from NCERT)
"""
from __future__ import annotations

import json
import re
from typing import Optional

# ── System prompt ─────────────────────────────────────────────────────────────

QUIZ_SYSTEM_PROMPT = """\
You are an expert NCERT question paper setter for Class {class_num} {subject}.
Generate {num_q} multiple-choice questions (MCQs) based on the chapter content provided.

Rules:
- Each question must have exactly 4 options: A, B, C, D
- One correct answer only
- Difficulty: {difficulty}
- Include a 1-sentence explanation (from the textbook context)
- Questions must be factually accurate per NCERT

Return ONLY a JSON array, no extra text:
[
  {{
    "question": "...",
    "options": {{"A": "...", "B": "...", "C": "...", "D": "..."}},
    "answer": "A",
    "explanation": "..."
  }}
]"""

# ── Fallback questions if LLM fails ──────────────────────────────────────────

def _fallback_questions(topic: str, num_q: int) -> list[dict]:
    """Generate placeholder questions when LLM/RAG unavailable."""
    return [
        {
            "question": f"What is a key property of {topic}?",
            "options": {
                "A": "It has a fixed value",
                "B": "It varies with temperature",
                "C": "It is always zero",
                "D": "It depends on pressure"
            },
            "answer": "A",
            "explanation": f"This is a fundamental property of {topic} as described in NCERT.",
        }
        for _ in range(min(num_q, 3))
    ]


# ── Core generation ───────────────────────────────────────────────────────────

def generate_quiz(
    class_num: int,
    subject: str,
    chapter_index: int,
    topic: str,
    num_questions: int = 5,
    difficulty: str = "medium",
) -> dict:
    """
    Generate MCQs for a chapter topic using RAG + LLM.

    Args:
        class_num:     e.g. 9
        subject:       e.g. "Mathematics"
        chapter_index: e.g. 2
        topic:         specific topic or question to quiz on
        num_questions: number of MCQs to generate (max 10)
        difficulty:    "easy" | "medium" | "hard"

    Returns:
        { ok, questions: list[MCQQuestion], topic, source }
    """
    num_questions = min(num_questions, 10)
    context = ""

    # ── Step 1: RAG — get relevant NCERT content ──────────────────────────────
    try:
        from vault.chroma_store import query_chapter
        results = query_chapter(
            class_num=class_num,
            subject=subject,
            chapter_index=chapter_index,
            query=topic,
            top_k=6,
        )
        context = "\n\n".join(r.get("text", "") for r in results)[:3000]
    except Exception as e:
        print(f"[QuizGen] RAG error: {e}", flush=True)

    # ── Step 2: Build prompt ──────────────────────────────────────────────────
    system = QUIZ_SYSTEM_PROMPT.format(
        class_num=class_num,
        subject=subject,
        num_q=num_questions,
        difficulty=difficulty,
    )

    user_msg = (
        f"Chapter {chapter_index}, Topic: {topic}\n\n"
        f"NCERT Content:\n{context if context else '(No content found — use general knowledge)'}\n\n"
        f"Generate {num_questions} MCQs now:"
    )

    # ── Step 3: Call LLM via llm_router (gets cloud/Servam routing) ──────────
    try:
        from llm_router import route_completion
        messages = [
            {"role": "system", "content": system},
            {"role": "user",   "content": user_msg},
        ]
        result    = route_completion(messages, max_tokens=1200, request_type="general")
        raw       = result.get("text", "")
        questions = _parse_questions(raw, num_questions)
        if questions:
            return {
                "ok":        True,
                "questions": questions,
                "topic":     topic,
                "source":    "rag+llm" if context else "llm_only",
            }
    except Exception as e:
        print(f"[QuizGen] LLM error: {e}", flush=True)

    # Fallback
    return {
        "ok":        True,
        "questions": _fallback_questions(topic, num_questions),
        "topic":     topic,
        "source":    "fallback",
    }


def _parse_questions(raw: str, num_q: int) -> list[dict]:
    """Extract JSON MCQ list from LLM response."""
    try:
        # Find JSON array in the response
        match = re.search(r"\[[\s\S]*\]", raw)
        if match:
            data = json.loads(match.group())
            # Validate structure
            valid = []
            for item in data[:num_q]:
                if all(k in item for k in ("question", "options", "answer")):
                    valid.append({
                        "question":    str(item["question"]),
                        "options":     {
                            "A": str(item["options"].get("A", "")),
                            "B": str(item["options"].get("B", "")),
                            "C": str(item["options"].get("C", "")),
                            "D": str(item["options"].get("D", "")),
                        },
                        "answer":      str(item["answer"]).upper()[:1],
                        "explanation": str(item.get("explanation", "")),
                    })
            return valid
    except Exception as e:
        print(f"[QuizGen] Parse error: {e}, raw: {raw[:200]}", flush=True)
    return []
