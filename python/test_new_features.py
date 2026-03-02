"""Quick test of new features: Gemini, qwen2.5-coder, usage tracking, conversational AI."""
import requests
import json

BASE = "http://localhost:7432"

def test(label, response, show_keys=None):
    data = response.json()
    status = "PASS" if response.status_code == 200 else "FAIL"
    print(f"[{status}] {label} — HTTP {response.status_code}")
    if show_keys:
        for k in show_keys:
            v = data.get(k, "?")
            if isinstance(v, str) and len(v) > 200:
                v = v[:200] + "..."
            print(f"       {k}: {v}")
    return data


print("=" * 60)
print("  EduVex Feature Test — New: Gemini + CodeModel + Usage")
print("=" * 60)

# 1. Usage summary
r = requests.get(f"{BASE}/usage/summary")
test("Usage Summary", r, ["api_calls", "tokens_used", "chapters_studied_today", "remaining_calls", "should_use_local"])

# 2. Usage context (AI-friendly)
r = requests.get(f"{BASE}/usage/context")
test("Usage Context", r, ["context"])

# 3. LLM Models list
r = requests.get(f"{BASE}/llm/models")
test("LLM Models", r, ["ollama_models", "cloud_provider", "code_model", "default_model"])

# 4. AI Chat — conversational, through LLM (not pre-coded)
print("\n--- Conversational AI (through LLM, not pre-coded) ---")
r = requests.post(f"{BASE}/ai/chat", json={
    "message": "Hi! I'm confused about photosynthesis. Can you explain it simply?",
    "professor_name": "Vex",
    "student_name": "Arjun",
    "class_num": 9,
    "context": {"page": "explore", "subject": "Science"},
}, timeout=120)
test("AI Chat (Science)", r, ["model_used", "reply"])

# 5. AI Greet — dynamic, LLM-generated
r = requests.post(f"{BASE}/ai/greet", json={
    "student_name": "Arjun",
    "professor_name": "Vex",
    "class_num": 9,
    "subjects": ["Mathematics", "Science"],
    "time_of_day": "evening",
    "returning_user": True,
}, timeout=60)
test("AI Greet (returning)", r, ["model_used", "greeting"])

# 6. Code Model — should use qwen2.5-coder:3b
print("\n--- Code Model (qwen2.5-coder:3b) ---")
r = requests.post(f"{BASE}/llm/complete", json={
    "messages": [{"role": "user", "content": "Write a Python function is_prime(n) that returns True if n is prime. Return ONLY code."}],
    "request_type": "code",
    "max_tokens": 200,
}, timeout=120)
test("Code Generation", r, ["model_used", "text"])

# 7. Doubt resolution — LLM conversational, not scripted
print("\n--- Doubt Engine (LLM-powered conversation) ---")
r = requests.post(f"{BASE}/doubt/resolve", json={
    "question": "I don't understand why mitosis has 4 phases. What's the point of each?",
    "current_step": {"content": "Cell division: Mitosis has 4 phases: Prophase, Metaphase, Anaphase, Telophase"},
    "subject": "Science",
    "class_num": 9,
    "chapter_index": 5,
    "attempt": 0,
}, timeout=120)
test("Doubt Resolve", r, ["strategy", "response", "model_used"])

# 8. Exercise solver — Socratic teaching through LLM
print("\n--- Exercise Solver (Socratic) ---")
r = requests.post(f"{BASE}/exercise/solve", json={
    "question": "Find the value of x if 2x + 5 = 15",
    "subject": "Mathematics",
    "class_num": 9,
    "hint_level": 0,
}, timeout=120)
test("Exercise Solve (Socratic)", r, ["hint", "model_used"])

# 9. Usage after all tests
print("\n--- Final Usage Stats ---")
r = requests.get(f"{BASE}/usage/summary")
data = test("Usage After Tests", r, ["api_calls", "tokens_used", "models_used", "should_warn"])

print("\n" + "=" * 60)
print(f"  Total API calls today: {data.get('api_calls', '?')}")
print(f"  Total tokens used: {data.get('tokens_used', '?')}")
print(f"  Models used: {json.dumps(data.get('models_used', {}), indent=2)}")
print("=" * 60)
