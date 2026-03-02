"""
EduVex Comprehensive Feature Test Suite
Tests ALL 23+ endpoints, all 10 agents, agent coordination,
visualization tools, quiz generation, and RAG integration.
"""
import json
import time
import sys
import urllib.request
import urllib.error
import pathlib

BASE = "http://127.0.0.1:7432"
PASS = 0
FAIL = 0
ISSUES = []


def post(path, body, timeout=120):
    payload = json.dumps(body).encode()
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    r = urllib.request.urlopen(req, timeout=timeout)
    return json.loads(r.read())


def get(path, timeout=30):
    req = urllib.request.Request(f"{BASE}{path}", method="GET")
    r = urllib.request.urlopen(req, timeout=timeout)
    return json.loads(r.read())


def test(name, fn):
    global PASS, FAIL
    t = time.time()
    try:
        result = fn()
        elapsed = time.time() - t
        print(f"  PASS {name} ({elapsed:.1f}s)")
        PASS += 1
        return result
    except Exception as e:
        elapsed = time.time() - t
        err_msg = str(e)[:200]
        print(f"  FAIL {name} ({elapsed:.1f}s) -> {err_msg}")
        FAIL += 1
        ISSUES.append((name, err_msg))
        return None


def check(condition, msg="Check failed"):
    if not condition:
        raise Exception(msg)


# ===========================================================================
print("=" * 70)
print("  EduVex Comprehensive Feature Test Suite")
print("=" * 70)

# -- 1. HEALTH & BASICS ---------------------------------------------------
print("\n-- 1. Health & Basics --")


def test_root():
    r = get("/")
    check("message" in r, f"No message in root: {r}")
    return r

def test_health():
    r = get("/health")
    check(r["status"] == "ok", f"Expected ok, got {r['status']}")
    check(r["llm_reachable"] == True, "LLM not reachable")
    return r

test("GET /", test_root)
test("GET /health", test_health)

# -- 2. LLM ROUTER --------------------------------------------------------
print("\n-- 2. LLM Router --")


def test_llm_complete():
    r = post("/llm/complete", {
        "messages": [{"role": "user", "content": "What is photosynthesis? One sentence."}],
        "max_tokens": 100,
        "request_type": "general"
    })
    check("text" in r and len(r["text"]) > 5, f"Bad response: {r}")
    print(f"    model_used={r['model_used']}, text_len={len(r['text'])}")
    return r


def test_servam():
    r = get("/llm/servam-status")
    print(f"    Servam available: {r.get('available')}, model: {r.get('model')}")
    return r

test("POST /llm/complete (general)", test_llm_complete)
test("GET /llm/servam-status", test_servam)

# -- 3. VAULT / RAG -------------------------------------------------------
print("\n-- 3. Vault & RAG --")


def test_vault_stats():
    r = get("/vault/stats")
    idx = r.get("index", [])
    print(f"    collections: {len(idx)}")
    check(len(idx) > 0, "No ChromaDB collections!")
    return r


def test_vault_query_math():
    r = post("/vault/query", {
        "class_num": 9, "subject": "Mathematics",
        "query": "Pythagorean theorem", "top_k": 3
    })
    check(r["ok"], f"Query failed: {r}")
    check(len(r["results"]) > 0, "No results!")
    print(f"    {len(r['results'])} chunks, best_score={r['results'][0].get('relevance', '?')}")
    return r


def test_vault_query_physics_split():
    r = post("/vault/query", {
        "class_num": 11, "subject": "Physics",
        "query": "Newton's laws of motion", "top_k": 3
    })
    check(r["ok"], f"Query failed: {r}")
    n = len(r["results"])
    score = r["results"][0].get("relevance", "?") if n > 0 else "N/A"
    print(f"    {n} chunks, best_score={score}")
    return r


def test_vault_outline():
    r = get("/vault/outline/9/Mathematics/1")
    print(f"    outline_chunks={len(r.get('outline', []))}")
    return r


test("GET /vault/stats", test_vault_stats)
test("POST /vault/query (Math class 9)", test_vault_query_math)
test("POST /vault/query (Physics split-subject class 11)", test_vault_query_physics_split)
test("GET /vault/outline/9/Mathematics/1", test_vault_outline)

# -- 4. LESSON GENERATION -------------------------------------------------
print("\n-- 4. Lesson Generation (Director + Teacher + SkillAgents) --")


