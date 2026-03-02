"""
Model Benchmark — Compare phi3:mini, qwen2.5-coder:3b, and llama3.2:3b
for EduVex lesson generation quality, speed, and resource usage.

Run: python benchmark_models.py
"""

import json
import time
import sys
import os
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import httpx

OLLAMA_BASE = "http://127.0.0.1:11434"

# ── Test prompts representing real EduVex workloads ──────────────────────────

TESTS = [
    {
        "name": "Lesson JSON (NCERT Science)",
        "type": "lesson_generation",
        "messages": [
            {"role": "system", "content": """You are Vex, an NCERT AI tutor. Output ONLY a JSON object, nothing else.
JSON schema: {"chapter":"<title>","subject":"<subject>","steps":[{"stepIndex":0,"totalSteps":5,"type":"explain","content":"<text>","visualization":null}]}
Rules: Exactly 5 steps. stepIndex 0-4. Follow pedagogical flow. No markdown."""},
            {"role": "user", "content": 'Create a 5-step NCERT lesson for Class 9 Science, Chapter 1: "Matter in Our Surroundings". Return the JSON object now:'},
        ],
        "max_tokens": 1500,
        "eval_criteria": ["valid_json", "has_steps", "step_count"],
    },
    {
        "name": "Teacher Rewrite (warm tone)",
        "type": "teacher_rewrite",
        "messages": [
            {"role": "system", "content": "You are Vex, a warm NCERT tutor. Rewrite in friendly, conversational tone. Max 4 sentences. Return ONLY the rewritten text."},
            {"role": "user", "content": "Subject: Science, Class 9\nStep type: explain\nOriginal: Matter is made up of particles. These particles are very small. There are spaces between them. Particles are in continuous motion.\n\nRewrite in friendly teacher tone:"},
        ],
        "max_tokens": 300,
        "eval_criteria": ["length_ok", "friendly_tone", "concise"],
    },
    {
        "name": "Doubt Resolution (Socratic)",
        "type": "doubt_resolution",
        "messages": [
            {"role": "system", "content": "You are Vex, an NCERT tutor helping with doubts. Use Socratic method — ask guiding questions instead of giving direct answers. Be warm and encouraging."},
            {"role": "user", "content": "I don't understand why ice floats on water. Isn't solid heavier than liquid?"},
        ],
        "max_tokens": 250,
        "eval_criteria": ["has_question", "encouraging", "scientifically_sound"],
    },
    {
        "name": "Code Generation (Python)",
        "type": "code_generation",
        "messages": [
            {"role": "system", "content": "You are a Python coding assistant. Write clean, working code. Include comments."},
            {"role": "user", "content": "Write a Python function to calculate the area and perimeter of a triangle given three sides using Heron's formula."},
        ],
        "max_tokens": 400,
        "eval_criteria": ["has_code", "has_function", "has_heron"],
    },
    {
        "name": "Quiz Generation (MCQ)",
        "type": "quiz_generation",
        "messages": [
            {"role": "system", "content": "Generate a multiple choice question for NCERT Class 9 Science. Format: Question, A) B) C) D) options, Answer line."},
            {"role": "user", "content": "Topic: States of matter. Generate 1 MCQ about the arrangement of particles in solids, liquids, and gases."},
        ],
        "max_tokens": 200,
        "eval_criteria": ["has_options", "has_answer"],
    },
]

MODELS = ["phi3:mini", "qwen2.5-coder:3b", "llama3.2:3b", "granite3.2-vision:2b"]


def check_model_available(model: str) -> bool:
    try:
        resp = httpx.get(f"{OLLAMA_BASE}/api/tags", timeout=5)
        models = resp.json().get("models", [])
        names = {m["name"] for m in models}
        return model in names
    except Exception:
        return False


