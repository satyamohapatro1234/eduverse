"""
Polite sequential NCERT URL prober.
Tests one URL at a time with a small delay to avoid rate-limiting.
Run from eduvex/python/:   python probe_ncert_slow.py
Results saved to ncert_verified.json
"""
import urllib.request, ssl, time, json
from pathlib import Path

ssl_ctx = ssl.create_default_context()
ssl_ctx.check_hostname = False
ssl_ctx.verify_mode = ssl.CERT_NONE

BASE = "https://ncert.nic.in/textbook/pdf/"
DELAY = 0.25   # seconds between requests

def head_ok(code: str, ch: int) -> bool:
    url = f"{BASE}{code}{ch:02d}.pdf"
    try:
        req = urllib.request.Request(url, method="HEAD")
        r = urllib.request.urlopen(req, timeout=10, context=ssl_ctx)
        return r.status == 200
    except Exception:
        return False

def probe(code: str, max_ch: int = 22) -> list[int]:
    """Return list of chapters that exist for this code."""
    chapters = []
    consecutive_miss = 0
    for ch in range(1, max_ch + 1):
        ok = head_ok(code, ch)
        time.sleep(DELAY)
        if ok:
            chapters.append(ch)
            consecutive_miss = 0
        else:
            consecutive_miss += 1
            if consecutive_miss >= 3:   # stop after 3 misses in a row
                break
    return chapters

# ── Curated candidate list (class, subject_label, code) ──────────────────────
# Based on NCERT book naming conventions, book codes, and partial scan results.
# Format: NCERT uses {class_letter}{book_abbreviation}{optional_part_num}
#   a=cl1, b=cl2, c=cl3, d=cl4, e=cl5,
#   f=cl6, g=cl7, h=cl8, i=cl9, j=cl10, k=cl11, l=cl12

