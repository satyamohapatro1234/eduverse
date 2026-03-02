"""
Agent Orchestrator — Central coordinator for EduVex's multi-agent system.

Architecture:
  ┌───────────────────────────────────────────────────────────────┐
  │                    Agent Orchestrator                         │
  │  Manages the full progressive lesson delivery pipeline:      │
  │                                                               │
  │  Phase A: INSTANT textbook preview (no LLM, 0-2s)           │
  │  Phase B: BACKGROUND lesson generation (3-4 LLM calls)      │
  │  Phase C: PROGRESSIVE step delivery (steps stream in)        │
  │  Phase D: SMOOTH transition from preview → lesson            │
  └───────────────────────────────────────────────────────────────┘

Agent ↔ Model Assignment (routed via llm_router.route_completion):
  ┌─────────────────────┬──────────────────────┬────────────────────┐
  │ Agent               │ Model                │ request_type       │
  ├─────────────────────┼──────────────────────┼────────────────────┤
  │ Director (lessons)  │ granite3.2-vision:2b │ general            │
  │ Teacher (rewrite)   │ granite3.2-vision:2b │ explanation        │
  │ Skill (science)     │ granite3.2-vision:2b │ explanation        │
  │ Skill (math/STEM)   │ llama3.2:3b          │ math               │
  │ Code generation     │ qwen2.5-coder:3b     │ code               │
  │ Doubt (general)     │ granite3.2-vision:2b │ doubt              │
  │ Doubt (math)        │ llama3.2:3b          │ math               │
  │ Doubt (code)        │ qwen2.5-coder:3b     │ code               │
  └─────────────────────┴──────────────────────┴────────────────────┘

All agents share the same chapter context (ChromaDB chunks + metadata)
so they're always "on the same page" — literally.

System capability detection:
  - 4GB VRAM / 16GB RAM → max 1 model hot at a time, sequential pipeline
  - 8GB+ VRAM           → 2 models can run concurrently, parallel enrichment
"""

import json
import sys
import time
import os
import signal
import threading
from pathlib import Path
from typing import Optional, Callable, Generator
from dataclasses import dataclass, field

sys.path.insert(0, str(Path(__file__).parent.parent))


# ── System Capability Detection ──────────────────────────────────────────────

@dataclass
class SystemCapability:
    """Detected system resources → determines pipeline concurrency."""
    vram_gb: float = 4.0
    ram_gb: float = 16.0
    max_concurrent_models: int = 1       # 1 for ≤6GB VRAM, 2 for 8GB+
    max_skill_enrichments: int = 2       # cap expensive LLM calls
    cooling_pause_s: float = 0.3         # pause between LLM calls for thermals

    @classmethod
    def detect(cls) -> "SystemCapability":
        """Auto-detect system capability. Conservative defaults for laptops."""
        cap = cls()
        # Check VRAM from env (set by Electron main process or manually)
        vram = float(os.environ.get("GPU_VRAM_GB", "4"))
        cap.vram_gb = vram
        ram = float(os.environ.get("SYSTEM_RAM_GB", "16"))
        cap.ram_gb = ram

        if vram >= 8:
            cap.max_concurrent_models = 2
            cap.max_skill_enrichments = 4
            cap.cooling_pause_s = 0.1
        elif vram >= 6:
            cap.max_concurrent_models = 1
            cap.max_skill_enrichments = 3
            cap.cooling_pause_s = 0.2
        else:  # 4GB or less
            cap.max_concurrent_models = 1
            cap.max_skill_enrichments = 2
            cap.cooling_pause_s = 0.3

        return cap


# ── Chapter Context: shared across all agents ─────────────────────────────────

@dataclass
class ChapterContext:
    """Shared context that all agents can read. Ensures everyone stays on-topic."""
    class_num: int = 9
    subject: str = ""
    chapter_index: int = 0
    chapter_title: str = ""
    # RAG context — fetched once, shared by all
    rag_chunks: list = field(default_factory=list)
    rag_text: str = ""
    textbook_preview: str = ""      # raw textbook content for instant preview
    has_context: bool = False
    # Timing
    created_at: float = 0.0

    def to_dict(self) -> dict:
        return {
            "class_num": self.class_num,
            "subject": self.subject,
            "chapter_index": self.chapter_index,
            "chapter_title": self.chapter_title,
            "has_context": self.has_context,
            "preview_length": len(self.textbook_preview),
            "rag_chunks_count": len(self.rag_chunks),
        }


# ── Progressive Event Types ──────────────────────────────────────────────────

