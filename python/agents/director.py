"""
Director Agent — Orchestrates lesson plan generation.
Queries ChromaDB for NCERT chapter context, calls LLM, returns structured
lesson steps that match the TypeScript LessonStep interface.

Optimised for low-end laptops:
- Single LLM call for base lesson (was 1)
- Batched teacher rewrite: 1 call for ALL steps (was 5 separate calls)
- Skill enrichment: only for explain/summary steps, max 2 calls (was 5)
- Total: 3-4 LLM calls instead of 11 → ~70% less GPU/CPU load
- Lesson caching: same chapter served from cache for 7 days
"""

import json
import re
import sys
import os
import time
import hashlib
from pathlib import Path
from typing import Optional

# Ensure parent dir is in path when called from main.py
sys.path.insert(0, str(Path(__file__).parent.parent))

# ─── Lesson Cache ─────────────────────────────────────────────────────────────

CACHE_DIR = Path(os.environ.get("EDUVEX_CACHE_DIR", Path.home() / ".eduvex" / "lesson_cache"))
CACHE_MAX_AGE_DAYS = 7


def _cache_key(class_num: int, subject: str, chapter_index: int) -> str:
    raw = f"c{class_num}_{subject.lower()}_{chapter_index}"
    return hashlib.md5(raw.encode()).hexdigest()


def _get_cached_lesson(class_num: int, subject: str, chapter_index: int) -> Optional[dict]:
    """Return cached lesson if fresh enough, else None."""
    try:
        key = _cache_key(class_num, subject, chapter_index)
        path = CACHE_DIR / f"{key}.json"
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            cached_ts = data.get("cached_at", 0)
            age_days = (time.time() - cached_ts) / 86400
            if age_days < CACHE_MAX_AGE_DAYS:
                return data.get("lesson")
    except Exception:
        pass
    return None


def _save_cached_lesson(class_num: int, subject: str, chapter_index: int, lesson: dict) -> None:
    """Save lesson to disk cache."""
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        key = _cache_key(class_num, subject, chapter_index)
        path = CACHE_DIR / f"{key}.json"
        path.write_text(json.dumps({
            "cached_at": time.time(),
            "lesson": lesson,
        }, indent=2), encoding="utf-8")
    except Exception as e:
        print(f"[Director] Cache save failed: {e}", file=sys.stderr)


def cleanup_old_cache() -> int:
    """Remove cache files older than CACHE_MAX_AGE_DAYS. Returns count removed."""
    removed = 0
    try:
        if not CACHE_DIR.exists():
            return 0
        for f in CACHE_DIR.glob("*.json"):
            try:
                data = json.loads(f.read_text(encoding="utf-8"))
                age_days = (time.time() - data.get("cached_at", 0)) / 86400
                if age_days > CACHE_MAX_AGE_DAYS:
                    f.unlink()
                    removed += 1
            except Exception:
                f.unlink()  # corrupt file
                removed += 1
    except Exception:
        pass
    return removed


# ─── Prompt template ─────────────────────────────────────────────────────────

