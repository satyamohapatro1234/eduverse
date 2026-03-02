"""
EduVex Smoke Test — P7-07
Tests one lesson per class (Class 1–12) against the running FastAPI backend.

Usage:
    # Start backend first: cd python && python main.py
    python tests/smoke_test.py           # all classes
    python tests/smoke_test.py 9         # single class
    python tests/smoke_test.py 9 10 11   # specific classes

Exit code 0 = all passed, 1 = any failure.
"""
from __future__ import annotations

import sys
import time
import json
import httpx

BASE_URL = "http://127.0.0.1:7432"

# One representative subject+chapter per class
SMOKE_CASES = [
    (1,  "Mathematics",  1, "Shapes and Space"),
    (2,  "Mathematics",  1, "What is Long, What is Round?"),
    (3,  "Mathematics",  1, "Where to Look From"),
    (4,  "Mathematics",  1, "Building with Bricks"),
    (5,  "Mathematics",  1, "The Fish Tale"),
    (6,  "Mathematics",  1, "Knowing Our Numbers"),
    (7,  "Mathematics",  1, "Integers"),
    (8,  "Mathematics",  1, "Rational Numbers"),
    (9,  "Mathematics",  1, "Number Systems"),
    (10, "Mathematics",  1, "Real Numbers"),
    (11, "Mathematics",  1, "Sets"),
    (12, "Mathematics",  1, "Relations and Functions"),
]

PASS = "\033[92m✅ PASS\033[0m"
FAIL = "\033[91m❌ FAIL\033[0m"
SKIP = "\033[93m⏭  SKIP\033[0m"

def check_health(client: httpx.Client) -> bool:
    try:
        r = client.get(f"{BASE_URL}/health", timeout=5)
        data = r.json()
        if data.get("status") == "ok":
            print(f"  🩺 Backend health: OK  (llm_reachable={data.get('llm_reachable')})")
            return True
        print(f"  🩺 Backend health: {data}")
        return False
    except Exception as e:
        print(f"  🩺 Backend unreachable: {e}")
        return False


def smoke_lesson(client: httpx.Client, class_num: int, subject: str,
                 chapter_index: int, chapter_title: str) -> tuple[bool, str]:
    """
    Fires a lesson:start equivalent via the HTTP /lesson/start endpoint.
    Returns (passed, message).
    """
    payload = {
        "class_num":      class_num,
        "subject":        subject,
        "chapter_index":  chapter_index,
        "chapter_title":  chapter_title,
        "student_id":     1,
        "language":       "en",
    }
    try:
        r = client.post(f"{BASE_URL}/lesson/start", json=payload, timeout=90)
        if r.status_code != 200:
            return False, f"HTTP {r.status_code}: {r.text[:200]}"
        data = r.json()
        if not data.get("ok"):
            return False, f"ok=False: {data.get('error', '?')}"
        steps = data.get("steps") or data.get("lesson", {}).get("steps", [])
        if not steps:
            return False, "No steps returned"
        return True, f"{len(steps)} steps, first='{str(steps[0].get('content',''))[:60]}...'"
    except httpx.TimeoutException:
        return False, "Timeout (>90s) — LLM too slow?"
    except Exception as e:
        return False, str(e)


def main(args: list[str]) -> int:
    # Filter classes if specified on CLI
    if args:
        try:
            wanted = {int(a) for a in args}
            cases = [c for c in SMOKE_CASES if c[0] in wanted]
        except ValueError:
            print(f"Invalid args: {args!r}\nUsage: python smoke_test.py [class_num ...]")
            return 1
    else:
        cases = SMOKE_CASES

    print("\n" + "=" * 60)
    print("  EduVex Smoke Test — Class 1–12")
    print("=" * 60)

    results: list[tuple[int, bool, str]] = []
    with httpx.Client() as client:
        if not check_health(client):
            print("\n  ⛔ Backend not running. Start with: cd python && python main.py\n")
            return 1

        print()
        for class_num, subject, chapter_index, chapter_title in cases:
            label = f"Class {class_num:>2} · {subject:<14} Ch.{chapter_index} — {chapter_title}"
            sys.stdout.write(f"  Testing {label} … ")
            sys.stdout.flush()
            t0 = time.time()
            ok, msg = smoke_lesson(client, class_num, subject, chapter_index, chapter_title)
            elapsed = time.time() - t0
            status = PASS if ok else FAIL
            print(f"{status}  ({elapsed:.1f}s)  {msg}")
            results.append((class_num, ok, msg))

    print()
    passed = sum(1 for _, ok, _ in results if ok)
    failed = len(results) - passed
    print(f"  Results: {passed}/{len(results)} passed" + (f", {failed} failed" if failed else ""))

    if failed > 0:
        print("\n  Failed classes:")
        for class_num, ok, msg in results:
            if not ok:
                print(f"    Class {class_num}: {msg}")
    print("=" * 60 + "\n")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
