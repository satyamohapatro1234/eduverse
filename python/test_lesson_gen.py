"""Quick test: generate a lesson using the new model routing."""
import sys, time
sys.path.insert(0, ".")
from agents.director import generate_lesson

stages = []
def on_progress(stage, pct):
    stages.append((stage, pct))
    print(f"  [{pct:3d}%] {stage}")

print("Starting lesson generation with new model routing...")
t0 = time.time()
result = generate_lesson(
    class_num=9, subject="Science", chapter_index=1,
    chapter_title="Matter in Our Surroundings",
    on_progress=on_progress,
    force_refresh=True,
)
elapsed = time.time() - t0

print(f"\n=== RESULT ===")
print(f"  Model used:  {result.get('model_used', 'unknown')}")
print(f"  Total time:  {elapsed:.1f}s")
print(f"  Steps:       {len(result.get('steps', []))}")
print(f"  RAG used:    {result.get('rag_used')}")
print(f"  Timings:     {result.get('timings', {})}")
if result.get("steps"):
    print(f"\n  Step 0 preview: {result['steps'][0].get('content', '')[:150]}...")
    for i, s in enumerate(result["steps"]):
        model = s.get("model_used", "-")
        print(f"  Step {i} ({s['type']}): model={model}, len={len(s.get('content',''))}")
