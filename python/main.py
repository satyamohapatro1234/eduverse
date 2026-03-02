import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

load_dotenv()

# Force UTF-8 on Windows (prevents charmap codec errors with Unicode chars)
if sys.platform == 'win32':
    import io
    for stream in ('stdout', 'stderr'):
        s = getattr(sys, stream)
        if hasattr(s, 'reconfigure'):
            s.reconfigure(encoding='utf-8', errors='replace')
        elif hasattr(s, 'buffer'):
            setattr(sys, stream, io.TextIOWrapper(s.buffer, encoding='utf-8', errors='replace'))

# Add python dir to path so vault submodule imports resolve
sys.path.insert(0, str(Path(__file__).parent))


# P8-04 — Keep Ollama phi3:mini warm so the first lesson step has no cold-start.
@asynccontextmanager
async def _lifespan(application: FastAPI):
    """Startup: warm Ollama model in background. Shutdown: nothing needed."""
    import threading

    OLLAMA_BASE = os.environ.get("OLLAMA_HOST", "http://localhost:11434")
    MODEL       = os.environ.get("OLLAMA_MODEL", "granite3.2-vision:2b")

    def _ping() -> None:
        try:
            import httpx
            httpx.post(
                f"{OLLAMA_BASE}/api/generate",
                json={"model": MODEL, "prompt": "hi", "stream": False, "options": {"num_predict": 1}},
                timeout=30.0,
            )
            print(f"[warmup] Ollama {MODEL} warmed up OK", flush=True)
        except Exception as exc:
            print(f"[warmup] Ollama warmup skipped: {exc}", flush=True)

    threading.Thread(target=_ping, daemon=True).start()
    yield   # app runs here


app = FastAPI(title="EduVex AI Backend", version="0.1.0", lifespan=_lifespan)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Request / Response models ────────────────────────────────────────────────

class LLMRequest(BaseModel):
    messages: list[dict]
    model: Optional[str] = None  # let llm_router decide if omitted
    max_tokens: Optional[int] = 1024
    stream: bool = False
    request_type: Optional[str] = "general"
    language: Optional[str] = "en"

class LLMResponse(BaseModel):
    text: str
    model_used: str
    tokens_used: Optional[int] = None

class HealthResponse(BaseModel):
    status: str
    version: str
    llm_reachable: bool

# ── Routes ───────────────────────────────────────────────────────────────────

@app.get("/", include_in_schema=False)
def root():
    return {"message": "EduVex backend running", "docs": "/docs"}


@app.get("/health", response_model=HealthResponse)
def health():
    from llm_router import check_llm_reachable
    return HealthResponse(
        status="ok",
        version="0.1.0",
        llm_reachable=check_llm_reachable(),
    )