DIRECTOR_SYSTEM_PROMPT = """You are Vex, an NCERT AI tutor. Output ONLY a JSON object, nothing else.

JSON schema (strict):
{"chapter":"<title>","subject":"<subject>","steps":[{"stepIndex":0,"totalSteps":7,"type":"explain","content":"<text>","visualization":null}]}

Rules:
- Exactly 7 steps. stepIndex: 0-6. totalSteps: 7 always.
- Follow this EXACT pedagogical flow:
  Step 0: type="explain" — Introduce the topic warmly, connect to real life.
  Step 1: type="explain" — Teach the core concept in detail with examples.
  Step 2: type="interact" — Ask an open discussion question to gauge understanding (let's think together).
  Step 3: type="quiz" — Multiple-choice question testing the concept just taught.
  Step 4: type="explain" — Teach the next sub-topic or go deeper. If the student struggled, revisit from a simpler angle.
  Step 5: type="quiz" — Another quiz, slightly harder or on the second sub-topic.
  Step 6: type="summary" — Summarize everything learned, give a mnemonic or quick-recall tip.
- visualization: ALWAYS include {"tool":"p5","config":{}} on EVERY explain step (0, 1, 4) and the summary step (6).
  This generates an animated illustration — works for ALL subjects (stories, scenes, diagrams, timelines, maps, etc.).
  For Math steps, you may use {"tool":"geogebra","config":{}} instead.
  For Physics/Chemistry, you may use {"tool":"phet","config":{}} instead.
  Set visualization to null ONLY for quiz and interact steps.
- content: friendly, direct, use Indian examples, 2-4 sentences per step.
  For "interact" steps: ask a thought-provoking question that the student can answer in their own words.
  For "quiz" steps: ALWAYS write exactly this format: the question text followed by:
    A) first option B) second option C) third option D) fourth option. Answer: X
    where X is the correct letter (A/B/C/D). Include a brief explanation after.
- NO markdown. NO text outside the JSON object. Output starting with { ending with }
"""


# ─── Helpers ─────────────────────────────────────────────────────────────────