def test_lesson_math():
    r = post("/lesson/generate", {
        "class_num": 9, "subject": "Mathematics",
        "chapter_index": 1, "chapter_title": "Number Systems"
    })
    check(r.get("ok"), f"Lesson failed: {r}")
    les = r["lesson"]
    print(f"    steps={len(les['steps'])}, rag={les['rag_used']}, model={les['model_used']}")
    return r


def test_lesson_physics_split():
    r = post("/lesson/generate", {
        "class_num": 11, "subject": "Physics",
        "chapter_index": 1, "chapter_title": "Physical World"
    })
    check(r.get("ok"), f"Lesson failed: {r}")
    les = r["lesson"]
    print(f"    steps={len(les['steps'])}, rag={les['rag_used']}, model={les['model_used']}")
    return r


test("POST /lesson/generate (Math class 9)", test_lesson_math)
test("POST /lesson/generate (Physics class 11 split)", test_lesson_physics_split)

# -- 5. QUIZ GENERATION ---------------------------------------------------
print("\n-- 5. Quiz Generation --")


def test_quiz():
    r = post("/quiz/generate", {
        "class_num": 9, "subject": "Science",
        "chapter_index": 1, "topic": "Matter in our Surroundings",
        "num_questions": 3, "difficulty": "medium"
    })
    check(r.get("ok"), f"Quiz failed: {r}")
    qs = r.get("questions", [])
    print(f"    questions_generated={len(qs)}")
    if qs:
        print(f"    Q1: {qs[0].get('question', '?')[:80]}...")
    return r


test("POST /quiz/generate (Science class 9, 3 MCQs)", test_quiz)

# -- 6. DOUBT ENGINE ------------------------------------------------------
print("\n-- 6. Doubt Engine (4-strategy escalation) --")

strategies = ["re-explain", "analogy", "worked-example", "Socratic"]
for attempt_idx in range(4):
    def make_doubt_test(a):
        def _test():
            r = post("/doubt/resolve", {
                "question": "I don't understand why square root of 2 is irrational",
                "current_step": {"content": "Irrational numbers cannot be expressed as p/q", "type": "explain"},
                "subject": "Mathematics", "class_num": 9,
                "chapter_index": 1, "attempt": a
            })
            check(r.get("ok"), f"Doubt failed: {r}")
            print(f"    strategy={r.get('strategy','?')}, response_len={len(r.get('response',''))}")
            return r
        return _test
    test(f"POST /doubt/resolve attempt={attempt_idx} ({strategies[attempt_idx]})", make_doubt_test(attempt_idx))

# -- 7. REMEDIATION AGENT -------------------------------------------------
print("\n-- 7. Remediation Agent (adaptive re-teaching) --")


def test_remediation():
    r = post("/remediate", {
        "question": "What is the value of sin 30?",
        "student_answer": "0.707",
        "correct_answer": "0.5",
        "explanation": "sin 30 = 1/2 = 0.5",
        "subject": "Mathematics", "class_num": 10,
        "chapter_index": 8, "consecutive_wrong": 2,
        "topic_context": "Trigonometry"
    })
    check(r.get("ok"), f"Remediation failed: {r}")
    print(f"    keys: {list(r.keys())}")
    return r


test("POST /remediate (consecutive wrong=2)", test_remediation)

# -- 8. EXERCISE SOLVER ----------------------------------------------------
print("\n-- 8. Exercise Solver (Socratic 3-level hints) --")

labels = ["Socratic question", "guided sub-steps", "full solution"]
for hl in range(3):
    def make_exercise_test(hint_level):
        def _test():
            r = post("/exercise/solve", {
                "question": "Find the value of x if 2x + 5 = 17",
                "subject": "Mathematics", "class_num": 9,
                "hint_level": hint_level,
                "student_answer": "x = 5" if hint_level > 0 else "",
                "chapter_index": 4, "language": "en",
                "professor_name": "Vex"
            })
            check(r.get("ok"), f"Exercise solve failed: {r}")
            print(f"    response_len={len(r.get('response',''))}")
            return r
        return _test
    test(f"POST /exercise/solve hint={hl} ({labels[hl]})", make_exercise_test(hl))

# -- 9. DIAGRAM AGENT ------------------------------------------------------
print("\n-- 9. Diagram Agent (SVG generation) --")


def test_diagram_cell():
    r = post("/diagram/generate", {
        "concept": "plant cell",
        "subject": "Biology",
        "context": "Class 9 NCERT"
    })
    check(r.get("ok"), f"Diagram failed: {r}")
    svg = r.get("svg", "")
    print(f"    svg_length={len(svg)}, has_svg_tag={'<svg' in svg.lower()}")
    return r


