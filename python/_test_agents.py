"""Quick integration test for all EduVex agents."""
import sys
import os
import time

sys.path.insert(0, os.path.dirname(__file__))
os.environ.setdefault("OLLAMA_HOST", "http://localhost:11434")
os.environ.setdefault("OLLAMA_MODEL", "phi3:mini")

PASS = 0
FAIL = 0

def report(name, ok, detail=""):
    global PASS, FAIL
    if ok:
        PASS += 1
        print(f"  [PASS] {name}: {detail}")
    else:
        FAIL += 1
        print(f"  [FAIL] {name}: {detail}")


# ── Test 1: LLM Router ──────────────────────────────────────────────────
print("\n=== Test 1: LLM Router ===")
try:
    from llm_router import route_completion
    t0 = time.time()
    result = route_completion(
        messages=[
            {"role": "system", "content": "You are Vex, a friendly NCERT tutor. Keep answers short."},
            {"role": "user", "content": "Explain photosynthesis in 2 sentences for Class 7 Science."},
        ],
        max_tokens=200,
        request_type="explanation",
    )
    elapsed = time.time() - t0
    text = result.get("text", "")
    model = result.get("model_used", "?")
    report("route_completion", len(text) > 10, f"model={model}, {elapsed:.1f}s, {len(text)} chars")
    print(f"    Response: {text[:200]}...")
except Exception as e:
    report("route_completion", False, str(e))

# ── Test 2: Director Agent ──────────────────────────────────────────────
print("\n=== Test 2: Director Agent ===")
try:
    from agents.director import generate_lesson
    t0 = time.time()
    lesson = generate_lesson(
        class_num=7,
        subject="Science",
        chapter_index=1,
        chapter_title="Nutrition in Plants",
        on_progress=lambda stage, pct: print(f"    [{pct}%] {stage}"),
    )
    elapsed = time.time() - t0
    steps = lesson.get("steps", [])
    report("generate_lesson", len(steps) >= 2,
           f"steps={len(steps)}, model={lesson.get('model_used','?')}, rag={lesson.get('rag_used')}, {elapsed:.1f}s")
    for i, s in enumerate(steps):
        print(f"    Step {i} [{s['type']}]: {s['content'][:100]}...")
except Exception as e:
    report("generate_lesson", False, str(e))

# ── Test 3: Quiz Generator ──────────────────────────────────────────────
print("\n=== Test 3: Quiz Generator ===")
try:
    from agents.quiz_generator import generate_quiz
    t0 = time.time()
    quiz = generate_quiz(
        class_num=7,
        subject="Science",
        chapter_index=1,
        topic="Photosynthesis",
        difficulty=2,
        num_questions=2,
    )
    elapsed = time.time() - t0
    questions = quiz.get("questions", [])
    report("generate_quiz", len(questions) >= 1,
           f"questions={len(questions)}, source={quiz.get('source','?')}, {elapsed:.1f}s")
    for i, q in enumerate(questions):
        print(f"    Q{i}: {q.get('question', '?')[:80]}")
        print(f"       Options: {q.get('options', [])}")
        print(f"       Answer: {q.get('answer', '?')}")
except Exception as e:
    report("generate_quiz", False, str(e))

# ── Test 4: Doubt Engine ────────────────────────────────────────────────
print("\n=== Test 4: Doubt Engine ===")
try:
    from agents.doubt_engine import resolve_doubt
    t0 = time.time()
    doubt = resolve_doubt(
        question="I don't understand how plants make food",
        subject="Science",
        class_num=7,
        chapter_index=1,
        current_step_content="Photosynthesis is the process by which plants make food using sunlight.",
        attempt=0,
    )
    elapsed = time.time() - t0
    resp = doubt.get("response", "")
    report("resolve_doubt", len(resp) > 10,
           f"strategy={doubt.get('strategy','?')}, label={doubt.get('label','?')}, {elapsed:.1f}s")
    print(f"    Response: {resp[:200]}...")