def _extract_json(text: str) -> Optional[dict]:
    """Extract and parse the first JSON object from an LLM response."""
    text = text.strip()
    # Strip common markdown code fences
    text = re.sub(r'^```(?:json)?\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'\s*```$', '', text, flags=re.MULTILINE)
    # Try direct parse
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    # Find the first {...} block
    match = re.search(r'\{[\s\S]+\}', text)
    if match:
        try:
            return json.loads(match.group())
        except json.JSONDecodeError:
            pass
    return None


def _fix_steps(steps: list, chapter_title: str, subject: str) -> list:
    """Normalise step indices and ensure required fields exist.
    Also fix empty/too-short content (common with small models)."""
    total = len(steps)
    fixed = []
    viz_hint = _suggest_viz(subject)  # Get visualization tool for this subject
    for i, step in enumerate(steps):
        content = step.get("content", "") or ""
        step_type = step.get("type", "explain")
        # If content is too short, fill with a sensible default
        if len(content.strip()) < 10:
            if step_type == "quiz":
                content = (
                    f"Quick check on {chapter_title}: "
                    f"Which concept from this lesson do you remember best? "
                    f"A) The first key idea B) The second key idea "
                    f"C) Both of them D) I need to review. Answer: C"
                )
            elif step_type == "interact":
                content = f"What do you already know about {chapter_title}? Share your thoughts!"
            elif step_type == "summary":
                content = f"Great work! We covered the key ideas of {chapter_title} in {subject}. Review this lesson anytime."
            else:
                content = f"Let's continue learning about {chapter_title}."
        # Auto-attach visualization hints for explain/summary steps
        step_viz = step.get("visualization") or None
        if not step_viz and viz_hint and step_type in ("explain", "summary"):
            step_viz = viz_hint
        fixed.append({
            "stepIndex":   i,
            "totalSteps":  total,
            "type":        step_type,
            "content":     content,
            "visualization": step_viz,
        })
    return fixed


def _suggest_viz(subject: str) -> Optional[dict]:
    """Suggest a default visualization tool for a subject.

    Every subject now gets a visual — non-STEM subjects get AI-generated
    p5.js animated illustrations via OpenClaw.
    """
    subj = subject.lower()
    if any(k in subj for k in ("math", "calculus", "algebra", "geometry", "trigon")):
        return {"tool": "p5", "config": {}}  # ToolAssistant will try geogebra or fall back to p5
    if any(k in subj for k in ("physics", "force", "motion", "electric", "wave", "optics")):
        return {"tool": "phet", "config": {}}  # ToolAssistant will find the right sim slug
    if any(k in subj for k in ("chemistry", "reaction", "molecule", "element")):
        return {"tool": "molecule", "config": {}}  # ToolAssistant will find the molecule name
    # All other subjects (English, Hindi, EVS, History, Geography, etc.)
    # get an AI-generated p5.js animated illustration
    return {"tool": "p5", "config": {}}


# ─── Core generation function ─────────────────────────────────────────────────

def generate_lesson(
    class_num:     int,
    subject:       str,
    chapter_index: int,
    chapter_title: str = "",
    on_progress=None,   # Optional[Callable[[str, int], None]] — stage label + 0-99 pct
    force_refresh: bool = False,   # skip cache
) -> dict:
    """
    Generate a full lesson plan for a chapter using RAG + LLM.
    Returns a dict with keys: chapter, subject, steps, rag_used, model_used.

    Optimised pipeline (3-4 LLM calls instead of 11):
      Call 1: Director LLM → raw lesson JSON
      Call 2: Batched Teacher rewrite → all steps in one prompt
      Call 3-4: Skill agents → only for explain/summary steps (max 2)

    on_progress(stage: str, pct: int) is called at each major stage so the
    frontend SSE endpoint can stream real progress to the user.
    """
    t_start = time.time()
    _timings = {}  # track per-stage times for ETA

    def _emit(stage: str, pct: int, detail: str = "") -> None:
        if callable(on_progress):
            try:
                elapsed = time.time() - t_start
                # ETA estimate based on progress so far
                if pct > 5:
                    eta_total = elapsed / (pct / 100.0)
                    eta_remaining = max(0, eta_total - elapsed)
                    eta_str = f" (~{int(eta_remaining)}s remaining)"
                else:
                    eta_str = ""
                full_stage = f"{stage}{' — ' + detail if detail else ''}{eta_str}"
                on_progress(full_stage, pct)
            except Exception:
                pass

    from vault.chroma_store import query_chapter, query_subject
    from llm_router import route_completion

    # ── 0. Check cache first ─────────────────────────────────────────────────
    if not force_refresh:
        _emit("Checking lesson cache…", 5)
        cached = _get_cached_lesson(class_num, subject, chapter_index)
        if cached:
            _emit("Loading cached lesson (OK)", 95, "instant load")
            return cached

    _emit("Starting AI lesson generation…", 8, "preparing pipeline")

    # ── 1. Retrieve NCERT context via RAG ────────────────────────────────────
    _emit("Querying NCERT vault…", 15, "searching textbook database")
    t_rag = time.time()
    chunks: list[dict] = []

    try:
        if chapter_index >= 1:
            chunks = query_chapter(
                class_num, subject, chapter_index,
                f"{chapter_title} key concepts definitions examples",
                top_k=8,
            )

        if not chunks:
            chunks = query_subject(
                class_num, subject,
                f"chapter {chapter_index} {chapter_title}",
                top_k=8,
            )
    except Exception as rag_err:
        print(f"[Director] RAG query failed (falling back): {rag_err}", file=sys.stderr)
        chunks = []

    _timings["rag"] = time.time() - t_rag
    has_context = bool(chunks)
    context_text = "\n\n---\n\n".join(c["text"] for c in chunks) if chunks else ""

    _emit("AI is reading your textbook…", 25, f"found {len(chunks)} relevant passages")

    # ── 2. Build user prompt ─────────────────────────────────────────────────
    title_str = chapter_title or f"Chapter {chapter_index}"

    if has_context:
        trimmed = context_text[:2500]
        user_prompt = (
            f'Create a 7-step NCERT lesson for Class {class_num} {subject}, '
            f'Chapter {chapter_index}: "{title_str}".\n'
            f'Use these textbook excerpts:\n{trimmed}\n'
            'Return the JSON object now:'
        )
    else:
        user_prompt = (
            f'Create a 7-step NCERT lesson for Class {class_num} {subject}, '
            f'Chapter {chapter_index}: "{title_str}".\n'
            'Use your NCERT knowledge. Return the JSON object now:'
        )

    messages = [
        {"role": "system", "content": DIRECTOR_SYSTEM_PROMPT},
        {"role": "user",   "content": user_prompt},
    ]

    # ── 3. Call LLM for base lesson ──────────────────────────────────────────
    _emit("Crafting lesson structure…", 35, "LLM call 1/3 — generating lesson plan")
    t_llm1 = time.time()
    llm_result = route_completion(messages, max_tokens=2048, request_type="general")
    raw_text   = llm_result.get("text", "")
    model_used = llm_result.get("model_used", "unknown")
    _timings["llm1"] = time.time() - t_llm1

    # ── 4. Parse JSON ─────────────────────────────────────────────────────────
    _emit("Extracting lesson steps…", 50, "parsing AI response")
    lesson = _extract_json(raw_text)

    if lesson and isinstance(lesson.get("steps"), list) and len(lesson["steps"]) >= 2:
        steps = _fix_steps(lesson["steps"], title_str, subject)

        # ── 5. BATCHED Teacher personality (1 LLM call for all steps) ────────
        _emit("Adding teacher personality…", 58, "LLM call 2/3 — making lesson warm & engaging")
        t_teacher = time.time()
        try:
            steps = _batched_teacher_rewrite(steps, subject, class_num)
        except Exception as te_err:
            print(f"[Director] Teacher personality skipped: {te_err}", file=sys.stderr)
        _timings["teacher"] = time.time() - t_teacher
        # Short cooling pause to reduce thermal load
        time.sleep(0.3)

        # ── 6. Skill enrichment (only explain/summary, max 2 calls) ──────────
        _emit("Adding subject expertise…", 75, "LLM call 3/3 — enriching with domain knowledge")
        t_skill = time.time()
        try:
            from agents.skill_agents import enhance_with_skill
            enriched_count = 0
            for i, s in enumerate(steps):
                if enriched_count >= 2:
                    break  # Cap at 2 skill calls to save resources
                if s.get("type") in ("explain", "summary"):
                    _emit("Adding subject expertise…", 75 + enriched_count * 5,
                           f"enriching step {i+1}/{len(steps)}")
                    steps[i] = enhance_with_skill(s, subject, class_num)
                    enriched_count += 1
                    time.sleep(0.2)  # cooling pause
        except Exception as sk_err:
            print(f"[Director] Skill enrichment skipped: {sk_err}", file=sys.stderr)
        _timings["skill"] = time.time() - t_skill

        total_time = time.time() - t_start
        _emit("Finalising lesson…", 92, f"generated in {total_time:.1f}s")

        result = {
            "chapter":    lesson.get("chapter", title_str),
            "subject":    lesson.get("subject", subject),
            "steps":      steps,
            "rag_used":   has_context,
            "model_used": model_used,
            "generation_time_s": round(total_time, 1),
            "timings": {k: round(v, 1) for k, v in _timings.items()},
        }

        # Cache the lesson
        _save_cached_lesson(class_num, subject, chapter_index, result)

        return result

    # ── 7. Fallback if LLM/JSON fails ────────────────────────────────────────
    _emit("Using fallback lesson…", 90, "AI output wasn't parseable")
    return _fallback_lesson(class_num, subject, chapter_index, title_str, has_context, model_used)


def _batched_teacher_rewrite(steps: list, subject: str, class_num: int) -> list:
    """
    Rewrite ALL lesson steps in a single LLM call instead of 5 separate calls.
    This reduces GPU load by ~80% for the teacher enhancement phase.
    """
    from llm_router import route_completion
    from agents.teacher import TEACHER_SYSTEMS, get_student_lang

    lang = get_student_lang()
    system_prompt = TEACHER_SYSTEMS.get(lang, TEACHER_SYSTEMS["en"])

    # Build a single prompt with all steps
    steps_text = ""
    rewritable_indices = []
    for i, step in enumerate(steps):
        if step.get("type") == "quiz" or len(step.get("content", "")) < 30:
            continue  # skip quiz and very short steps
        rewritable_indices.append(i)
        steps_text += f"\n---STEP {i}---\nType: {step['type']}\n{step['content']}\n"

    if not rewritable_indices:
        return steps

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": (
            f"Subject: {subject}, Class {class_num}\n"
            f"Rewrite each step below in a warm, friendly teacher tone. "
            f"Keep each step concise (max 4 sentences). "
            f"Return each rewrite prefixed with the STEP number like:\n"
            f"---STEP 0---\n[rewritten]\n---STEP 1---\n[rewritten]\n\n"
            f"Steps to rewrite:{steps_text}"
        )},
    ]

    try:
        result = route_completion(messages, max_tokens=1200, request_type="explanation", language=lang)
        rewritten_text = result.get("text", "")

        # Parse the batched response back into individual steps
        for idx in rewritable_indices:
            pattern = rf'---STEP {idx}---\s*(.*?)(?=---STEP \d+---|$)'
            match = re.search(pattern, rewritten_text, re.DOTALL)
            if match:
                enhanced = match.group(1).strip()
                if enhanced and len(enhanced) > 20:
                    steps[idx] = dict(steps[idx])
                    steps[idx]["content"] = enhanced
                    steps[idx]["lang"] = lang
                    steps[idx]["model_used"] = result.get("model_used", "")
    except Exception as e:
        print(f"[Director] Batched teacher rewrite failed: {e}", file=sys.stderr)

    return steps


def _fallback_lesson(
    class_num: int,
    subject: str,
    chapter_index: int,
    title: str,
    rag_used: bool,
    model_used: str,
) -> dict:
    """Minimal valid lesson used when LLM is unavailable or returns bad JSON."""
    viz = _suggest_viz(subject)
    steps = [
        {
            "stepIndex": 0, "totalSteps": 7, "type": "explain",
            "content": (
                f"Welcome! Today we're studying **{title}** from Class {class_num} {subject}. "
                "I'll walk you through the key ideas step by step. Let's begin!"
            ),
            "visualization": viz,
        },
        {
            "stepIndex": 1, "totalSteps": 7, "type": "explain",
            "content": (
                f"Let's dive into {title} for Class {class_num} {subject}. "
                "This chapter builds on concepts you've already learned and introduces "
                "important new ideas. We'll go through the key points step by step. "
                "(Note: AI is summarising from general knowledge \u2014 download vault for NCERT-exact content.)"
            ),
            "visualization": viz,
        },
        {
            "stepIndex": 2, "totalSteps": 7, "type": "interact",
            "content": (
                f"Before we go deeper, tell me \u2014 what do you already know about {title}? "
                "Share anything that comes to mind. There's no wrong answer!"
            ),
            "visualization": None,
        },
        {
            "stepIndex": 3, "totalSteps": 7, "type": "quiz",
            "content": (
                f"Quick check: What is the main topic of Chapter {chapter_index} in {subject}? "
                f"A) {title} B) Something unrelated C) A topic from another chapter D) None of the above. "
                f"Answer: A"
            ),
            "visualization": None,
        },
        {
            "stepIndex": 4, "totalSteps": 7, "type": "explain",
            "content": (
                f"Great job! Now let's go deeper into {title}. "
                "The key ideas in this section connect to what you see in everyday life around you."
            ),
            "visualization": viz,
        },
        {
            "stepIndex": 5, "totalSteps": 7, "type": "quiz",
            "content": (
                f"Let's test your understanding: Which of these best describes a key concept from {title}? "
                "A) The first option B) The second option C) The correct concept D) None of these. "
                "Answer: C"
            ),
            "visualization": None,
        },
        {
            "stepIndex": 6, "totalSteps": 7, "type": "summary",
            "content": (
                f"Excellent work! Today we covered the fundamentals of {title} from Class {class_num} {subject}. "
                "Remember: understanding the 'why' behind each concept makes it easier to remember. "
                "Review this lesson anytime, and don't hesitate to ask me if something is unclear!"
            ),
            "visualization": viz,
        },
    ]
    return {
        "chapter":    title,
        "subject":    subject,
        "steps":      steps,
        "rag_used":   rag_used,
        "model_used": "fallback",
    }
