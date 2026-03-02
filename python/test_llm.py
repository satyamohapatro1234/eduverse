import sys
sys.path.insert(0, ".")
from llm_router import route_completion
msgs = [
    {"role": "system", "content": "You are a JSON API. Return ONLY valid JSON with no markdown fences."},
    {"role": "user", "content": 'Return exactly: {"ok": true, "steps": [{"type": "explain", "content": "Hello student", "stepIndex": 0, "totalSteps": 1}]}'}
]
r = route_completion(msgs, max_tokens=200)
print("Model:", r["model_used"])
print("Raw output:")
print(r["text"][:500])

# Test JSON parse
import json, re
text = r["text"].strip()
text = re.sub(r'^```(?:json)?\s*', '', text, flags=re.MULTILINE)
text = re.sub(r'\s*```$', '', text, flags=re.MULTILINE)
try:
    parsed = json.loads(text)
    print("JSON parse: OK", list(parsed.keys()))
except Exception as e:
    print("JSON parse FAILED:", e)
    # Try to find JSON block
    m = re.search(r'\{[\s\S]+\}', text)
    if m:
        try:
            parsed = json.loads(m.group())
            print("Extracted JSON: OK", list(parsed.keys()))
        except:
            print("Could not extract JSON either")