def test_diagram_atom():
    r = post("/diagram/generate", {
        "concept": "atom structure",
        "subject": "Chemistry",
        "context": "Bohr model"
    })
    check(r.get("ok"), f"Diagram failed: {r}")
    print(f"    svg_length={len(r.get('svg', ''))}")
    return r


test("POST /diagram/generate (Plant Cell)", test_diagram_cell)
test("POST /diagram/generate (Atom structure)", test_diagram_atom)

# -- 10. OPENCLAW (code/viz generation) ------------------------------------
print("\n-- 10. OpenClaw (Code + Viz generation) --")


def test_openclaw_p5():
    r = post("/openclaw/run", {
        "action": "p5",
        "concept": "bouncing ball simulation",
        "subject": "Physics",
        "context": "projectile motion"
    })
    check(r.get("ok"), f"p5 failed: {r}")
    print(f"    code_length={len(r.get('code', ''))}")
    return r


def test_openclaw_plot():
    r = post("/openclaw/run", {
        "action": "plot",
        "concept": "sine wave graph",
        "subject": "Mathematics",
        "context": "trigonometric functions"
    })
    check(r.get("ok"), f"Plot failed: {r}")
    has_img = bool(r.get("image_b64", ""))
    print(f"    has_image={has_img}, code_len={len(r.get('code', ''))}")
    return r


def test_openclaw_python():
    r = post("/openclaw/run", {
        "action": "run_python",
        "code": "print(sum(range(1, 101)))"
    })
    check(r.get("ok"), f"Python sandbox failed: {r}")
    print(f"    output={r.get('output', '')[:80]}")
    return r


def test_openclaw_diagram():
    r = post("/openclaw/run", {
        "action": "generate_diagram",
        "concept": "water cycle",
        "subject": "Geography"
    })
    print(f"    ok={r.get('ok')}, keys={list(r.keys())}")
    return r


test("POST /openclaw/run action=p5 (p5.js sketch)", test_openclaw_p5)
test("POST /openclaw/run action=plot (matplotlib)", test_openclaw_plot)
test("POST /openclaw/run action=run_python (sandbox)", test_openclaw_python)
test("POST /openclaw/run action=generate_diagram", test_openclaw_diagram)

# -- 11. MANIM RENDER ------------------------------------------------------
print("\n-- 11. Manim Animation Render --")


def test_manim():
    r = post("/manim/render", {
        "concept": "Pythagorean theorem visual proof",
        "subject": "Mathematics",
        "context": "right triangle with squares on sides",
        "quality": "l"
    }, timeout=180)
    has_video = "video_b64" in r and bool(r.get("video_b64"))
    print(f"    ok={r.get('ok')}, has_video={has_video}, keys={list(r.keys())}")
    return r


test("POST /manim/render (Pythagorean proof)", test_manim)

# -- 12. TTS ---------------------------------------------------------------
print("\n-- 12. Text-to-Speech (Kokoro) --")


def test_tts():
    r = post("/tts/speak", {
        "text": "Welcome to EduVex! Let's learn together.",
        "voice": "af_heart",
        "speed": 1.0
    })
    check(r.get("ok"), f"TTS failed: {r}")
    engine = r.get("engine", "?")
    has_audio = bool(r.get("audio_b64"))
    print(f"    engine={engine}, has_audio={has_audio}")
    return r


test("POST /tts/speak", test_tts)

# -- 13. EXPLORE (Free Ask) ------------------------------------------------
print("\n-- 13. Free Explore / Ask --")


def test_explore():
    r = post("/explore/ask", {
        "query": "What is the difference between speed and velocity?",
        "class_num": 9, "subject": "Science", "top_k": 3
    })
    check(r.get("ok"), f"Explore failed: {r}")
    print(f"    answer_len={len(r.get('answer', ''))}, sources={len(r.get('sources', []))}")
    return r


test("POST /explore/ask (RAG + LLM synthesis)", test_explore)

# -- 14. REVISION -----------------------------------------------------------
print("\n-- 14. Quick Revision (Flashcards + MCQs) --")


def test_revision():
    r = post("/revision/generate", {
        "class_num": 9, "subject": "Science",
        "chapter_index": 1, "topic": "Matter in our Surroundings"
    })
    check(r.get("ok"), f"Revision failed: {r}")
    fc = r.get("flashcards", [])
    qs = r.get("questions", [])
    print(f"    flashcards={len(fc)}, mcqs={len(qs)}")
    return r


