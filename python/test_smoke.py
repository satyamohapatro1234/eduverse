"""Quick smoke test — tests critical path only, with short timeouts."""
import json, time, urllib.request

BASE = "http://127.0.0.1:7432"

def post(path, body, timeout=45):
    r = urllib.request.urlopen(urllib.request.Request(
        f"{BASE}{path}", data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"}, method="POST"), timeout=timeout)
    return json.loads(r.read())

def get(path, timeout=10):
    return json.loads(urllib.request.urlopen(f"{BASE}{path}", timeout=timeout).read())

results = []

def t(name, fn):
    t0 = time.time()
    try:
        r = fn()
        dt = time.time() - t0
        print(f"  PASS {name} ({dt:.1f}s)")
        results.append(("PASS", name))
        return r
    except Exception as e:
        dt = time.time() - t0
        print(f"  FAIL {name} ({dt:.1f}s) -> {str(e)[:150]}")
        results.append(("FAIL", name))

print("=== EduVex Quick Smoke Test ===\n")

# 1. Health
t("Health", lambda: get("/health"))

# 2. Usage tracking
t("Usage summary", lambda: get("/usage/summary"))

# 3. Models info
t("LLM models", lambda: get("/llm/models"))

# 4. AI Chat (short prompt)
def test_chat():
    r = post("/ai/chat", {"message": "What is 2+2?", "student_name": "Test", "class_num": 9})
    assert r.get("ok"), f"Chat failed: {r}"
    assert len(r.get("reply", "")) > 5, "Reply too short"
    print(f"    model={r.get('model_used')}, reply_len={len(r['reply'])}")
    return r
t("AI Chat", test_chat)

# 5. AI Greet
def test_greet():
    r = post("/ai/greet", {"student_name": "Arjun", "class_num": 9, "subjects": ["Math"], "returning_user": True})
    assert r.get("ok"), f"Greet failed: {r}"
    print(f"    model={r.get('model_used')}, greeting={r['greeting'][:80]}")
    return r
t("AI Greet", test_greet)

# 6. Vault query (Math class 9)
def test_vault():
    r = post("/vault/query", {"class_num": 9, "subject": "Mathematics", "query": "quadratic equations", "top_k": 3})
    assert "results" in r, f"No results: {r}"
    print(f"    chunks={len(r['results'])}")
    return r
t("Vault query", test_vault)

# 7. Quiz generation
def test_quiz():
    r = post("/quiz/generate", {"class_num": 9, "subject": "Mathematics", "chapter_index": 1, "topic": "polynomials", "num_questions": 2, "difficulty": "easy"})
    assert r.get("ok"), f"Quiz fail: {r}"
    print(f"    questions={len(r.get('questions', []))}")
    return r
t("Quiz generate", test_quiz)

# 8. Diagram
def test_diagram():
    r = post("/diagram/generate", {"concept": "water cycle", "subject": "Science"})
    assert r.get("ok"), f"Diagram fail: {r}"
    print(f"    svg_len={len(r.get('svg', ''))}")
    return r
t("Diagram", test_diagram)

# 9. OpenClaw p5
def test_p5():
    r = post("/openclaw/run", {"action": "p5", "concept": "sine wave", "subject": "Math"})
    assert r.get("ok"), f"P5 fail: {r}"
    print(f"    code_len={len(r.get('code', ''))}")
    return r
t("OpenClaw p5", test_p5)

# 10. Usage after tests
def test_usage_after():
    r = get("/usage/summary")
    print(f"    calls={r.get('api_calls')}, tokens={r.get('tokens_used')}, models={r.get('models_used')}")
    return r
t("Usage after tests", test_usage_after)

print(f"\n=== RESULTS: {sum(1 for s,_ in results if s=='PASS')} passed, {sum(1 for s,_ in results if s=='FAIL')} failed out of {len(results)} ===")
for s, n in results:
    if s == "FAIL":
        print(f"  FAILED: {n}")