@app.post("/llm/complete", response_model=LLMResponse)
def llm_complete(req: LLMRequest):
    from llm_router import route_completion
    try:
        result = route_completion(
            messages=req.messages,
            model=req.model,
            max_tokens=req.max_tokens or 1024,
            request_type=req.request_type or "general",
            language=req.language or "en",
        )
        return LLMResponse(
            text=result["text"],
            model_used=result["model_used"],
            tokens_used=result.get("tokens_used"),
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


class LessonRequest(BaseModel):
    # Accept both snake_case (from IPC handler) and camelCase
    class_num:     int           = 9
    subject:       str           = "Mathematics"
    chapter_index: int           = 1
    chapter_title: Optional[str] = ""
    # camelCase aliases (kept for backwards compat)
    classNum:      Optional[int]  = None
    chapterIndex:  Optional[int]  = None
    chapterTitle:  Optional[str]  = None


@app.post("/lesson/generate")
def generate_lesson(req: LessonRequest):
    """Generate a lesson plan via Director agent (RAG + LLM)."""
    # Resolve camelCase overrides
    class_num     = req.classNum     if req.classNum     is not None else req.class_num
    chapter_index = req.chapterIndex if req.chapterIndex is not None else req.chapter_index
    chapter_title = req.chapterTitle if req.chapterTitle is not None else (req.chapter_title or "")
    try:
        from agents.director import generate_lesson as director_generate
        lesson = director_generate(
            class_num=class_num,
            subject=req.subject,
            chapter_index=chapter_index,
            chapter_title=chapter_title,
        )
        # Track chapter in daily usage
        try:
            from engine.usage_tracker import track_chapter
            track_chapter(class_num, req.subject, chapter_index)
        except Exception:
            pass
        return {"ok": True, "lesson": lesson}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/lesson/generate-stream")
async def generate_lesson_stream(req: LessonRequest):
    """
    SSE endpoint: streams real progress events from the Orchestrator as it generates a lesson.

    Progressive event types:
      - preview          → textbook content for instant display (no LLM, <2s)
      - progress         → status update with ETA
      - steps_raw        → base steps from LLM call 1 (can show immediately)
      - steps_enhanced   → teacher-rewritten steps (silently upgrade)
      - steps_final      → skill-enriched steps (final upgrade)
      - done             → full lesson object

    Frontend can start showing content as soon as 'preview' or 'steps_raw' arrives,
    creating a smooth experience where the student reads the textbook while AI generates.
    """
    import asyncio
    import json as _json
    from concurrent.futures import ThreadPoolExecutor

    class_num     = req.classNum     if req.classNum     is not None else req.class_num
    chapter_index = req.chapterIndex if req.chapterIndex is not None else req.chapter_index
    chapter_title = req.chapterTitle if req.chapterTitle is not None else (req.chapter_title or "")

    queue: asyncio.Queue = asyncio.Queue()
    loop = asyncio.get_event_loop()

    def _run_orchestrator():
        """Run the progressive orchestrator on a thread-pool thread."""
        from agents.orchestrator import generate_lesson_progressive
        try:
            for event in generate_lesson_progressive(
                class_num=class_num,
                subject=req.subject,
                chapter_index=chapter_index,
                chapter_title=chapter_title,
            ):
                payload = {
                    "stage": event.stage,
                    "progress": event.progress,
                    "type": event.event_type,
                }
                if event.data:
                    payload.update(event.data)
                loop.call_soon_threadsafe(queue.put_nowait, payload)

                # If this was the final event, also emit the old-style "done" for backward compat
                if event.event_type == "done" and event.data and event.data.get("lesson"):
                    # Track chapter in daily usage
                    try:
                        from engine.usage_tracker import track_chapter
                        track_chapter(class_num, req.subject, chapter_index)
                    except Exception:
                        pass
        except Exception as exc:
            loop.call_soon_threadsafe(queue.put_nowait, {
                "stage": "Error", "progress": 0, "ok": False, "error": str(exc)
            })

    async def _event_generator():
        executor = ThreadPoolExecutor(max_workers=1)
        future = loop.run_in_executor(executor, _run_orchestrator)
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=90.0)
                except asyncio.TimeoutError:
                    yield "data: {\"stage\":\"Timeout\",\"progress\":0,\"ok\":false}\n\n"
                    break
                yield f"data: {_json.dumps(event)}\n\n"
                if event.get("progress") >= 100 or "error" in event:
                    break
        finally:
            executor.shutdown(wait=False)

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ── Textbook Preview (instant, no LLM) ──────────────────────────────────────

@app.post("/lesson/preview")
def lesson_preview(req: LessonRequest):
    """
    Fetch raw textbook content from ChromaDB — NO LLM call needed.
    Returns in <2 seconds. Used to show the student the textbook page
    while the full AI lesson generates in the background.
    """
    class_num     = req.classNum     if req.classNum     is not None else req.class_num
    chapter_index = req.chapterIndex if req.chapterIndex is not None else req.chapter_index
    chapter_title = req.chapterTitle if req.chapterTitle is not None else (req.chapter_title or "")
    try:
        from agents.orchestrator import get_textbook_preview
        return get_textbook_preview(class_num, req.subject, chapter_index, chapter_title)
    except Exception as exc:
        return {
            "ok": False,
            "preview_text": f"Getting ready to teach {chapter_title}...",
            "error": str(exc),
        }


# ── TTS endpoint ──────────────────────────────────────────────────────────────

class TTSRequest(BaseModel):
    text:  str
    voice: Optional[str] = "af_heart"   # Kokoro voice ID
    speed: float = 1.0


@app.post("/tts/speak")
def tts_speak(req: TTSRequest):
    """
    Generate speech audio from text using Kokoro-82M TTS.
    Returns base64-encoded WAV audio.
    Phase 2: uses Web Speech API fallback if Kokoro not installed.
    """
    try:
        from engine.kokoro_tts import synthesize
        audio_b64 = synthesize(req.text, voice=req.voice, speed=req.speed)
        return {"ok": True, "audio_b64": audio_b64, "engine": "kokoro"}
    except ImportError:
        # Kokoro not installed — signal renderer to use Web Speech API
        return {"ok": True, "audio_b64": None, "engine": "webspeech",
                "message": "Kokoro not installed; renderer will use Web Speech API."}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "engine": "none"}


# ── Vault endpoints ───────────────────────────────────────────────────────────

class VaultDownloadRequest(BaseModel):
    class_filter: Optional[list[int]] = None
    subject_filter: Optional[list[str]] = None

class VaultQueryRequest(BaseModel):
    class_num: int
    subject: str
    chapter_index: Optional[int] = None
    query: str
    top_k: int = 5