test("POST /revision/generate", test_revision)

# -- 15. PYQ ---------------------------------------------------------------
print("\n-- 15. PYQ (Past Year Questions) --")


def test_pyq_add():
    r = post("/pyq/add", {
        "class_num": 10, "subject": "Mathematics",
        "year": 2023,
        "question": "If the sum of the zeroes of the polynomial p(x) = (k^2 - 14)x^2 - 2x - 12 is 1, find the value of k.",
        "answer_key": "k = +/- 4",
        "marks": 2, "question_type": "SHORT"
    })
    check(r.get("ok"), f"PYQ add failed: {r}")
    print(f"    id={r.get('id')}")
    return r


def test_pyq_search():
    r = post("/pyq/search", {
        "class_num": 10, "subject": "Mathematics",
        "query": "zeroes of polynomial",
        "year_from": 2020, "year_to": 2024, "top_k": 3
    })
    check(r.get("ok"), f"PYQ search failed: {r}")
    print(f"    results={len(r.get('results', []))}")
    return r


test("POST /pyq/add", test_pyq_add)
test("POST /pyq/search", test_pyq_search)

# -- 16. PDF READER ---------------------------------------------------------
print("\n-- 16. PDF Reader Agent --")

vault = pathlib.Path.home() / ".eduvex" / "vault"
pdf_files = sorted(vault.glob("class09*/**/*.pdf"))[:1] if vault.exists() else []
if not pdf_files:
    pdf_files = sorted(vault.glob("**/*.pdf"))[:1] if vault.exists() else []

if pdf_files:
    pdf_path = str(pdf_files[0])

    def test_pdf_load():
        r = post("/pdf/load", {"source": pdf_path, "subject": "Mathematics"})
        check(r.get("ok"), f"PDF load failed: {r}")
        print(f"    total_pages={r.get('total_pages')}, topics={len(r.get('topics', []))}")
        return r

    def test_pdf_explain():
        r = post("/pdf/explain", {
            "topic_title": "Introduction",
            "topic_content": "Mathematics is the queen of all sciences. Numbers are fundamental to everything we do.",
            "subject": "Mathematics", "language": "en", "professor_name": "Vex"
        })
        check(r.get("ok"), f"PDF explain failed: {r}")
        print(f"    explanation_len={len(r.get('explanation', ''))}, key_points={len(r.get('key_points', []))}")
        return r

    test(f"POST /pdf/load ({pdf_files[0].name})", test_pdf_load)
    test("POST /pdf/explain (first topic)", test_pdf_explain)
else:
    print("  [SKIP] No vault PDFs found")

# -- 17. AI CHAT ------------------------------------------------------------
print("\n-- 17. AI Chat (Context-Aware) --")


def test_ai_chat_dashboard():
    r = post("/ai/chat", {
        "message": "What should I study today?",
        "context": {"page": "dashboard", "subject": "Mathematics"},
        "professor_name": "Vex", "student_name": "Arjun",
        "class_num": 9, "language": "en"
    })
    check(r.get("ok"), f"AI chat failed: {r}")
    print(f"    reply_len={len(r.get('reply', ''))}, model={r.get('model_used')}")
    return r


def test_ai_chat_lesson():
    r = post("/ai/chat", {
        "message": "Can you explain this concept more simply?",
        "context": {
            "page": "learn",
            "subject": "Physics",
            "chapter": "Physical World",
            "stepContent": "Physics deals with the study of the basic laws of nature."
        },
        "history": [
            {"role": "assistant", "content": "Let's start with the Physical World chapter!"},
            {"role": "user", "content": "This seems complex"}
        ],
        "professor_name": "Vex", "student_name": "Arjun",
        "class_num": 11, "language": "en"
    })
    check(r.get("ok"), f"AI chat 2 failed: {r}")
    print(f"    reply_len={len(r.get('reply', ''))}, model={r.get('model_used')}")
    return r


test("POST /ai/chat (dashboard context)", test_ai_chat_dashboard)
test("POST /ai/chat (lesson context)", test_ai_chat_lesson)

# -- 18. AI GREET -----------------------------------------------------------
print("\n-- 18. AI Greet --")


def test_greet_new():
    r = post("/ai/greet", {
        "student_name": "Arjun", "professor_name": "Vex",
        "class_num": 9, "subjects": ["Mathematics", "Science", "English"],
        "language": "en", "time_of_day": "morning", "returning_user": False
    })
    check(r.get("ok"), f"Greet failed: {r}")
    print(f"    greeting: {r.get('greeting', '')[:80]}...")
    return r


