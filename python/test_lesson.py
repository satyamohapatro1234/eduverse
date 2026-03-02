import urllib.request, json, time

def test_lesson(class_num, subject, chapter_index, chapter_title):
    payload = json.dumps({
        "class_num": class_num,
        "subject": subject,
        "chapter_index": chapter_index,
        "chapter_title": chapter_title
    }).encode()
    print(f"\nTesting /lesson/generate: Class {class_num} {subject} Ch.{chapter_index} '{chapter_title}'")
    t = time.time()
    req = urllib.request.Request(
        "http://127.0.0.1:7432/lesson/generate",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    try:
        r = urllib.request.urlopen(req, timeout=120)
        data = json.loads(r.read())
        lesson = data.get("lesson", {})
        steps = lesson.get("steps", [])
        print(f"OK in {time.time()-t:.1f}s")
        print(f"ok={data['ok']} | steps={len(steps)} | model={lesson.get('model_used')} | rag={lesson.get('rag_used')}")
        if steps:
            print("Step 0:", steps[0]["type"], "|", steps[0]["content"][:120])
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read().decode())
    except Exception as e:
        print("ERR:", e)

# Test 1: Non-split subject
test_lesson(9, "Mathematics", 1, "Number Systems")

# Test 2: Split subject (Physics → PhysicsI + PhysicsII)
test_lesson(11, "Physics", 1, "Physical World")