@dataclass
class ProgressEvent:
    """Events emitted during progressive lesson generation."""
    stage: str
    progress: int           # 0-100
    event_type: str = "progress"  # progress | preview | steps_raw | steps_enhanced | steps_final | done | error
    data: Optional[dict] = None

    def to_sse(self) -> str:
        payload = {
            "stage": self.stage,
            "progress": self.progress,
            "type": self.event_type,
        }
        if self.data:
            payload.update(self.data)
        return f"data: {json.dumps(payload)}\n\n"


# ── Math subject detection ────────────────────────────────────────────────────

MATH_SUBJECTS = {"mathematics", "math", "maths", "calculus", "algebra",
                 "geometry", "trigonometry", "statistics"}
STEM_SUBJECTS = MATH_SUBJECTS | {"physics", "chemistry", "biology", "science"}


def _is_math_subject(subject: str) -> bool:
    return subject.lower().strip() in MATH_SUBJECTS


def _is_stem_subject(subject: str) -> bool:
    return subject.lower().strip() in STEM_SUBJECTS


def _get_skill_request_type(subject: str) -> str:
    """Return the LLM router request_type for skill enrichment based on subject."""
    if _is_math_subject(subject):
        return "math"   # routes to llama3.2:3b
    return "explanation"  # routes to granite3.2-vision:2b


def _run_with_timeout(fn, timeout_s: int = 60, label: str = "LLM call"):
    """
    Run a callable in a thread with a timeout.
    Returns the result or raises TimeoutError.
    """
    result = [None]
    error = [None]

    def _worker():
        try:
            result[0] = fn()
        except Exception as e:
            error[0] = e

    t = threading.Thread(target=_worker, daemon=True)
    t.start()
    t.join(timeout=timeout_s)

    if t.is_alive():
        raise TimeoutError(f"{label} timed out after {timeout_s}s")
    if error[0]:
        raise error[0]
    return result[0]


# ── The Orchestrator ──────────────────────────────────────────────────────────

