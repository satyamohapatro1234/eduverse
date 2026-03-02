"""
Systematically probe ncert.nic.in to discover every valid book code for
Classes 1-12.  Outputs a verified BOOK_MANIFEST dict ready to paste in.

Run from  eduvex/python/:
    python scan_ncert_codes.py
"""
import asyncio, ssl, json
from pathlib import Path
import aiohttp

# ── NCERT class-letter mapping ────────────────────────────────────────────────
CLASS_LETTER = {
    1:"a", 2:"b", 3:"c", 4:"d", 5:"e",
    6:"f", 7:"g", 8:"h", 9:"i", 10:"j",
    11:"k", 12:"l",
}

# ── Candidate templates per subject ──────────────────────────────────────────
# Each template is a list of (label, code_template) where {} is the class letter
# and optional part suffix.
# We'll also try appending "1" or "2" to handle multi-part books.
SUBJECT_CANDIDATES = {
    "Mathematics":    ["{c}emh", "{c}emh1", "{c}emh2"],
    "Science":        ["{c}esc", "{c}esc1", "{c}ps1", "{c}ps2"],
    "EVS":            ["{c}evs", "{c}evs1", "{c}evs2", "{c}ps1"],
    "History":        ["{c}ess1", "{c}ith1", "{c}hth1", "{c}ehh", "{c}ehh1", "{c}ehs1"],
    "Geography":      ["{c}ess2", "{c}itg1", "{c}hcg1", "{c}egg", "{c}egg1"],
    "Civics":         ["{c}ess4", "{c}itc1", "{c}hdc1", "{c}edc", "{c}edc1"],
    "Economics":      ["{c}ess3", "{c}ite1", "{c}eec", "{c}eec1"],
    "Political":      ["{c}eps", "{c}eps1", "{c}eps2"],
    "Sociology":      ["{c}eso", "{c}eso1"],
    # English - many book names
    "English":        [
        "{c}eeh", "{c}eeh1", "{c}ee1",
        "{c}be1",  # Beehive (cl9), Blossom (cl8)
        "{c}ff1",  # First Flight (cl10)
        "{c}mr1",  # Marigold (cl1-5)
        "{c}rr1",  # Raindrops (cl3-5)
        "{c}el1",   # Honeysuckle (cl6)
        "{c}fl1",   # cl6 Honeysuckle alt
        "{c}hsl1",  # Honeysuckle (cl6)
        "{c}hw1",   # Honeydew (cl8)
        "{c}fb1",   # Footprints (cl10 supp)
        "{c}fp1",   # Footprints Without Feet (cl10)
        "{c}mo1",   # Moments (cl9 supp)
        "{c}al1",   # Flamingo (cl12)
        "{c}vl1",   # Vistas  (cl12 supp)
        "{c}wf1",   # Woven Words (cl11)
        "{c}hs1",   # Hornbill (cl11)
        "{c}sp1",   # Snapshots (cl11 supp)
    ],
    # Hindi - multiple books per class
    "Hindi":          [
        "{c}ehk", "{c}ehk1",
        "{c}hp1",   # Sparsh (Saransh, Kshitij, Kritika, Vasant...)
        "{c}hk1",   # Kasturba / Kshitij
        "{c}sp1",   # Sparsh (cl9/10)
        "{c}sc1",   # Sanchayan
        "{c}kt1",   # Kritika
        "{c}vt1",   # Vasant
        "{c}dur1",  # Durva
        "{c}mr1",   # Mridul
        "{c}hbm1",  # Bal Mahabharat
        "{c}rb1",   # Rimjhim
        "{c}sn1",   # Sanhita
        "{c}kj1",   # Kshitij
        "{c}an1",   # Antral
        "{c}ar1",   # Aroh
        "{c}vt2",
    ],
    "Physics":        ["{c}eph1", "{c}eph2"],
    "Chemistry":      ["{c}ech1", "{c}ech2"],
    "Biology":        ["{c}ebo", "{c}ebo1"],
    "AccountancyI":   ["{c}eac1"],
    "AccountancyII":  ["{c}eac2"],
    "BusinessStudies":["{c}ebs1", "{c}ebs2"],
    "PhysicalEd":     ["{c}eph1"],
}

