"""Second targeted probe for gaps from probe_ncert_slow.py results."""
import urllib.request, ssl, time, json
from pathlib import Path

ssl_ctx = ssl.create_default_context()
ssl_ctx.check_hostname = False
ssl_ctx.verify_mode = ssl.CERT_NONE

BASE  = "https://ncert.nic.in/textbook/pdf/"
DELAY = 0.25

def ok(code, ch):
    try:
        url = f"{BASE}{code}{ch:02d}.pdf"
        r = urllib.request.urlopen(
            urllib.request.Request(url, method="HEAD"), timeout=10, context=ssl_ctx)
        return r.status == 200
    except Exception:
        return False

def probe(code, max_ch=22):
    out, miss = [], 0
    for ch in range(1, max_ch+1):
        if ok(code, ch):
            out.append(ch); miss = 0
        else:
            miss += 1
            if miss >= 3: break
        time.sleep(DELAY)
    return out

CANDIDATES = [
    # ── Class 6 — try alternate patterns ─────────────────────────────────────
    (6, "Mathematics",  "fmm1"),    # Math Magic style
    (6, "Mathematics",  "fmm"),
    (6, "Science",      "fsc1"),
    (6, "Science",      "fsc"),
    (6, "Science",      "fns1"),
    (6, "History",      "fss1"),    # Social Science part 1
    (6, "History",      "fhss"),
    (6, "Geography",    "fss2"),
    (6, "Civics",       "fss4"),
    (6, "Hindi",        "fvt1"),    # Vasant short
    (6, "Hindi",        "fhvt1"),
    (6, "English",      "fhk1"),    # Honeysuckle
    (6, "English",      "fhsk1"),
    # ── Class 7 — fill gaps ───────────────────────────────────────────────────
    (7, "Mathematics",  "gm1"),
    (7, "Mathematics",  "gmm1"),
    (7, "Mathematics",  "gmat1"),
    (7, "Civics",       "gcss1"),
    (7, "Civics",       "gss4"),
    (7, "Civics",       "gpl1"),
    (7, "Hindi",        "ghvt1"),
    (7, "Hindi",        "gvt1"),
    (7, "Hindi",        "gkt1"),    # Kritika?
    (7, "HindiSupp",    "gdvr1"),
    (7, "English",      "gehc1"),   # Honeycomb
    (7, "English",      "ghc1"),
    (7, "EnglishSupp",  "gaht1"),   # An Alien Hand
    # ── Class 8 — fill gaps ───────────────────────────────────────────────────
    (8, "Mathematics",  "hm1"),
    (8, "Mathematics",  "hmm1"),
    (8, "Mathematics",  "hrat1"),   # Rational numbers?
    (8, "Science",      "hsc1"),
    (8, "Science",      "hns1"),
    (8, "History",      "hhs1"),
    (8, "History",      "hips1"),
    (8, "History",      "hss1"),
    (8, "Civics",       "hss4"),
    (8, "Hindi",        "hvt1"),
    (8, "Hindi",        "hhvt1"),
    (8, "English",      "hhd1"),    # Honeydew
    (8, "English",      "hehd1"),
    (8, "EnglishSupp",  "hisg1"),   # It So Happened
    # ── Class 11 — fill gaps ──────────────────────────────────────────────────
    (11, "History",     "kehh2"),
    (11, "History",     "kith1"),
    (11, "History",     "kth1"),
    (11, "Geography",   "kfpg1"),
    (11, "Geography",   "kipe1"),
    (11, "Geography",   "kige1"),
    (11, "Geography",   "kpge1"),
    (11, "Hindi",       "khar1"),   # Aroh
    (11, "Hindi",       "kar1"),
    (11, "Hindi",       "khvt1"),
    (11, "HindiSupp",   "khan1"),   # Antral
    (11, "HindiSupp",   "kan1"),
    # ── Class 12 — fill gaps ──────────────────────────────────────────────────
    (12, "Geography",   "lfpg1"),
    (12, "Geography",   "lhge1"),
    (12, "Geography",   "lipe1"),
    (12, "Geography",   "lpge1"),
    (12, "History",     "lehh3"),
    (12, "EnglishSupp", "lvst1"),   # Vistas
    (12, "EnglishSupp", "lvis1"),
    (12, "Hindi",       "lar1"),    # Aroh II
    (12, "Hindi",       "lhar1"),
    (12, "HindiSupp",   "lan1"),
    (12, "HindiSupp",   "lhan1"),
    (12, "Sociology",   "lso1"),
    (12, "Sociology",   "lsoc1"),
    (11, "Sociology",   "kso1"),
    (11, "Sociology",   "ksoc1"),
]

existing = json.loads(Path("ncert_verified.json").read_text())
results  = dict(existing)

total = len(CANDIDATES)
print(f"Targeted probe: {total} candidates…\n")

for idx, (cls, subject, code) in enumerate(CANDIDATES):
    key = f"{cls}|{subject}|{code}"
    if key in results:
        print(f"[{idx+1:3d}/{total}] skip  cl{cls:2d} {subject:<15} {code} (already verified)")
        continue
    print(f"[{idx+1:3d}/{total}] probe cl{cls:2d} {subject:<15} {code}…", end=" ", flush=True)
    chapters = probe(code)
    if chapters:
        results[key] = chapters
        print(f"✅ {len(chapters)} ch  ch{chapters[0]:02d}-{chapters[-1]:02d}")
    else:
        print("✗")

Path("ncert_verified.json").write_text(json.dumps(results, indent=2))
print("\n✅ ncert_verified.json updated")

# Print summary
print("\n" + "="*60)
for key, chs in sorted(results.items(), key=lambda x: (int(x[0].split("|")[0]), x[0].split("|")[1])):
    cls_s, subj, code = key.split("|")
    cls = int(cls_s)
    n = len(chs)
    gap = f"ch{chs[0]:02d}-{chs[-1]:02d}"
    print(f"  ({cls:2d}, '{subj:<14}', '{code}', {n:2d})  # {gap}")