class AgentOrchestrator:
    """
    Coordinates all agents for a single lesson generation.

    Progressive delivery flow:
      1. fetch_textbook_preview() → instant, no LLM
      2. generate_progressive()   → yields ProgressEvents as steps become ready

    Usage:
        orch = AgentOrchestrator(class_num=10, subject="Physics", ...)
        preview = orch.fetch_textbook_preview()   # instant!
        for event in orch.generate_progressive():  # generator
            send_to_frontend(event)
    """

    def __init__(
        self,
        class_num: int,
        subject: str,
        chapter_index: int,
        chapter_title: str = "",
        force_refresh: bool = False,
    ):
        self.capability = SystemCapability.detect()
        self.force_refresh = force_refresh
        self.ctx = ChapterContext(
            class_num=class_num,
            subject=subject,
            chapter_index=chapter_index,
            chapter_title=chapter_title or f"Chapter {chapter_index}",
            created_at=time.time(),
        )
        self._timings: dict[str, float] = {}
        self._t_start = time.time()

    # ── Phase A: Instant Textbook Preview ─────────────────────────────────────

    def fetch_textbook_preview(self) -> dict:
        """
        Fetch raw textbook content from ChromaDB. NO LLM call needed.
        Returns in <2 seconds. This is what the student reads while
        the lesson generates in the background.

        Returns: {
            ok: bool,
            preview_text: str,        # raw textbook content
            chapter_title: str,
            chunks_count: int,
            subject: str,
        }
        """
        try:
            from vault.chroma_store import query_chapter, query_subject

            chunks = []
            # Try chapter-specific query first
            if self.ctx.chapter_index >= 1:
                chunks = query_chapter(
                    self.ctx.class_num,
                    self.ctx.subject,
                    self.ctx.chapter_index,
                    f"{self.ctx.chapter_title} introduction key concepts",
                    top_k=6,
                )

            # Fallback to subject-level search
            if not chunks:
                chunks = query_subject(
                    self.ctx.class_num,
                    self.ctx.subject,
                    f"chapter {self.ctx.chapter_index} {self.ctx.chapter_title}",
                    top_k=6,
                )

            self.ctx.rag_chunks = chunks
            self.ctx.has_context = bool(chunks)

            if chunks:
                # Build preview: first ~2000 chars of the textbook content
                full_text = "\n\n".join(c["text"] for c in chunks)
                self.ctx.rag_text = full_text
                self.ctx.textbook_preview = full_text[:2000]

                return {
                    "ok": True,
                    "preview_text": self.ctx.textbook_preview,
                    "chapter_title": self.ctx.chapter_title,
                    "chunks_count": len(chunks),
                    "subject": self.ctx.subject,
                    "class_num": self.ctx.class_num,
                }
            else:
                # No textbook content found — return a helpful placeholder
                placeholder = (
                    f"Welcome to {self.ctx.chapter_title}!\n\n"
                    f"This is Chapter {self.ctx.chapter_index} of Class {self.ctx.class_num} {self.ctx.subject}. "
                    f"Vex is preparing your personalised lesson — the AI tutor will explain "
                    f"each concept step by step.\n\n"
                    f"Tip: Download the NCERT vault for textbook-exact content."
                )
                self.ctx.textbook_preview = placeholder
                return {
                    "ok": True,
                    "preview_text": placeholder,
                    "chapter_title": self.ctx.chapter_title,
                    "chunks_count": 0,
                    "subject": self.ctx.subject,
                    "class_num": self.ctx.class_num,
                    "is_placeholder": True,
                }

        except Exception as e:
            print(f"[Orchestrator] Preview fetch failed: {e}", file=sys.stderr)
            return {
                "ok": False,
                "preview_text": f"Getting ready to teach {self.ctx.chapter_title}...",
                "chapter_title": self.ctx.chapter_title,
                "chunks_count": 0,
                "subject": self.ctx.subject,
                "class_num": self.ctx.class_num,
                "error": str(e),
            }

    # ── Phase B+C: Progressive Lesson Generation ─────────────────────────────

    def generate_progressive(self) -> Generator[ProgressEvent, None, None]:
        """
        Generator that yields ProgressEvents as the lesson pipeline progresses.

        Event sequence:
          1. preview    → textbook content (if not already fetched)
          2. progress   → cache check
          3. steps_raw  → base lesson steps from LLM call 1
          4. steps_enhanced → teacher-rewritten steps from LLM call 2
          5. steps_final → skill-enriched steps from LLM calls 3-4
          6. done       → final lesson object

        The frontend can start showing steps as soon as steps_raw arrives,
        then silently upgrade them when enhanced/final versions come in.
        """
        from agents.director import (
            _get_cached_lesson, _save_cached_lesson,
            _extract_json, _fix_steps, _suggest_viz,
            _batched_teacher_rewrite, _fallback_lesson,
            DIRECTOR_SYSTEM_PROMPT,
        )
        from llm_router import route_completion

        t_start = time.time()

        def _elapsed():
            return time.time() - t_start

        def _eta(pct):
            if pct > 5:
                total = _elapsed() / (pct / 100)
                return max(0, int(total - _elapsed()))
            return None

        # ── Step 0: Check cache ──────────────────────────────────────────────
        if not self.force_refresh:
            yield ProgressEvent("Checking lesson cache…", 5)
            cached = _get_cached_lesson(
                self.ctx.class_num, self.ctx.subject, self.ctx.chapter_index
            )
            if cached:
                # Enrich cached lesson's visualization configs (may be stale/empty)
                try:
                    from agents.tool_assistant import enrich_all_steps as _enrich_viz
                    if isinstance(cached.get("steps"), list):
                        cached["steps"] = _enrich_viz(cached["steps"], self.ctx.subject, self.ctx.class_num)
                except Exception:
                    pass
                yield ProgressEvent(
                    "Loaded from cache (OK)", 100,
                    event_type="done",
                    data={"ok": True, "lesson": cached, "cached": True}
                )
                return

        # ── Step 1: Fetch RAG context (reuse if preview already loaded) ──────
        eta = _eta(10)
        eta_str = f" (~{eta}s remaining)" if eta else ""
        yield ProgressEvent(f"Querying NCERT vault…{eta_str}", 15)

        if not self.ctx.rag_chunks:
            # Preview wasn't fetched yet, do it now
            self.fetch_textbook_preview()

        # Yield preview as an early event so frontend can show it
        if self.ctx.textbook_preview:
            yield ProgressEvent(
                "Textbook content ready — read while AI generates your lesson",
                18,
                event_type="preview",
                data={
                    "preview_text": self.ctx.textbook_preview,
                    "chapter_title": self.ctx.chapter_title,
                    "chunks_count": len(self.ctx.rag_chunks),
                }
            )

        self._timings["rag"] = _elapsed()

        # ── Step 2: Build prompt + LLM call 1 (base lesson) ─────────────────
        title_str = self.ctx.chapter_title
        context_text = self.ctx.rag_text

        if self.ctx.has_context:
            trimmed = context_text[:2500]
            user_prompt = (
                f'Create a 7-step NCERT lesson for Class {self.ctx.class_num} {self.ctx.subject}, '
                f'Chapter {self.ctx.chapter_index}: "{title_str}".\n'
                f'Use these textbook excerpts:\n{trimmed}\n'
                'Return the JSON object now:'
            )
        else:
            user_prompt = (
                f'Create a 7-step NCERT lesson for Class {self.ctx.class_num} {self.ctx.subject}, '
                f'Chapter {self.ctx.chapter_index}: "{title_str}".\n'
                'Use your NCERT knowledge. Return the JSON object now:'
            )

        messages = [
            {"role": "system", "content": DIRECTOR_SYSTEM_PROMPT},
            {"role": "user",   "content": user_prompt},
        ]

        eta = _eta(35)
        eta_str = f" (~{eta}s remaining)" if eta else ""
        yield ProgressEvent(
            f"AI is crafting your lesson…{eta_str}", 35,
            event_type="progress",
            data={"detail": "LLM call 1/3 — generating lesson structure"}
        )

        t_llm1 = time.time()
        try:
            llm_result = _run_with_timeout(
                lambda: route_completion(messages, max_tokens=2048, request_type="general"),
                timeout_s=75,
                label="Lesson generation LLM"
            )
        except TimeoutError as e:
            print(f"[Orchestrator] LLM call 1 timed out: {e}", file=sys.stderr)
            fallback = _fallback_lesson(
                self.ctx.class_num, self.ctx.subject,
                self.ctx.chapter_index, title_str,
                self.ctx.has_context, "timeout"
            )
            yield ProgressEvent(
                "AI took too long — using quick lesson", 100,
                event_type="done",
                data={"ok": True, "lesson": fallback, "fallback": True, "reason": "timeout"}
            )
            return
        raw_text   = llm_result.get("text", "")
        model_used = llm_result.get("model_used", "unknown")
        self._timings["llm1"] = time.time() - t_llm1

        # ── Step 3: Parse JSON → emit RAW steps ─────────────────────────────
        yield ProgressEvent("Extracting lesson steps…", 50)

        lesson = _extract_json(raw_text)

        if not (lesson and isinstance(lesson.get("steps"), list) and len(lesson["steps"]) >= 2):
            # Fallback
            fallback = _fallback_lesson(
                self.ctx.class_num, self.ctx.subject,
                self.ctx.chapter_index, title_str,
                self.ctx.has_context, model_used
            )
            # Enrich fallback visualization configs
            try:
                from agents.tool_assistant import enrich_all_steps as _enrich_viz
                fallback["steps"] = _enrich_viz(fallback["steps"], self.ctx.subject, self.ctx.class_num)
            except Exception:
                pass
            yield ProgressEvent(
                "Using fallback lesson", 100,
                event_type="done",
                data={"ok": True, "lesson": fallback, "fallback": True}
            )
            return

        raw_steps = _fix_steps(lesson["steps"], title_str, self.ctx.subject)

        # Enrich visualization configs with actionable data (ToolAssistant)
        try:
            from agents.tool_assistant import enrich_all_steps as _enrich_viz
            raw_steps = _enrich_viz(raw_steps, self.ctx.subject, self.ctx.class_num)
        except Exception as e:
            print(f"[Orchestrator] ToolAssistant enrichment skipped: {e}", file=sys.stderr)

        # Emit RAW steps — frontend can start showing these immediately
        yield ProgressEvent(
            "Base lesson ready — enhancing with teacher personality…", 55,
            event_type="steps_raw",
            data={
                "steps": raw_steps,
                "chapter": lesson.get("chapter", title_str),
                "subject": lesson.get("subject", self.ctx.subject),
                "model_used": model_used,
            }
        )

        # ── Step 4: Batched teacher rewrite (1 LLM call) ────────────────────
        eta = _eta(60)
        eta_str = f" (~{eta}s remaining)" if eta else ""
        yield ProgressEvent(
            f"Adding teacher personality…{eta_str}", 60,
            event_type="progress",
            data={"detail": "LLM call 2/3 — warm & engaging rewrite"}
        )

        t_teacher = time.time()
        try:
            enhanced_steps = _run_with_timeout(
                lambda: _batched_teacher_rewrite(
                    [dict(s) for s in raw_steps],
                    self.ctx.subject,
                    self.ctx.class_num,
                ),
                timeout_s=60,
                label="Teacher rewrite LLM"
            )
        except (Exception, TimeoutError) as e:
            print(f"[Orchestrator] Teacher rewrite skipped: {e}", file=sys.stderr)
            enhanced_steps = raw_steps
        self._timings["teacher"] = time.time() - t_teacher

        # Emit ENHANCED steps — teacher personality applied
        yield ProgressEvent(
            "Teacher personality applied (OK)", 75,
            event_type="steps_enhanced",
            data={"steps": enhanced_steps}
        )

        # Cooling pause for thermals
        time.sleep(self.capability.cooling_pause_s)

        # ── Step 5: Skill enrichment (1-2 LLM calls) ────────────────────────
        eta = _eta(78)
        eta_str = f" (~{eta}s remaining)" if eta else ""
        yield ProgressEvent(
            f"Adding subject expertise…{eta_str}", 78,
            event_type="progress",
            data={"detail": f"LLM call 3/3 — domain knowledge (max {self.capability.max_skill_enrichments} steps)"}
        )

        t_skill = time.time()
        final_steps = [dict(s) for s in enhanced_steps]
        try:
            from agents.skill_agents import enhance_with_skill
            enriched_count = 0
            request_type = _get_skill_request_type(self.ctx.subject)

            for i, s in enumerate(final_steps):
                if enriched_count >= self.capability.max_skill_enrichments:
                    break
                if s.get("type") in ("explain", "summary"):
                    try:
                        final_steps[i] = _run_with_timeout(
                            lambda _s=s: enhance_with_skill(
                                _s, self.ctx.subject, self.ctx.class_num
                            ),
                            timeout_s=45,
                            label=f"Skill enrichment step {i}"
                        )
                    except (Exception, TimeoutError) as e:
                        print(f"[Orchestrator] Skill enrichment step {i} failed: {e}", file=sys.stderr)
                    enriched_count += 1
                    time.sleep(self.capability.cooling_pause_s * 0.5)  # mini pause
        except Exception as e:
            print(f"[Orchestrator] Skill enrichment skipped: {e}", file=sys.stderr)
        self._timings["skill"] = time.time() - t_skill

        total_time = time.time() - t_start

        # ── Step 6: Enrich visualization + assemble final lesson ─────────
        # Run ToolAssistant on final steps to ensure all viz configs are actionable
        try:
            from agents.tool_assistant import enrich_all_steps as _enrich_viz
            final_steps = _enrich_viz(final_steps, self.ctx.subject, self.ctx.class_num)
        except Exception as e:
            print(f"[Orchestrator] Final ToolAssistant enrichment skipped: {e}", file=sys.stderr)

        final_lesson = {
            "chapter":    lesson.get("chapter", title_str),
            "subject":    lesson.get("subject", self.ctx.subject),
            "steps":      final_steps,
            "rag_used":   self.ctx.has_context,
            "model_used": model_used,
            "generation_time_s": round(total_time, 1),
            "timings": {k: round(v, 1) for k, v in self._timings.items()},
            "orchestrator_version": "2.0",   # marks progressive pipeline
        }

        # Cache it
        _save_cached_lesson(
            self.ctx.class_num, self.ctx.subject,
            self.ctx.chapter_index, final_lesson
        )

        # Emit FINAL steps
        yield ProgressEvent(
            "Skill enrichment applied (OK)", 92,
            event_type="steps_final",
            data={"steps": final_steps}
        )

        # Done!
        yield ProgressEvent(
            f"Lesson ready! Generated in {total_time:.0f}s", 100,
            event_type="done",
            data={
                "ok": True,
                "lesson": final_lesson,
                "generation_time_s": round(total_time, 1),
            }
        )


# ── Convenience functions ─────────────────────────────────────────────────────

def get_textbook_preview(
    class_num: int,
    subject: str,
    chapter_index: int,
    chapter_title: str = "",
) -> dict:
    """Quick textbook preview — no LLM, <2s response."""
    orch = AgentOrchestrator(class_num, subject, chapter_index, chapter_title)
    return orch.fetch_textbook_preview()


def generate_lesson_progressive(
    class_num: int,
    subject: str,
    chapter_index: int,
    chapter_title: str = "",
    force_refresh: bool = False,
) -> Generator[ProgressEvent, None, None]:
    """Start the full progressive lesson pipeline."""
    orch = AgentOrchestrator(
        class_num, subject, chapter_index, chapter_title,
        force_refresh=force_refresh,
    )
    yield from orch.generate_progressive()
