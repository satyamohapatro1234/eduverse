"""Check whether the 3 persistently-failing chapters exist on NCERT."""
import urllib.request, ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

BASE = "https://ncert.nic.in/textbook/pdf/"

candidates = [
    # Geography ch5, ch6 - try both 2-digit and without underscore
    f"{BASE}iess205.pdf",
    f"{BASE}iess206.pdf",
    # Civics ch6
    f"{BASE}iess406.pdf",
    # Maybe they don't have 6 chapters
    f"{BASE}iess204.pdf",  # ch4 (should exist — already downloaded)
    f"{BASE}iess404.pdf",  # civics ch4 (should exist)
]

for url in candidates:
    try:
        r = urllib.request.urlopen(
            urllib.request.Request(url, method="HEAD"), timeout=8, context=ctx
        )
        ct = r.headers.get("Content-Type", "")
        print(f"OK   {r.status}  {ct[:20]}  {url}")
    except Exception as e:
        print(f"FAIL {url}  -- {e}")