def run_single(model: str, messages: list, max_tokens: int) -> dict:
    """Run a single LLM call and collect metrics."""
    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "options": {"num_predict": max_tokens},
    }

    t_start = time.time()
    try:
        resp = httpx.post(f"{OLLAMA_BASE}/api/chat", json=payload, timeout=120.0)
        t_end = time.time()

        if resp.status_code != 200:
            return {"error": f"HTTP {resp.status_code}", "time_s": t_end - t_start}

        data = resp.json()
        text = data.get("message", {}).get("content", "")
        eval_count = data.get("eval_count", 0)
        prompt_eval = data.get("prompt_eval_count", 0)
        total_dur = data.get("total_duration", 0) / 1e9  # nanoseconds to seconds
        eval_dur = data.get("eval_duration", 0) / 1e9

        tokens_per_sec = eval_count / eval_dur if eval_dur > 0 else 0

        return {
            "text": text,
            "time_s": round(t_end - t_start, 2),
            "total_duration_s": round(total_dur, 2),
            "eval_count": eval_count,
            "prompt_eval_count": prompt_eval,
            "tokens_per_sec": round(tokens_per_sec, 1),
            "text_length": len(text),
        }
    except Exception as e:
        return {"error": str(e), "time_s": round(time.time() - t_start, 2)}


def evaluate_quality(text: str, criteria: list, test_type: str) -> dict:
    """Evaluate output quality based on criteria."""
    scores = {}

    if "valid_json" in criteria:
        try:
            # Try to extract JSON
            import re
            text_clean = re.sub(r'^```(?:json)?\s*', '', text.strip(), flags=re.MULTILINE)
            text_clean = re.sub(r'\s*```$', '', text_clean, flags=re.MULTILINE)
            match = re.search(r'\{[\s\S]+\}', text_clean)
            if match:
                json.loads(match.group())
                scores["valid_json"] = True
            else:
                scores["valid_json"] = False
        except Exception:
            scores["valid_json"] = False

    if "has_steps" in criteria:
        scores["has_steps"] = '"steps"' in text or '"stepIndex"' in text

    if "step_count" in criteria:
        import re
        steps = re.findall(r'"stepIndex"\s*:\s*\d', text)
        scores["step_count"] = len(steps)

    if "length_ok" in criteria:
        sentences = text.count('.') + text.count('!') + text.count('?')
        scores["length_ok"] = 1 <= sentences <= 6

    if "friendly_tone" in criteria:
        friendly_words = ["you", "let's", "let us", "we", "imagine", "think", "notice"]
        scores["friendly_tone"] = any(w in text.lower() for w in friendly_words)

    if "concise" in criteria:
        scores["concise"] = len(text) < 500

    if "has_question" in criteria:
        scores["has_question"] = "?" in text

    if "encouraging" in criteria:
        enc_words = ["great", "good", "excellent", "nice", "wonderful", "think", "consider"]
        scores["encouraging"] = any(w in text.lower() for w in enc_words)

    if "scientifically_sound" in criteria:
        # For the ice/water question, should mention density/hydrogen bonds/anomalous expansion
        sci_words = ["density", "hydrogen", "expand", "volume", "anomalous", "less dense", "lighter"]
        scores["scientifically_sound"] = any(w in text.lower() for w in sci_words)

    if "has_code" in criteria:
        scores["has_code"] = "def " in text or "function" in text or "import " in text

    if "has_function" in criteria:
        scores["has_function"] = "def " in text

    if "has_heron" in criteria:
        scores["has_heron"] = "sqrt" in text.lower() or "math.sqrt" in text.lower() or "**0.5" in text

    if "has_options" in criteria:
        scores["has_options"] = all(f"{c})" in text or f"{c}." in text for c in "ABCD")

    if "has_answer" in criteria:
        scores["has_answer"] = "answer" in text.lower() or "correct" in text.lower()

    # Overall quality score (percentage of criteria passed)
    bool_scores = [v for v in scores.values() if isinstance(v, bool)]
    quality_pct = round(sum(bool_scores) / len(bool_scores) * 100) if bool_scores else 0
    scores["quality_pct"] = quality_pct

    return scores