CANDIDATES = [
    # ── Class 1 ────────────────────────────────────────────────────────────────
    (1, "Mathematics",   "aemh"),    # Math Magic
    (1, "Hindi",         "arb1"),    # Rimjhim 1
    (1, "English",       "aerr1"),   # Marigold
    (1, "English",       "aer1"),
    (1, "English",       "amrb1"),

    # ── Class 2 ────────────────────────────────────────────────────────────────
    (2, "Mathematics",   "bemh"),
    (2, "Hindi",         "brb1"),    # Rimjhim 2
    (2, "English",       "berr1"),   # Marigold 2
    (2, "English",       "ber1"),
    (2, "English",       "bmrb1"),

    # ── Class 3 ────────────────────────────────────────────────────────────────
    (3, "Mathematics",   "cemh"),
    (3, "EVS",           "cevs1"),   # Looking Around Part 1
    (3, "EVS",           "cevs2"),
    (3, "EVS",           "cls1"),
    (3, "Hindi",         "crb1"),    # Rimjhim 3
    (3, "English",       "cerr1"),   # Marigold 3
    (3, "English",       "cemj1"),

    # ── Class 4 ────────────────────────────────────────────────────────────────
    (4, "Mathematics",   "demh"),
    (4, "EVS",           "devs1"),
    (4, "EVS",           "dls1"),
    (4, "Hindi",         "drb1"),    # Rimjhim 4
    (4, "English",       "derr1"),   # Marigold 4
    (4, "English",       "demj1"),

    # ── Class 5 ────────────────────────────────────────────────────────────────
    (5, "Mathematics",   "eemh"),
    (5, "EVS",           "eevs1"),
    (5, "EVS",           "els1"),
    (5, "Hindi",         "erb1"),    # Rimjhim 5
    (5, "English",       "eerr1"),   # Marigold 5
    (5, "English",       "eemj1"),

    # ── Class 6 ────────────────────────────────────────────────────────────────
    (6, "Mathematics",   "femh1"),   # Class 6 Math is a single book often
    (6, "Mathematics",   "femh"),
    (6, "Science",       "fesc1"),
    (6, "Science",       "fesc"),
    (6, "History",       "fess1"),   # Our Pasts I
    (6, "History",       "fhss1"),
    (6, "Geography",     "fess2"),   # The Earth Our Habitat
    (6, "Geography",     "fgss1"),
    (6, "Civics",        "fess4"),   # Social and Political Life I
    (6, "Civics",        "fcss1"),
    (6, "Hindi",         "fvst1"),   # Vasant I
    (6, "Hindi",         "fdur1"),   # Durva I (supplementary)
    (6, "HindiSupp",     "fdur1"),
    (6, "English",       "fehh1"),   # Honeysuckle
    (6, "English",       "fehs1"),
    (6, "EnglishSupp",   "feit1"),   # A Pact With The Sun (supplementary)
    (6, "EnglishSupp",   "faps1"),

    # ── Class 7 ────────────────────────────────────────────────────────────────
    (7, "Mathematics",   "gemh1"),
    (7, "Mathematics",   "gemh"),
    (7, "Science",       "gesc1"),
    (7, "Science",       "gesc"),
    (7, "History",       "gess1"),   # Our Pasts II
    (7, "Geography",     "gess2"),   # Our Environment
    (7, "Civics",        "gess4"),   # Social and Political Life II
    (7, "Hindi",         "gvst1"),   # Vasant II
    (7, "HindiSupp",     "gdur1"),   # Durva II
    (7, "HindiSupp",     "gbm1"),    # Bal Mahabharat
    (7, "English",       "gehh1"),   # Honeycomb
    (7, "EnglishSupp",   "geit1"),   # An Alien Hand

    # ── Class 8 ────────────────────────────────────────────────────────────────
    (8, "Mathematics",   "hemh1"),
    (8, "Mathematics",   "hemh"),
    (8, "Science",       "hesc1"),
    (8, "Science",       "hesc"),
    (8, "History",       "hess1"),   # Our Pasts III Part 1
    (8, "History",       "hess2"),   # Our Pasts III Part 2
    (8, "Geography",     "hess3"),   # Resources and Development
    (8, "Civics",        "hess4"),   # Social and Political Life III
    (8, "Hindi",         "hvst1"),   # Vasant III
    (8, "HindiSupp",     "hdur1"),   # Durva III
    (8, "English",       "heit1"),   # Honeydew
    (8, "EnglishSupp",   "heit2"),   # It So Happened

    # ── Class 9 (all confirmed ✅) ──────────────────────────────────────────────
    (9, "Mathematics",   "iemh"),    # ✅
    (9, "Science",       "iesc"),    # ✅
    (9, "History",       "iess1"),   # ✅
    (9, "Geography",     "iess2"),   # ✅
    (9, "Economics",     "iess3"),   # ✅
    (9, "Civics",        "iess4"),   # ✅
    (9, "English",       "iebe1"),   # ✅ Beehive
    (9, "EnglishSupp",   "iemo1"),   # ✅ Moments
    (9, "Hindi",         "ihsp1"),   # ✅ Sparsh
    (9, "HindiSupp",     "ihsc1"),   # ✅ Sanchayan

    # ── Class 10 ───────────────────────────────────────────────────────────────
    (10, "Mathematics",  "jemh1"),   # ✅
    (10, "Science",      "jesc1"),
    (10, "Science",      "jesc"),
    (10, "History",      "jess1"),
    (10, "Geography",    "jess2"),
    (10, "Civics",       "jess4"),
    (10, "Economics",    "jess3"),
    (10, "English",      "jeff1"),   # ✅ First Flight
    (10, "EnglishSupp",  "jefp1"),   # Footprints Without Feet
    (10, "Hindi",        "jhsp1"),   # ✅ Sparsh II
    (10, "HindiSupp",    "jhsc1"),   # ✅ Sanchayan II

    # ── Class 11 ───────────────────────────────────────────────────────────────
    (11, "Mathematics",  "kemh1"),   # Part 1
    (11, "Mathematics",  "kemh2"),   # Part 2
    (11, "Mathematics",  "kemh"),
    (11, "Physics",      "keph1"),   # Part 1
    (11, "Physics",      "keph2"),   # Part 2
    (11, "Chemistry",    "kech1"),   # Part 1
    (11, "Chemistry",    "kech2"),   # Part 2
    (11, "Biology",      "kebo1"),
    (11, "Biology",      "kebo"),
    (11, "History",      "kehh1"),
    (11, "History",      "kehh"),
    (11, "Geography",    "kefg1"),   # Fundamentals of Physical Geography
    (11, "Geography",    "kefg2"),   # India Physical Environment
    (11, "Economics",    "keec1"),   # Indian Economic Development
    (11, "Economics",    "keec"),
    (11, "Sociology",    "keso1"),
    (11, "PolSci",       "keps1"),
    (11, "PolSci",       "keps2"),
    (11, "AccountancyI", "keac1"),
    (11, "AccountancyII","keac2"),
    (11, "Business",     "kebs1"),
    (11, "Business",     "kebs2"),
    (11, "English",      "kehs1"),   # Hornbill
    (11, "EnglishSupp",  "kesp1"),   # Snapshots
    (11, "Hindi",        "kear1"),   # Aroh I
    (11, "HindiSupp",    "kean1"),   # Antral I

    # ── Class 12 ───────────────────────────────────────────────────────────────
    (12, "Mathematics",  "lemh1"),   # Part 1
    (12, "Mathematics",  "lemh2"),   # Part 2
    (12, "Mathematics",  "lemh"),
    (12, "Physics",      "leph1"),   # Part 1
    (12, "Physics",      "leph2"),   # Part 2
    (12, "Chemistry",    "lech1"),   # Part 1
    (12, "Chemistry",    "lech2"),   # Part 2
    (12, "Biology",      "lebo1"),
    (12, "Biology",      "lebo"),
    (12, "History",      "lehh1"),
    (12, "History",      "lehh2"),
    (12, "History",      "lehh3"),
    (12, "History",      "lehh"),
    (12, "Geography",    "lefg1"),   # Fundamentals of Human Geography
    (12, "Geography",    "lefg2"),   # India People and Economy
    (12, "Economics",    "leec1"),   # Macroeconomics
    (12, "Economics",    "leec2"),   # Microeconomics? or Ind Dev?
    (12, "Economics",    "leec"),
    (12, "Sociology",    "leso1"),
    (12, "PolSci",       "leps1"),
    (12, "PolSci",       "leps2"),
    (12, "AccountancyI", "leac1"),
    (12, "AccountancyII","leac2"),
    (12, "Business",     "lebs1"),
    (12, "Business",     "lebs2"),
    (12, "English",      "lefl1"),   # Flamingo
    (12, "EnglishSupp",  "levs1"),   # Vistas
    (12, "Hindi",        "lear1"),   # Aroh II
    (12, "HindiSupp",    "lean1"),   # Antral II
]

