"""
Remediation Agent — Adaptive re-teaching when a student is stuck.

When a student answers quiz questions wrong, this agent:
1. Diagnoses the specific misconception
2. Identifies if the gap is from a prerequisite topic (possibly from a lower class)
3. Generates a targeted re-explanation at the right level
4. Produces a simpler follow-up question to rebuild confidence

The flow is: wrong answer → diagnose → re-teach → simpler quiz → move on.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))


def diagnose_and_remediate(
    question: str,
    student_answer: str,
    correct_answer: str,
    explanation: str,
    subject: str,
    class_num: int,
    chapter_index: int = 1,
    consecutive_wrong: int = 1,
    topic_context: str = "",
) -> dict:
    """
    Diagnose why a student got a question wrong and generate remedial content.

    Args:
        question:         The quiz question they got wrong
        student_answer:   What the student chose
        correct_answer:   The correct answer
        explanation:      The static explanation (from quiz generator)
        subject:          e.g. "Science"
        class_num:        e.g. 7
        chapter_index:    Current chapter
        consecutive_wrong: How many in a row they've gotten wrong
        topic_context:    Current lesson step content for context

    Returns:
        {
            "diagnosis":        str,   # What misconception was identified
            "prerequisite":     str|None,  # If the gap is from a lower class
            "remedial_content": str,   # Re-explanation at appropriate level
            "follow_up_quiz":   dict|None, # Simpler MCQ to rebuild confidence
            "level_dropped":    bool,  # Whether we went to a lower class level
        }
    """
    from llm_router import route_completion

    # Determine how far back to go based on consecutive wrong answers
    level = class_num
    if consecutive_wrong >= 3:
        level = max(1, class_num - 2)  # Go back 2 classes
    elif consecutive_wrong >= 2:
        level = max(1, class_num - 1)  # Go back 1 class

    level_dropped = level < class_num

    # Build the diagnosis + remediation prompt
    system_prompt = f"""You are Vex, an expert NCERT tutor who specializes in finding WHY students get stuck.

You are helping a Class {class_num} student studying {subject}, Chapter {chapter_index}.
The student has gotten {consecutive_wrong} question(s) wrong in a row.

Your job:
1. DIAGNOSE: Figure out the specific misconception or knowledge gap.
2. CHECK PREREQUISITES: Determine if the student is missing a concept from Class {level} or earlier.
3. RE-TEACH: Explain the concept starting from the level the student actually understands.
   - Use simple language appropriate for Class {level}.
   - Give a concrete Indian daily-life example.
   - Build up to the actual concept step by step.
4. FOLLOW-UP: Create ONE easy MCQ (easier than the original) to rebuild confidence.

Output ONLY a JSON object:
{{
  "diagnosis": "<what misconception the student likely has>",
  "prerequisite": "<prerequisite topic from Class X if relevant, else null>",
  "remedial_content": "<your re-explanation, 3-5 sentences, warm and encouraging>",
  "follow_up_quiz": {{
    "question": "<simpler MCQ>",
    "options": {{"A": "...", "B": "...", "C": "...", "D": "..."}},
    "answer": "<A/B/C/D>",
    "explanation": "<why this is correct>"
  }}
}}"""

    user_prompt = f"""The student got this wrong:

Question: {question}
Student's answer: {student_answer}
Correct answer: {correct_answer}
Explanation: {explanation}
{"Topic context: " + topic_context if topic_context else ""}

Diagnose the misconception and re-teach at Class {level} level. Return JSON only."""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    try:
        result = route_completion(messages, max_tokens=800, request_type="explanation")
        raw_text = result.get("text", "")

        # Parse JSON response
        import json
        import re

        raw_text = raw_text.strip()
        raw_text = re.sub(r'^```(?:json)?\s*', '', raw_text, flags=re.MULTILINE)
        raw_text = re.sub(r'\s*```$', '', raw_text, flags=re.MULTILINE)

        try:
            parsed = json.loads(raw_text)
        except json.JSONDecodeError:
            match = re.search(r'\{[\s\S]+\}', raw_text)
            parsed = json.loads(match.group()) if match else None

        if parsed and "remedial_content" in parsed:
            return {
                "diagnosis": parsed.get("diagnosis", ""),
                "prerequisite": parsed.get("prerequisite"),
                "remedial_content": parsed["remedial_content"],
                "follow_up_quiz": parsed.get("follow_up_quiz"),
                "level_dropped": level_dropped,
                "model_used": result.get("model_used", "unknown"),
            }
    except Exception as e:
        print(f"[Remediation] LLM call failed: {e}", file=sys.stderr)

    # Fallback: basic re-explanation
    return {
        "diagnosis": f"Student may be confused about the concept in: {question[:80]}",
        "prerequisite": None,
        "remedial_content": (
            f"Let's take a step back. The correct answer is '{correct_answer}'. "
            f"{explanation} "
            f"Don't worry — this is a tricky concept! Let me explain it differently. "
            f"Think about it like something you see in everyday life."
        ),
        "follow_up_quiz": None,
        "level_dropped": False,
        "model_used": "fallback",
    }