except Exception as e:
    report("resolve_doubt", False, str(e))

# ── Test 5: Exercise Solver ─────────────────────────────────────────────
print("\n=== Test 5: Exercise Solver ===")
try:
    from agents.exercise_solver import solve_exercise
    t0 = time.time()
    exercise = solve_exercise(
        question="What is photosynthesis?",
        subject="Science",
        class_num=7,
        chapter_index=1,
        hint_level=0,
    )
    elapsed = time.time() - t0
    resp = exercise.get("response", "")
    report("solve_exercise", len(resp) > 5,
           f"level={exercise.get('hint_level','?')}, {elapsed:.1f}s")
    print(f"    Response: {resp[:200]}...")
except Exception as e:
    report("solve_exercise", False, str(e))

# ── Test 6: Diagram Agent ──────────────────────────────────────────────
print("\n=== Test 6: Diagram Agent ===")
try:
    from agents.diagram_agent import generate_diagram
    t0 = time.time()
    diagram = generate_diagram(
        topic="Plant cell",
        subject="Science",
        class_num=7,
    )
    elapsed = time.time() - t0
    svg = diagram.get("svg", "")
    report("generate_diagram", len(svg) > 20,
           f"source={diagram.get('source','?')}, {elapsed:.1f}s, svg_len={len(svg)}")
except Exception as e:
    report("generate_diagram", False, str(e))

# ── Test 7: Teacher Enhance ─────────────────────────────────────────────
print("\n=== Test 7: Teacher Enhance ===")
try:
    from agents.teacher import enhance_step
    t0 = time.time()
    step = {
        "stepIndex": 0,
        "totalSteps": 5,
        "type": "explain",
        "content": "Photosynthesis is the process by which green plants make food using sunlight, water and carbon dioxide.",
        "visualization": None,
    }
    enhanced = enhance_step(step, "Science", 7)
    elapsed = time.time() - t0
    new_content = enhanced.get("content", "")
    report("enhance_step", len(new_content) > 20,
           f"{elapsed:.1f}s, content_len={len(new_content)}")
    print(f"    Enhanced: {new_content[:200]}...")
except Exception as e:
    report("enhance_step", False, str(e))

# ── Test 8: Skill Agent ─────────────────────────────────────────────────
print("\n=== Test 8: Skill Agent Enrich ===")
try:
    from agents.skill_agents import enhance_with_skill
    step = {
        "stepIndex": 0,
        "totalSteps": 5,
        "type": "explain",
        "content": "The chemical equation for photosynthesis is 6CO2 + 6H2O -> C6H12O6 + 6O2",
        "visualization": None,
    }
    enriched = enhance_with_skill(step, "Science", 7)
    report("enhance_with_skill", "skill_note" in enriched or enriched.get("content", "") != "",
           f"skill_note={'yes' if enriched.get('skill_note') else 'no'}")
except Exception as e:
    report("enhance_with_skill", False, str(e))

# ── Test 9: Vault RAG query ─────────────────────────────────────────────
print("\n=== Test 9: Vault (ChromaDB) ===")
try:
    from vault.chroma_store import query_chapter, vault_index_stats
    stats = vault_index_stats()
    if stats:
        report("vault_index_stats", True, f"{len(stats)} collections: {[s['collection'] for s in stats]}")
    else:
        report("vault_index_stats", True, "vault is empty (no NCERT PDFs ingested yet)")

    chunks = query_chapter(7, "Science", 1, "photosynthesis")
    report("query_chapter", True, f"returned {len(chunks)} chunks")
except Exception as e:
    report("vault_query", False, str(e))

# ── Summary ──────────────────────────────────────────────────────────────
print(f"\n{'='*50}")
print(f"RESULTS: {PASS} passed, {FAIL} failed out of {PASS+FAIL} tests")
print(f"{'='*50}")