def run_benchmark():
    print("=" * 80)
    print("  EduVex Model Benchmark")
    print(f"  Models: {', '.join(MODELS)}")
    print(f"  Tests: {len(TESTS)}")
    print("=" * 80)

    # Check which models are available
    available = {}
    for m in MODELS:
        avail = check_model_available(m)
        available[m] = avail
        print(f"  {'✓' if avail else '✗'} {m}: {'available' if avail else 'NOT INSTALLED'}")

    active_models = [m for m in MODELS if available[m]]
    if not active_models:
        print("\nERROR: No models available! Start Ollama first.")
        return

    print(f"\nRunning benchmarks with: {', '.join(active_models)}\n")

    results = {m: [] for m in active_models}
    summary = {m: {"total_time": 0, "total_tokens": 0, "avg_quality": 0, "avg_tps": 0} for m in active_models}

    for test in TESTS:
        print(f"\n{'─' * 60}")
        print(f"  Test: {test['name']}")
        print(f"{'─' * 60}")

        for model in active_models:
            print(f"  Running {model}...", end=" ", flush=True)

            result = run_single(model, test["messages"], test["max_tokens"])

            if "error" in result:
                print(f"ERROR: {result['error']} ({result['time_s']}s)")
                results[model].append({
                    "test": test["name"], "error": result["error"],
                    "time_s": result["time_s"], "quality": {"quality_pct": 0},
                })
                continue

            quality = evaluate_quality(result["text"], test["eval_criteria"], test["type"])

            print(f"OK  time={result['time_s']}s  tokens={result['eval_count']}  "
                  f"tps={result['tokens_per_sec']}  quality={quality['quality_pct']}%")

            results[model].append({
                "test": test["name"],
                "time_s": result["time_s"],
                "eval_count": result["eval_count"],
                "tokens_per_sec": result["tokens_per_sec"],
                "text_length": result["text_length"],
                "quality": quality,
                "text_preview": result["text"][:200] + "..." if len(result["text"]) > 200 else result["text"],
            })

            summary[model]["total_time"] += result["time_s"]
            summary[model]["total_tokens"] += result["eval_count"]

            # Cool down between models to reduce thermal issues
            time.sleep(1)

    # ── Summary Report ────────────────────────────────────────────────────────
    print("\n" + "=" * 80)
    print("  BENCHMARK RESULTS")
    print("=" * 80)

    for model in active_models:
        model_results = [r for r in results[model] if "error" not in r]
        if not model_results:
            print(f"\n  {model}: ALL TESTS FAILED")
            continue

        avg_time = sum(r["time_s"] for r in model_results) / len(model_results)
        avg_tps = sum(r["tokens_per_sec"] for r in model_results) / len(model_results)
        avg_quality = sum(r["quality"]["quality_pct"] for r in model_results) / len(model_results)
        total_time = summary[model]["total_time"]

        summary[model]["avg_time"] = round(avg_time, 2)
        summary[model]["avg_tps"] = round(avg_tps, 1)
        summary[model]["avg_quality"] = round(avg_quality, 1)

        print(f"\n  📊 {model}")
        print(f"     Avg time/call:      {avg_time:.2f}s")
        print(f"     Avg tokens/sec:     {avg_tps:.1f}")
        print(f"     Avg quality:        {avg_quality:.0f}%")
        print(f"     Total benchmark:    {total_time:.1f}s")
        print(f"     Tests passed:       {len(model_results)}/{len(TESTS)}")

        for r in model_results:
            q = r["quality"]["quality_pct"]
            icon = "✓" if q >= 70 else "△" if q >= 40 else "✗"
            print(f"       {icon} {r['test']}: {r['time_s']}s, {q}% quality, {r['tokens_per_sec']} tok/s")

    # ── Recommendation ─────────────────────────────────────────────────────────
    print("\n" + "─" * 80)
    print("  RECOMMENDATION")
    print("─" * 80)

    # Score = quality * 0.5 + speed_factor * 0.3 + efficiency * 0.2
    best_model = None
    best_score = -1
    for model in active_models:
        s = summary[model]
        if s["avg_tps"] == 0:
            continue
        quality_score = s["avg_quality"] / 100
        speed_score = min(1.0, s["avg_tps"] / 30)  # normalize to ~30 tps max
        eff_score = min(1.0, 15 / max(s.get("avg_time", 999), 0.1))  # faster = better, 15s = baseline
        composite = quality_score * 0.5 + speed_score * 0.3 + eff_score * 0.2
        summary[model]["composite_score"] = round(composite, 3)
        print(f"  {model}: composite={composite:.3f} (quality={quality_score:.2f}, speed={speed_score:.2f}, efficiency={eff_score:.2f})")
        if composite > best_score:
            best_score = composite
            best_model = model

    if best_model:
        print(f"\n  🏆 RECOMMENDED DEFAULT MODEL: {best_model} (score: {best_score:.3f})")
    print()

    # Save results to file
    report_path = Path(__file__).parent / "benchmark_results.json"
    report = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "models": active_models,
        "results": results,
        "summary": summary,
        "recommendation": best_model,
    }
    report_path.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print(f"  Full results saved to: {report_path}")

    return report


if __name__ == "__main__":
    run_benchmark()