def test_greet_returning():
    r = post("/ai/greet", {
        "student_name": "Arjun", "professor_name": "Vex",
        "class_num": 10, "subjects": ["Physics", "Chemistry"],
        "language": "en", "time_of_day": "evening", "returning_user": True
    })
    check(r.get("ok"), f"Greet failed: {r}")
    print(f"    greeting: {r.get('greeting', '')[:80]}...")
    return r


test("POST /ai/greet (new user, morning)", test_greet_new)
test("POST /ai/greet (returning user, evening)", test_greet_returning)

# -- 19. AGENT COORDINATION ------------------------------------------------
print("\n-- 19. Agent Coordination (Director->Teacher->SkillAgent->RAG) --")


def test_coordination():
    r = post("/lesson/generate", {
        "class_num": 10, "subject": "Science",
        "chapter_index": 6, "chapter_title": "Life Processes"
    })
    check(r.get("ok"), f"Pipeline failed: {r}")
    les = r["lesson"]
    step_types = [s["type"] for s in les["steps"]]
    print(f"    steps={len(les['steps'])}, types={step_types}")
    print(f"    rag={les['rag_used']}, model={les['model_used']}")
    return les


test("Full pipeline: Director->Teacher->SkillAgent->RAG", test_coordination)

# -- 20. CROSS-AGENT FLOW -------------------------------------------------
print("\n-- 20. Cross-Agent Flow: Lesson -> Quiz -> Doubt -> Remediate --")
print("  Simulating complete student learning session...")


def test_flow_lesson():
    r = post("/lesson/generate", {
        "class_num": 9, "subject": "Science",
        "chapter_index": 5, "chapter_title": "The Fundamental Unit of Life"
    })
    check(r.get("ok"), f"Lesson failed: {r}")
    print(f"    steps={len(r['lesson']['steps'])}")
    return r["lesson"]


def test_flow_quiz():
    r = post("/quiz/generate", {
        "class_num": 9, "subject": "Science",
        "chapter_index": 5, "topic": "Cell structure",
        "num_questions": 3, "difficulty": "easy"
    })
    check(r.get("ok"), f"Quiz failed: {r}")
    print(f"    questions={len(r.get('questions', []))}")
    return r


def test_flow_doubt():
    r = post("/doubt/resolve", {
        "question": "What is the difference between plant cell and animal cell?",
        "current_step": {"content": "Cell is the basic unit of life", "type": "explain"},
        "subject": "Science", "class_num": 9, "chapter_index": 5, "attempt": 0
    })
    check(r.get("ok"), f"Doubt failed: {r}")
    print(f"    strategy={r.get('strategy')}, len={len(r.get('response', ''))}")
    return r


def test_flow_remediate():
    r = post("/remediate", {
        "question": "Which organelle is the powerhouse of the cell?",
        "student_answer": "Nucleus",
        "correct_answer": "Mitochondria",
        "explanation": "Mitochondria produces energy via cellular respiration",
        "subject": "Science", "class_num": 9, "chapter_index": 5,
        "consecutive_wrong": 3, "topic_context": "Cell organelles"
    })
    check(r.get("ok"), f"Remediation failed: {r}")
    print(f"    keys={list(r.keys())}")
    return r


def test_flow_exercise():
    r = post("/exercise/solve", {
        "question": "Explain the structure of a plant cell with diagram.",
        "subject": "Science", "class_num": 9,
        "hint_level": 1, "chapter_index": 5,
        "language": "en", "professor_name": "Vex"
    })
    check(r.get("ok"), f"Exercise failed: {r}")
    print(f"    response_len={len(r.get('response', ''))}")
    return r


test("Flow Step 1: Generate lesson", test_flow_lesson)
test("Flow Step 2: Generate quiz on same topic", test_flow_quiz)
test("Flow Step 3: Student asks doubt", test_flow_doubt)
test("Flow Step 4: Remediation after wrong answers", test_flow_remediate)
test("Flow Step 5: Exercise help", test_flow_exercise)

# ===========================================================================
print("\n" + "=" * 70)
print(f"  RESULTS: {PASS} passed, {FAIL} failed out of {PASS + FAIL} tests")
print("=" * 70)

if ISSUES:
    print(f"\n{len(ISSUES)} ISSUES FOUND:")
    for i, (name, err) in enumerate(ISSUES, 1):
        print(f"  {i}. {name}")
        print(f"     -> {err}")
else:
    print("\nAll tests passed!")

print()