# ── Run probes ────────────────────────────────────────────────────────────────
results = {}
total = len(CANDIDATES)
print(f"Probing {total} candidates (one at a time, politely)…")
print("This will take ~{:.0f} minutes.\n".format(total * DELAY * 11 / 60))

for idx, (cls, subject, code) in enumerate(CANDIDATES):
    # Skip if we already know it works (Class 9 confirmed)
    if cls == 9:
        known = {
            "iemh":12,"iesc":12,"iess1":5,"iess2":4,"iess3":4,"iess4":5,
            "iebe1":9,"iemo1":9,"ihsp1":10,"ihsc1":12,
        }
        if code in known:
            n = known[code]
            key = f"{cls}|{subject}|{code}"
            results[key] = list(range(1, n + 1))
            print(f"[{idx+1:3d}/{total}] skip  cl{cls:2d} {subject:<15} {code}  ({n} ch) ✅ confirmed")
            continue

    print(f"[{idx+1:3d}/{total}] probe cl{cls:2d} {subject:<15} {code}…", end=" ", flush=True)
    chapters = probe(code)
    if chapters:
        key = f"{cls}|{subject}|{code}"
        results[key] = chapters
        print(f"✅ {len(chapters)} chapters  ch{chapters[0]:02d}-{chapters[-1]:02d}")
    else:
        print("✗  (404)")

# ── Save and print summary ────────────────────────────────────────────────────
Path("ncert_verified.json").write_text(json.dumps(results, indent=2))

print("\n" + "="*65)
print("VERIFIED RESULTS — paste into BOOK_MANIFEST")
print("="*65)

prev_class = None
for key, chapters in sorted(results.items(), key=lambda x: (int(x[0].split("|")[0]), x[0].split("|")[1])):
    cls_s, subj, code = key.split("|")
    cls = int(cls_s)
    if cls != prev_class:
        print(f"\n    # Class {cls}")
        prev_class = cls
    n  = len(chapters)
    print(f"    ({cls:2d}, '{subj:<14}', '{code}', {n:2d}, []),")

print("\n✅ ncert_verified.json saved")