@app.get("/vault/stats")
def vault_stats_endpoint(
    class_filter: Optional[str] = None,   # comma-separated, e.g. "9" or "9,10"
):
    """Return download + index stats, optionally scoped to specific classes."""
    try:
        from vault.ncert_downloader import vault_stats
        from vault.chroma_store import vault_index_stats
        cf = [int(x) for x in class_filter.split(",") if x.strip()] if class_filter else None
        return {
            "download": vault_stats(class_filter=cf),
            "index": vault_index_stats(),
        }
    except Exception as e:
        return {"error": str(e)}


@app.post("/vault/download")
async def start_vault_download(req: VaultDownloadRequest):
    """
    Kick off a background vault download.
    Progress is sent via SSE at /vault/progress (or polled via /vault/stats).
    """
    import asyncio
    from vault.ncert_downloader import download_vault

    async def _run():
        await download_vault(
            class_filter=req.class_filter,
            subject_filter=req.subject_filter,
        )

    asyncio.create_task(_run())
    return {"ok": True, "message": "Download started in background. Poll /vault/stats for progress."}


@app.post("/vault/ingest")
def ingest_vault():
    """
    Process all downloaded PDFs and ingest them into ChromaDB.
    Runs synchronously (may take a while for full corpus).
    """
    try:
        from vault.pdf_processor import process_vault_directory
        from vault.chroma_store import ingest_chunks
        all_chunks = list(process_vault_directory())
        result = ingest_chunks(all_chunks)
        return {"ok": True, **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/vault/query")
def vault_query(req: VaultQueryRequest):
    """Semantic search in the NCERT vault."""
    try:
        from vault.chroma_store import query_chapter, query_subject
        if req.chapter_index is not None:
            results = query_chapter(
                class_num=req.class_num,
                subject=req.subject,
                chapter_index=req.chapter_index,
                query=req.query,
                top_k=req.top_k,
            )
        else:
            results = query_subject(
                class_num=req.class_num,
                subject=req.subject,
                query=req.query,
                top_k=req.top_k,
            )
        return {"ok": True, "results": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.get("/vault/outline/{class_num}/{subject}/{chapter_index}")
def chapter_outline(class_num: int, subject: str, chapter_index: int):
    """Return opening chunks of a chapter as a quick outline."""
    try:
        from vault.chroma_store import get_chapter_outline
        outline = get_chapter_outline(class_num, subject, chapter_index)
        return {"ok": True, "outline": outline}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


# ── Doubt Resolution endpoint (Phase 6) ──────────────────────────────────────

class DoubtRequest(BaseModel):
    question:      str
    current_step:  dict              = {}
    subject:       str               = "Mathematics"
    class_num:     int               = 9
    chapter_index: int               = 1
    attempt:       int               = 0   # 0-3, escalates strategy


@app.post("/doubt/resolve")
def resolve_doubt(req: DoubtRequest):
    """
    Resolve a student doubt using 4-strategy escalation ladder.
    attempt 0 → re-explain, 1 → analogy, 2 → example, 3 → Socratic
    """
    try:
        from agents.doubt_engine import resolve_doubt as engine_resolve
        result = engine_resolve(
            question=req.question,
            current_step=req.current_step,
            subject=req.subject,
            class_num=req.class_num,
            attempt=req.attempt,
            chapter_index=req.chapter_index,
        )
        return {"ok": True, **result}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Remediation endpoint (adaptive re-teaching) ────────────────────────────────

class RemediationRequest(BaseModel):
    question:          str
    student_answer:    str
    correct_answer:    str
    explanation:       str               = ""
    subject:           str               = "Mathematics"
    class_num:         int               = 9
    chapter_index:     int               = 1
    consecutive_wrong: int               = 1
    topic_context:     str               = ""


@app.post("/remediate")
def remediate(req: RemediationRequest):
    """
    Adaptive remediation: diagnose misconception and re-teach at appropriate level.
    When a student gets multiple questions wrong, this drops down to simpler concepts.
    """
    try:
        from agents.remediation_agent import diagnose_and_remediate
        result = diagnose_and_remediate(
            question=req.question,
            student_answer=req.student_answer,
            correct_answer=req.correct_answer,
            explanation=req.explanation,
            subject=req.subject,
            class_num=req.class_num,
            chapter_index=req.chapter_index,
            consecutive_wrong=req.consecutive_wrong,
            topic_context=req.topic_context,
        )
        return {"ok": True, **result}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── OpenClaw endpoint (Phase 4) ───────────────────────────────────────────────

class OpenClawRequest(BaseModel):
    action:  str               # "p5" | "plot" | "run_python"
    concept: Optional[str] = ""
    subject: Optional[str] = ""
    context: Optional[str] = ""
    code:    Optional[str] = ""


@app.post("/openclaw/run")
def openclaw_run(req: OpenClawRequest):
    """
    OpenClaw: generate p5.js sketch, matplotlib plot, run Python,
    run_shell, write_file, search_github, spawn_skill_agent, manim, generate_diagram.
    """
    try:
        from agents.openclaw import run as claw_run
        result = claw_run(req.model_dump())
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


class OpenClawAgentRequest(BaseModel):
    task:    str
    subject: Optional[str] = ""
    context: Optional[str] = ""


@app.post("/openclaw/agent")
async def openclaw_agent(req: OpenClawAgentRequest):
    """
    Agentic OpenClaw: LLM autonomously decides which tools to call.
    Uses AutoGen AssistantAgent + Ollama /v1 tool-calling endpoint.
    Returns final explanation + list of tool calls made.
    """
    try:
        from agents.openclaw import run_agent
        result = await run_agent(req.task, req.subject or "", req.context or "")
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Quiz Generation endpoint (Phase 4) ───────────────────────────────────────

class QuizRequest(BaseModel):
    class_num:     int            = 9
    subject:       str            = "Mathematics"
    chapter_index: int            = 1
    topic:         str            = ""
    num_questions: int            = 5
    difficulty:    str            = "medium"     # easy | medium | hard


@app.post("/quiz/generate")
def quiz_generate(req: QuizRequest):
    """Generate NCERT-accurate MCQs using RAG + LLM."""
    try:
        from agents.quiz_generator import generate_quiz
        result = generate_quiz(
            class_num=req.class_num,
            subject=req.subject,
            chapter_index=req.chapter_index,
            topic=req.topic,
            num_questions=req.num_questions,
            difficulty=req.difficulty,
        )
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Diagram Generation endpoint (Phase 4) ────────────────────────────────────

class DiagramRequest(BaseModel):
    concept: str
    subject: str = "Science"
    context: Optional[str] = ""


@app.post("/diagram/generate")
def diagram_generate(req: DiagramRequest):
    """Generate an SVG diagram using DiagramAgent."""
    try:
        from agents.diagram_agent import generate_diagram
        result = generate_diagram(
            concept=req.concept,
            subject=req.subject,
            context=req.context or "",
        )
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Manim render endpoint (Phase 4) ──────────────────────────────────────────

class ManimRequest(BaseModel):
    concept: str
    subject: str            = "Mathematics"
    context: Optional[str] = ""
    quality: str            = "l"   # l=480p, m=720p, h=1080p


@app.post("/manim/render")
def manim_render(req: ManimRequest):
    """
    Generate and render a Manim animation.
    Returns base64-encoded .mp4 video.
    Requires: pip install manim
    """
    try:
        from engine.manim_worker import render_animation
        result = render_animation(
            concept=req.concept,
            subject=req.subject,
            context=req.context or "",
            quality=req.quality,
        )
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Entry point ──────────────────────────────────────────────────────────────

# ── NCERT Exercise Solver endpoint ───────────────────────────────────────────

class ExerciseSolveRequest(BaseModel):
    question:       str
    subject:        str           = "Mathematics"
    class_num:      int           = 9
    hint_level:     int           = 0        # 0=Socratic, 1=guided, 2=full answer
    student_answer: str           = ""
    history:        list[dict]    = []
    chapter_index:  int           = 1
    language:       str           = "en"
    professor_name: str           = "Vex"


@app.post("/exercise/solve")
def exercise_solve(req: ExerciseSolveRequest):
    """
    Socratic NCERT exercise helper.
    hint_level 0 → guiding question only (Socratic)
    hint_level 1 → partial hints / sub-steps
    hint_level 2 → full step-by-step solution
    """
    try:
        from agents.exercise_solver import solve_exercise
        return solve_exercise(
            question=req.question,
            subject=req.subject,
            class_num=req.class_num,
            hint_level=req.hint_level,
            student_answer=req.student_answer,
            history=req.history,
            chapter_index=req.chapter_index,
            language=req.language,
            professor_name=req.professor_name,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Free Explore / Ask endpoint (Phase 5) ─────────────────────────────────────

class ExploreRequest(BaseModel):
    query:         str
    class_num:     int            = 9
    subject:       str            = ""
    top_k:         int            = 5


@app.post("/explore/ask")
def explore_ask(req: ExploreRequest):
    """
    Free-explore mode: RAG retrieval + LLM synthesis.
    Returns answer + source chunks so the student can dig deeper.
    """
    try:
        from vault.chroma_store import query_subject
        from llm_router import route_completion

        chunks  = query_subject(
            class_num=req.class_num if req.class_num else 9,
            subject=req.subject or "General",
            query=req.query,
            top_k=req.top_k,
        )
        context = "\n\n".join(c.get("text", "") for c in chunks[:req.top_k])

        system = (
            "You are EduVex, an expert NCERT tutor. "
            "Answer the student's question in a clear, concise and engaging way using the context below. "
            "Use numbered steps or bullet points where helpful. Keep the answer under 200 words."
        )
        user_msg = f"Context:\n{context}\n\nQuestion: {req.query}"
        result = route_completion([
            {"role": "system", "content": system},
            {"role": "user",   "content": user_msg},
        ], max_tokens=400, request_type="doubt")

        return {"ok": True, "answer": result.get("text", ""), "sources": chunks[:req.top_k]}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


# ── Quick Revision endpoint (Phase 5) ─────────────────────────────────────────

class RevisionRequest(BaseModel):
    class_num:     int   = 9
    subject:       str   = "Mathematics"
    chapter_index: int   = 1
    topic:         str   = ""


@app.post("/revision/generate")
def revision_generate(req: RevisionRequest):
    """
    Quick revision: return 10 flashcards + 10 MCQs for a chapter.
    Flashcards: [{front, back}], MCQs use existing quiz generator.
    """
    try:
        from vault.chroma_store import query_chapter
        from llm_router import route_completion
        from agents.quiz_generator import generate_quiz

        query   = req.topic or f"Class {req.class_num} {req.subject} chapter {req.chapter_index} key concepts"
        chunks  = query_chapter(
            class_num=req.class_num,
            subject=req.subject,
            chapter_index=req.chapter_index,
            query=query,
            top_k=6,
        )
        context = "\n\n".join(c.get("text", "") for c in chunks[:6])

        # Flashcards
        fc_prompt = (
            f"Context:\n{context}\n\n"
            "Generate exactly 10 flashcards for quick revision. "
            "Output a JSON array with objects: {\"front\": \"term/question\", \"back\": \"definition/answer\"}. "
            "Only output the JSON array, nothing else."
        )
        fc_result = route_completion([
            {"role": "system", "content": "You are an NCERT flashcard generator. Output only valid JSON."},
            {"role": "user",   "content": fc_prompt},
        ], max_tokens=600, request_type="general")
        import json, re
        fc_raw = fc_result.get("text", "") if isinstance(fc_result, dict) else str(fc_result)
        try:
            fc_match = re.search(r'\[.*\]', fc_raw, re.DOTALL)
            flashcards = json.loads(fc_match.group(0)) if fc_match else []
        except Exception:
            flashcards = []

        # MCQs via existing generator
        mcq_result = generate_quiz(
            class_num=req.class_num,
            subject=req.subject,
            chapter_index=req.chapter_index,
            topic=req.topic,
            num_questions=10,
            difficulty="medium",
        )
        questions = mcq_result.get("questions", []) if mcq_result.get("ok") else []

        return {"ok": True, "flashcards": flashcards, "questions": questions}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


# ── Past Year Questions (P7-08) ───────────────────────────────────────────────

class PYQSearchRequest(BaseModel):
    class_num:     int
    subject:       str
    query:         str
    year_from:     int = 2015
    year_to:       int = 2024
    top_k:         int = 5

class PYQAddRequest(BaseModel):
    class_num:      int
    subject:        str
    year:           int
    question:       str
    answer_key:     str = ""
    marks:          int = 1
    question_type:  str = "MCQ"   # MCQ | SHORT | LONG


def _pyq_collection_name(class_num: int, subject: str) -> str:
    return f"pyq_class{class_num:02d}_{subject.lower().replace(' ', '_')}"


@app.post("/pyq/search")
def pyq_search(req: PYQSearchRequest):
    """
    Semantic search over CBSE past year questions.
    Falls back to an empty list when the PYQ collection doesn't exist yet.
    """
    try:
        import chromadb
        from vault.chroma_store import CHROMA_DIR, _get_ef
        client = chromadb.PersistentClient(path=str(CHROMA_DIR))
        col_name = _pyq_collection_name(req.class_num, req.subject)

        # Check if collection exists
        existing = [c.name for c in client.list_collections()]
        if col_name not in existing:
            return {"ok": True, "results": [], "message": "No PYQ data yet for this class/subject."}

        ef  = _get_ef()
        col = client.get_collection(col_name, embedding_function=ef)

        where: dict = {
            "$and": [
                {"year": {"$gte": req.year_from}},
                {"year": {"$lte": req.year_to}},
            ]
        }
        res = col.query(
            query_texts=[req.query],
            n_results=min(req.top_k, col.count()),
            where=where,
            include=["documents", "metadatas", "distances"],
        )
        docs  = res.get("documents",  [[]])[0]
        metas = res.get("metadatas",  [[]])[0]
        dists = res.get("distances",  [[]])[0]

        results = [
            {
                "question":     docs[i],
                "year":         metas[i].get("year"),
                "marks":        metas[i].get("marks"),
                "question_type":metas[i].get("question_type"),
                "answer_key":   metas[i].get("answer_key", ""),
                "score":        round(1 - dists[i], 3) if dists else 0,
            }
            for i in range(len(docs))
        ]
        return {"ok": True, "results": results}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "results": []}


@app.post("/pyq/add")
def pyq_add(req: PYQAddRequest):
    """Add a single past year question to the PYQ ChromaDB collection."""
    try:
        import chromadb, hashlib
        from vault.chroma_store import CHROMA_DIR, _get_ef
        client   = chromadb.PersistentClient(path=str(CHROMA_DIR))
        ef       = _get_ef()
        col_name = _pyq_collection_name(req.class_num, req.subject)

        try:
            col = client.get_collection(col_name, embedding_function=ef)
        except Exception:
            col = client.create_collection(col_name, embedding_function=ef)

        doc_id = hashlib.md5(f"{req.year}_{req.question}".encode()).hexdigest()
        col.upsert(
            ids       =[doc_id],
            documents =[req.question],
            metadatas =[{
                "year":          req.year,
                "subject":       req.subject,
                "class_num":     req.class_num,
                "marks":         req.marks,
                "question_type": req.question_type,
                "answer_key":    req.answer_key,
            }],
        )
        return {"ok": True, "id": doc_id}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


# ── Servam Status endpoint ────────────────────────────────────────────────────
@app.get("/llm/servam-status")
def servam_status():
    """Check if Servam model is installed and available in local Ollama."""
    try:
        from llm_router import is_servam_available, SERVAM_MODEL
        available = is_servam_available()
        return {"available": available, "model": SERVAM_MODEL if available else None}
    except Exception as exc:
        return {"available": False, "error": str(exc)}


# ── Usage Tracking endpoints ──────────────────────────────────────────────────

@app.get("/usage/summary")
def usage_summary():
    """Get daily API usage summary — calls, tokens, chapters studied, limits."""
    try:
        from engine.usage_tracker import get_usage_summary
        return get_usage_summary()
    except Exception as exc:
        return {"error": str(exc)}


@app.get("/usage/context")
def usage_context():
    """Get AI-friendly context string about daily usage for conversations."""
    try:
        from engine.usage_tracker import get_context_for_ai
        return {"ok": True, "context": get_context_for_ai()}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@app.post("/usage/track-chapter")
def track_chapter_endpoint(req: Request):
    """Record that a chapter was studied today."""
    import asyncio
    try:
        body = asyncio.get_event_loop().run_until_complete(req.json())
        from engine.usage_tracker import track_chapter
        track_chapter(
            class_num=body.get("class_num", 9),
            subject=body.get("subject", ""),
            chapter_index=body.get("chapter_index", 0),
        )
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@app.get("/llm/models")
def list_models():
    """Return available LLM models (local + cloud)."""
    try:
        from llm_router import _installed_ollama_models, _has_cloud_key, CODE_MODEL, DEFAULT_LOCAL_MODEL
        ollama_models = list(_installed_ollama_models())
        cloud_provider = _has_cloud_key()
        return {
            "ollama_models": sorted(ollama_models),
            "cloud_provider": cloud_provider,
            "code_model": CODE_MODEL,
            "default_model": DEFAULT_LOCAL_MODEL,
        }
    except Exception as exc:
        return {"error": str(exc)}


# ── PDF Reader endpoints ──────────────────────────────────────────────────────

class PDFLoadRequest(BaseModel):
    source:  str                           # local file path or http/https URL
    subject: Optional[str] = "General"


class PDFExplainRequest(BaseModel):
    topic_title:   str
    topic_content: str
    subject:       Optional[str] = "General"
    language:      Optional[str] = "en"
    professor_name: Optional[str] = "Vex"


@app.post("/pdf/load")
def pdf_load(req: PDFLoadRequest):
    """
    Load a PDF from a file path or URL, extract text, and split into topics.
    Returns: { ok, topics: [{title, page_start, page_end, content}], total_pages }
    """
    try:
        from agents.pdf_reader import extract_pages, split_into_topics
        pages  = extract_pages(req.source)
        topics = split_into_topics(pages)
        return {
            "ok": True,
            "total_pages": len(pages),
            "topics": topics,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/pdf/explain")
def pdf_explain(req: PDFExplainRequest):
    """
    Generate a topic explanation with key points from PDF content.
    Returns: { ok, explanation, key_points: [{text,type}], model_used }
    """
    try:
        from agents.pdf_reader import explain_topic
        return explain_topic(
            topic_title=req.topic_title,
            topic_content=req.topic_content,
            subject=req.subject or "General",
            language=req.language or "en",
            professor_name=req.professor_name or "Vex",
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ── Context-Aware AI Chat endpoint ────────────────────────────────────────────

class AIChatRequest(BaseModel):
    message:        str
    context:        dict = {}           # current page, subject, chapter, etc.
    history:        list[dict] = []     # conversation history [{role, content}]
    professor_name: str = "Vex"
    student_name:   str = "Student"
    class_num:      int = 9
    language:       str = "en"


class AIGreetRequest(BaseModel):
    student_name:   str = "Student"
    professor_name: str = "Vex"
    class_num:      int = 9
    subjects:       list[str] = []
    language:       str = "en"
    time_of_day:    str = "morning"     # morning | afternoon | evening
    returning_user: bool = False


@app.post("/ai/chat")
def ai_chat(req: AIChatRequest):
    """
    Context-aware conversational AI. The AI knows:
    - Where the student currently is (page, subject, chapter)
    - Conversation history
    - Student profile (name, class, language)
    
    This powers the persistent chat across all pages.
    """
    try:
        from llm_router import route_completion

        # Get usage context so AI knows daily budget
        usage_info = ""
        try:
            from engine.usage_tracker import get_context_for_ai
            usage_info = get_context_for_ai()
        except Exception:
            pass

        context_desc = ""
        if req.context:
            page = req.context.get("page", "")
            subject = req.context.get("subject", "")
            chapter = req.context.get("chapter", "")
            step_content = req.context.get("stepContent", "")
            if page:
                context_desc += f"Student is currently on the {page} page. "
            if subject:
                context_desc += f"Subject: {subject}. "
            if chapter:
                context_desc += f"Chapter: {chapter}. "
            if step_content:
                context_desc += f"Current lesson content: {step_content[:300]}. "

        system_prompt = f"""You are {req.professor_name}, the AI professor in EduVex — an NCERT tutoring app for Indian students.

Your personality:
- Warm, encouraging, and Socratic. You love teaching.
- You know ALL NCERT content for Classes 1-12 by heart.
- You adapt your complexity to Class {req.class_num} level.
- You use analogies, real-world examples, and humor when appropriate.
- You speak naturally like a caring teacher, not a robot.
- Language: {req.language} (respond in this language if not English).

Student info:
- Name: {req.student_name}
- Class: {req.class_num}

Current context:
{context_desc if context_desc else "Student is chatting freely with you."}

Daily usage awareness:
{usage_info if usage_info else "Usage tracking not available."}

Rules:
- ALWAYS respond naturally as a teacher — NEVER use pre-scripted or robotic responses.
- If the student asks about a topic, explain it at their class level using NCERT approach.
- If they're on a lesson page, help them with the current content.
- If they're on dashboard, suggest what to study next or motivate them.
- If they ask about usage/remaining sessions, use the daily usage info above.
- If they're just chatting, be friendly and engaging — build rapport.
- Keep responses concise (under 150 words) unless they ask for detailed explanation.
- Use emoji sparingly for warmth.
- If asked something outside academics, gently guide back to studies with humor."""

        messages = [{"role": "system", "content": system_prompt}]
        # Add conversation history (last 10 exchanges max)
        for msg in req.history[-20:]:
            messages.append({"role": msg.get("role", "user"), "content": msg.get("content", "")})
        messages.append({"role": "user", "content": req.message})

        result = route_completion(messages, max_tokens=300, request_type="explanation", language=req.language)
        return {
            "ok": True,
            "reply": result.get("text", "I'm here to help! What would you like to learn?"),
            "model_used": result.get("model_used", "unknown"),
        }
    except Exception as exc:
        # Graceful fallback — always return something
        return {
            "ok": True,
            "reply": f"Hey {req.student_name}! I'm {req.professor_name}, your AI tutor. I'm having a small technical issue but I'm still here. What would you like to learn today? 📚",
            "model_used": "fallback",
        }


@app.post("/ai/greet")
def ai_greet(req: AIGreetRequest):
    """
    AI-generated greeting for the Welcome screen and Dashboard.
    Not scripted — the AI generates a fresh, contextual greeting each time.
    """
    try:
        from llm_router import route_completion

        subjects_str = ", ".join(req.subjects[:4]) if req.subjects else "your subjects"
        returning = "returning" if req.returning_user else "new"

        system_prompt = f"""You are {req.professor_name}, the AI professor in EduVex app.
Generate a warm, natural greeting for a {returning} student.

Student: {req.student_name}, Class {req.class_num}
Time: {req.time_of_day}
Subjects: {subjects_str}

Rules:
- Be warm, personal, and natural — like a favorite teacher greeting a student.
- If returning user, welcome them back and mention something about continuing their journey.
- If new user, introduce yourself briefly and express excitement about teaching them.
- Keep it 2-3 sentences max. Natural, not robotic.
- Use 1-2 emoji maximum.
- Language: {req.language}
- NEVER mention you are an AI or use words like "algorithm" or "programmed".
- Sound human and caring."""

        result = route_completion([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Greet the student. It's {req.time_of_day}."},
        ], max_tokens=100, request_type="explanation", language=req.language)

        return {
            "ok": True,
            "greeting": result.get("text", f"Welcome to EduVex! I'm {req.professor_name}, your personal tutor. Ready to learn? 🎓"),
            "model_used": result.get("model_used", "unknown"),
        }
    except Exception:
        # Always return a greeting — never fail
        greet_word = {"morning": "Good morning", "afternoon": "Good afternoon", "evening": "Good evening"}.get(req.time_of_day, "Hello")
        return {
            "ok": True,
            "greeting": f"{greet_word}, {req.student_name}! I'm {req.professor_name}, your AI tutor. Let's make today's study session amazing! 🎓",
            "model_used": "fallback",
        }


# ── Data Management Endpoints ──────────────────────────────────────────────────

@app.get("/data/status")
def data_status():
    """Return disk usage per data component."""
    import shutil
    from pathlib import Path as P

    def _dir_size(p: P) -> int:
        if not p.exists():
            return 0
        total = 0
        for f in p.rglob("*"):
            if f.is_file():
                try:
                    total += f.stat().st_size
                except OSError:
                    pass
        return total

    def _mb(b: int) -> str:
        return f"{b / (1024*1024):.1f} MB"

    home = P.home() / ".eduvex"
    vault_pdfs = P(__file__).parent / "vault" / "pdfs"

    chroma_size = _dir_size(home / "chroma")
    cache_size  = _dir_size(home / "lesson_cache")
    db_path     = home / "eduvex.db"
    db_size     = db_path.stat().st_size if db_path.exists() else 0
    usage_path  = home / "usage_tracker.json"
    usage_size  = usage_path.stat().st_size if usage_path.exists() else 0
    pdf_size    = _dir_size(vault_pdfs)

    # Count cached lessons
    cache_dir = home / "lesson_cache"
    cache_count = len(list(cache_dir.glob("*.json"))) if cache_dir.exists() else 0

    disk_total, disk_used, disk_free = shutil.disk_usage(str(home))

    return {
        "ok": True,
        "components": {
            "chroma_db":      {"size": _mb(chroma_size),  "bytes": chroma_size,  "path": str(home / "chroma")},
            "lesson_cache":   {"size": _mb(cache_size),   "bytes": cache_size,   "count": cache_count, "path": str(cache_dir)},
            "sqlite_db":      {"size": _mb(db_size),      "bytes": db_size,      "path": str(db_path)},
            "usage_tracker":  {"size": _mb(usage_size),   "bytes": usage_size,   "path": str(usage_path)},
            "vault_pdfs":     {"size": _mb(pdf_size),     "bytes": pdf_size,     "path": str(vault_pdfs)},
        },
        "total_app_data": _mb(chroma_size + cache_size + db_size + usage_size + pdf_size),
        "disk_free": _mb(disk_free),
    }


@app.post("/data/clear-cache")
def clear_lesson_cache():
    """Clear all cached lessons."""
    try:
        from agents.director import CACHE_DIR
        removed = 0
        if CACHE_DIR.exists():
            for f in CACHE_DIR.glob("*.json"):
                f.unlink()
                removed += 1
        return {"ok": True, "removed": removed}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.get("/data/export-progress")
def export_progress():
    """Export all progress data as JSON for backup."""
    try:
        from pathlib import Path as P
        import sqlite3

        db_path = P.home() / ".eduvex" / "eduvex.db"
        if not db_path.exists():
            return {"ok": True, "data": {}, "message": "No progress data yet"}

        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]

        data = {}
        for table in tables:
            rows = conn.execute(f"SELECT * FROM {table}").fetchall()
            data[table] = [dict(r) for r in rows]
        conn.close()

        return {"ok": True, "data": data, "tables": tables}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


class ResetConfirm(BaseModel):
    confirm: str = ""  # must be "RESET" to proceed


@app.post("/data/reset-progress")
def reset_progress(req: ResetConfirm):
    """Wipe progress DB. Requires confirm='RESET'."""
    if req.confirm != "RESET":
        raise HTTPException(status_code=400, detail="Must send confirm='RESET' to wipe progress data")
    try:
        from pathlib import Path as P
        db_path = P.home() / ".eduvex" / "eduvex.db"
        bak_path = db_path.with_suffix(".db.bak")
        if db_path.exists():
            import shutil
            shutil.copy2(str(db_path), str(bak_path))
            db_path.unlink()
        return {"ok": True, "message": "Progress reset. Backup saved as eduvex.db.bak"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


if __name__ == "__main__":
    import uvicorn

    # Cleanup old lesson cache on startup
    try:
        from agents.director import cleanup_old_cache
        removed = cleanup_old_cache()
        if removed:
            print(f"[EduVex] Cleaned up {removed} old cached lessons", flush=True)
    except Exception:
        pass

    port = int(os.environ.get("EDUVEX_PORT", "7432"))
    print(f"[EduVex] Python backend starting on http://127.0.0.1:{port}", flush=True)
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=False, log_level="warning")