BASE = "https://ncert.nic.in/textbook/pdf/"
MAX_CHAPTER = 22   # probe up to ch22 to cover all subjects
CONCURRENCY  = 20

async def head_ok(session: aiohttp.ClientSession, url: str) -> bool:
    try:
        async with session.head(url, timeout=aiohttp.ClientTimeout(total=8)) as r:
            return r.status == 200
    except Exception:
        return False

async def probe_code(session, code: str) -> list[int]:
    """Return list of chapter numbers that exist for this code."""
    tasks = [head_ok(session, f"{BASE}{code}{ch:02d}.pdf") for ch in range(1, MAX_CHAPTER+1)]
    results = await asyncio.gather(*tasks)
    return [ch for ch, ok in zip(range(1, MAX_CHAPTER+1), results) if ok]

async def scan_class(session, cls: int) -> dict:
    c = CLASS_LETTER[cls]
    found = {}   # subject -> [(code, [chapters])]

    all_codes = set()
    for subject, templates in SUBJECT_CANDIDATES.items():
        for tmpl in templates:
            all_codes.add((subject, tmpl.format(c=c)))

    # Also add known exact codes discovered manually
    extra = {
        9:  [("English","iebe1"),("EnglishSupp","iemo1"),
             ("Hindi","ihsp1"),("HindiSupp","ihsc1")],
        10: [("English","jeff1"),("EnglishSupp","jefp1"),
             ("Hindi","jhsp1"),("HindiSupp","jhsc1")],
    }
    for subj, code in extra.get(cls, []):
        all_codes.add((subj, code))

    # Probe all candidates concurrently
    unique_codes = list(all_codes)
    tasks = [probe_code(session, code) for _, code in unique_codes]
    print(f"  Class {cls:2d}: probing {len(unique_codes)} candidates…", flush=True)
    results = await asyncio.gather(*tasks)

    for (subj, code), chapters in zip(unique_codes, results):
        if chapters:
            if subj not in found:
                found[subj] = []
            found[subj].append((code, chapters))

    return found

async def main():
    ssl_ctx = ssl.create_default_context()
    ssl_ctx.check_hostname = False
    ssl_ctx.verify_mode = ssl.CERT_NONE
    connector = aiohttp.TCPConnector(ssl=ssl_ctx, limit=CONCURRENCY)

    async with aiohttp.ClientSession(connector=connector) as session:
        all_results = {}
        for cls in range(1, 13):
            all_results[cls] = await scan_class(session, cls)

    # ── Print clean summary ───────────────────────────────────────────────────
    print("\n" + "="*70)
    print("VERIFIED NCERT BOOK CODES (live scan)")
    print("="*70)

    manifest_lines = []
    for cls in range(1, 13):
        found = all_results[cls]
        print(f"\n# Class {cls}")
        for subj in sorted(found.keys()):
            for code, chapters in sorted(found[subj], key=lambda x: -len(x[1])):
                n = len(chapters)
                # Pick contiguous range starting from 1
                contiguous = sum(1 for i,ch in enumerate(sorted(chapters)) if ch == i+1)
                line = f"    ({cls:2d}, '{subj:<15}', '{code}', {n:2d}, []),  # ch {chapters[0]:02d}-{chapters[-1]:02d}"
                manifest_lines.append(line)
                status = "✅" if contiguous == n else f"⚠ gaps"
                print(f"  {subj:<15} {code:<10} {n:2d} chapters  ch{chapters[0]:02d}-{chapters[-1]:02d}  {status}")

    # ── Save JSON for reference ───────────────────────────────────────────────
    out = {str(cls): {
        subj: [(code, chapters) for code, chapters in entries]
        for subj, entries in all_results[cls].items()
    } for cls in range(1, 13)}

    Path("ncert_codes_verified.json").write_text(json.dumps(out, indent=2))
    print("\n✅ Saved to ncert_codes_verified.json")

    print("\n\n# ─── Paste-ready BOOK_MANIFEST lines ────────────────────────────")
    for line in manifest_lines:
        print(line)

if __name__ == "__main__":
    asyncio.run(main())
