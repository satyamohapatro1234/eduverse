"""
NCERT Textbook Downloader — English Medium Only
Downloads complete book PDFs from Google Drive (via Teachoo links)
Then ingests into ChromaDB vault for RAG.

Usage:
    python download_ncert_teachoo.py                  # download all
    python download_ncert_teachoo.py --class 9 10     # only class 9 & 10
    python download_ncert_teachoo.py --list            # list all books
"""

import os
import sys
import time
import argparse
from pathlib import Path

# ── Vault directory ──────────────────────────────────────────────────────────
VAULT_DIR = Path(os.environ.get(
    "EDUVEX_VAULT_DIR",
    Path.home() / ".eduvex" / "vault"
))

# ── English Medium NCERT Books — Google Drive File IDs ───────────────────────
# Source: https://www.teachoo.com/ncert-books
# Format: (class_num, subject, book_name, google_drive_file_id)
# Only English medium. No Hindi, Urdu, or Sanskrit medium books.

TEACHOO_BOOKS = [
    # ── Class 1 ──────────────────────────────────────────────────────────────
    (1,  "English",      "Marigold",                   "1PIBW_0iapDv7ylFr8mzSotsHB-_Gylfo"),
    (1,  "English",      "Raindrops",                  "1o6qai-xMlThsLVpZMe3a166As0F-xq7E"),
    (1,  "Mathematics",  "Math Magic",                 "1QImR7LjiLA1IkSHDa2QiCGNNemEVCu78"),

    # ── Class 2 ──────────────────────────────────────────────────────────────
    (2,  "English",      "Marigold",                   "1NGpMPz-T-fOwq_ZvUbYZTfb8x0O3AB62"),
    (2,  "English",      "Raindrops",                  "1ep2MckVxCteMF5RdzNkXA7yVR0QaTXG2"),
    (2,  "Mathematics",  "Math Magic",                 "1mCw0zw-1V5eU2zcgLIjPT_wkstTvB_Xm"),

    # ── Class 3 ──────────────────────────────────────────────────────────────
    (3,  "English",      "Marigold",                   "1jyMFkK9KC-dMwHCOAKXIq_j4fh4KF9hJ"),
    (3,  "Mathematics",  "Mathematics",                "1LcWL5VILftUo7g09mDfaMPlyFO0E5tsb"),
    (3,  "EVS",          "Looking Around",             "17P7VTDeIqxB86FYqn40USnFgPJ_wcHt1"),

    # ── Class 4 ──────────────────────────────────────────────────────────────
    (4,  "English",      "Marigold",                   "1YH49hQ-s1yZ6KlANp70AvJ_tFrvNamMN"),
    (4,  "Mathematics",  "Math Magic",                 "1BsWcRH3_0v7p_re-tkzwO-jY_wq4gqNz"),
    (4,  "EVS",          "Looking Around",             "1LsH3gawJgq0WUrp-6Pdu2mTQHbG4uYal"),

    # ── Class 5 ──────────────────────────────────────────────────────────────
    (5,  "English",      "Marigold",                   "1dFzkbohvNtcvedkVjuQNbGpCfzVP7R0g"),
    (5,  "Mathematics",  "Math Magic",                 "1sChaVfhLCk19XqnYMXsuJrlZp47WUjhK"),
    (5,  "EVS",          "Looking Around",             "1X_oFn5N8BxK6oRg75apjg1FGwTNiDU2b"),

    # ── Class 6 ──────────────────────────────────────────────────────────────
    (6,  "English",      "HoneySuckle",                "1s_D2ZKT7-PTZ839gylmdHNT2KIeDcsrV"),
    (6,  "EnglishSupp",  "A Pact with The Sun",        "1QnRlmBUePnrpB41CHfXK_zuYXk3dhDVz"),
    (6,  "Mathematics",  "Mathematics",                "15vz9Qc3C1W7ExvtGa5SBpn8LhgKf1F4i"),
    (6,  "Science",      "Science",                    "1c6DaetexSxYRUkfjUyYKla9nSEkxnXU5"),
    (6,  "History",      "Our Pasts I",                "1sUZiCaUUT4ozAPZkwUhPBHccjyH2PZfV"),
    (6,  "Geography",    "The Earth Our Habitat",      "1IFUNYLdUoLcz_kkkxEFzWgzA4pp_UmIx"),
    (6,  "Civics",       "Social and Political Life I", "1gmObvYRckSvxFDSqhE_QnfHP3Hd_wPC-"),

    # ── Class 7 ──────────────────────────────────────────────────────────────
    (7,  "Mathematics",  "Mathematics",                "1RmBpfxDatMGr3BNijP3ocz9ZY_Gg0r_z"),
    (7,  "Science",      "Science",                    "1_JYlUTgCWHH6DxKOL1ao_DHW6NhV3y_s"),
    (7,  "History",      "Our Pasts II",               "1r8yqdg1GN-skjcQKcjn95SiDVNi7Uuei"),
    (7,  "Geography",    "Our Environment",            "1697TK-KBgAr50lyK9oxDnY1VkK0zCm4r"),
    (7,  "Civics",       "Social and Political Life II", "1Eh9AJLTLAb1rfJRxbdj2dX2xFuTHPLAv"),
    (7,  "English",      "HoneyComb",                  "1Sro2mDi2CwCKEPFkaF8sFCyeINZyNTTl"),
    (7,  "EnglishSupp",  "An Alien Hand",              "1LE-H9464g_8XS6QppqkrUAqKr-g0L7rJ"),

    # ── Class 8 ──────────────────────────────────────────────────────────────
    (8,  "Mathematics",  "Mathematics",                "1_4RRqoCWzF5YBYSgNITEZ54ccWpqwgjP"),
    (8,  "Science",      "Science",                    "1LX0x7mbgcD_oLTJ3MK2rkEvwEJLZMtst"),
    (8,  "Geography",    "Resources and Development",  "1fvbmE6rtwQvDe48OUGA3musQvlk6PR2u"),
    (8,  "Civics",       "Social and Political Life III", "1cvfCTChv124tMJikcwGPjAZ4wglDy3fg"),
    (8,  "History",      "Our Pasts III Part I",       "1odfn-CM7IQuCfFbmXooSMk5Oy0Gyr2zR"),
    (8,  "History",      "Our Pasts III Part II",      "1J5q1Y-kdmi4ZRTavQhM4b8a-bVgkelHd"),
    (8,  "English",      "HoneyDew",                   "1pT2fGiFdcM1d0hY_gWs4F9TRb2beyDoM"),
    (8,  "EnglishSupp",  "It So Happened",             "1UCdStiW8cJ_rcjEIStdWt29NF7LI5qHZ"),

    # ── Class 9 ──────────────────────────────────────────────────────────────
    (9,  "Mathematics",  "Mathematics",                "1EO59ZtEQVJd5x7JCi8iBRk-Ya1CE5Rfh"),
    (9,  "Science",      "Science",                    "1odObVgkMnnwfhsooweHohhXwSDK3d2uK"),
    (9,  "Civics",       "Democratic Politics I",      "1-CsD_zlhKzyY9E4eUyNmfC0q3I26TSpW"),
    (9,  "Geography",    "Contemporary India I",       "1PzwkW7Xi9sQ-e7ylkYl1wRrv_7bBl3Jf"),
    (9,  "History",      "India and the Contemporary World I",  "1a0-DcGZTZG8iEPtry9j1O0awCbAIY0YI"),
    (9,  "Economics",    "Economics",                  "1CErSmHa6fHHSrDkwdEGiSIYUdgek6SXE"),
    (9,  "English",      "Beehive",                    "1GEpEmDebr5lfP6DCu3joQVaZUZlhRUdu"),
    (9,  "EnglishSupp",  "Moments",                    "1PsW28xlC1zxqBnOaSGyC0nDa66YINPzp"),

    # ── Class 10 ─────────────────────────────────────────────────────────────
    (10, "Mathematics",  "Mathematics",                "1RU74az46KhIDkrFi6Vq1dB_w7scfbDoe"),
    (10, "Science",      "Science",                    "1xNp55m23jNX_jXb8idPNwAHkS1tI7gj-"),
    (10, "Civics",       "Democratic Politics II",     "1BvTkrjDPQ--xKcfuebEwQebuJmDtu7Jd"),
    (10, "Geography",    "Contemporary India II",      "1JfbIlS5XsXSqXwEK7Q68LSCpm_Csn_0j"),
    (10, "History",      "India and the Contemporary World II", "1jX5wAsD7nHyP4iTByKuyuWeaGsg47q9i"),
    (10, "Economics",    "Understanding Economic Development",  "1Rp-BV3qjOj5T1kQAaZs91qFYeKIRYFAH"),
    (10, "English",      "First Flight",               "1JbO5jBrM7bCuA8o2JFQtBdlK3pZKR43G"),
    (10, "EnglishSupp",  "Footprints Without Feet",    "1tJDyMA-RDX9oA4-yrmnmfqQL2P9D7SpA"),

    # ── Class 11 ─────────────────────────────────────────────────────────────
    (11, "AccountancyI",  "Financial Accounting Part 1",  "1J_iZEJIbslR-XyZHW9OYsp1shCLdQsxd"),
    (11, "AccountancyII", "Accountancy Part 2",           "18F_N-Nsie3HQo8DJioDaXj5QnfxPS5yR"),
    (11, "Biology",       "Biology",                      "1U8eAWuWjzrmE4EDBI2n20AqMwqj9dNH_"),
    (11, "Business",      "Business Studies",             "1sj_V4S9vBqdxKiab_miqW-IEbfMSKD1U"),
    (11, "ChemistryI",    "Chemistry Part 1",             "1f7Vg0NniAJ10aRI2uG37CMOmPGpr52w3"),
    (11, "ChemistryII",   "Chemistry Part 2",             "18LgHhMMTfbIq0CPR74ErNmLdx9pFnQrp"),
    (11, "Economics",     "Indian Economic Development",  "1OknQXq8gymO202k8vLfL_RwH6XLqTQ_6"),
    (11, "English",       "Hornbill",                     "1qG51cTKfWpnyk5E7QxHfgL77X33i80CX"),
    (11, "EnglishSupp",   "Snapshots",                    "1hHIiqeXQ0glQ2MAlfgReXQJLq2-Mnohx"),
    (11, "Geography",     "Fundamentals of Physical Geography", "1-xTw1ad34tXJ6pfuDR_89CNHiw787l-2"),
    (11, "Geography",     "India Physical Environment",   "1kcUitnEo8aH9I9YcCI86IPsmAo0Exrsn"),
    (11, "History",       "Themes in World History",      "19Ti7BNd_CjI6vMkR63p7PGkbb1vOsYxy"),
    (11, "Mathematics",   "Mathematics",                  "11NOEGmpuGa55iMGgKMsCWiCH02x2n_4h"),
    (11, "PhysicsI",      "Physics Part 1",               "14z_05vUqTFzc6hujHp4Uh6ETE2KsY6QL"),
    (11, "PhysicsII",     "Physics Part 2",               "1vImp8b_C1_rfiMbxf2VFN7mGlRz7T2Nl"),
    (11, "PolSciI",       "Indian Constitution at Work",  "17-4JhP6VJn-RNq6HOrlofya0CmbWSsdE"),
    (11, "PolSciII",      "Political Theory",             "1HkUf0_2PN2ggEmZ2sE5IVaZ3vQVXqJRu"),
    (11, "Psychology",    "Introduction to Psychology",   "16_eP43dy3cIrRVVP-E3sfAMPzkXGPpBm"),
    (11, "Sociology",     "Introducing Sociology",        "1kxJD6KzXPjTWSsvzEKAamZxlGpmTVLUv"),
    (11, "Sociology",     "Understanding Society",        "1uxvgilBw4uLMXgJcoqL9p1uzs-wm0w79"),
    (11, "Statistics",    "Statistics for Economics",     "1syFGXOtDsgE_x_kqKB0AihB0oGtxcRAW"),

    # ── Class 12 ─────────────────────────────────────────────────────────────
    (12, "AccountancyI",  "Accountancy Part 1",           "15n8y0UOwHOwCbfa6blm6yqFy5BnHlvjE"),
    (12, "AccountancyII", "Accountancy Part 2",           "1iH98FWXan-lCfYkcCw7XhsfZZ3IP7xaI"),
    (12, "Biology",       "Biology",                      "1rOhVDGqdKQAjAQPrZf5A8FkLFl4dKiui"),
    (12, "BusinessI",     "Business Studies Part 1",      "1gmXRY7VAVEoOSUuSTRv_e_3b3q_Zl5_7"),
    (12, "BusinessII",    "Business Studies Part 2",      "1_khVYMWbQ4m3KakSXvTo--smKZHwTZad"),
    (12, "ChemistryI",    "Chemistry Part 1",             "1oeK4299WwVe6Vl9s7Ildi6pqN5fN-YIu"),
    (12, "ChemistryII",   "Chemistry Part 2",             "1BbtT_wOCF43HH6g5q2Q-73PYyWYLFgIS"),
    (12, "Economics",     "Introductory Microeconomics",  "1e5YEyAtMufHOKVHoUqAeE9RPO6knOO2E"),
    (12, "Economics",     "Introductory Macroeconomics",  "1KcNLqdRP6iFjWkT5cBjE57BpiSbDPu2K"),
    (12, "English",       "Flamingo",                     "1tR1YayakWV-B2j-CN_qua1Pcv2q585Hw"),
    (12, "EnglishSupp",   "Vistas",                       "1eMGj79Nga6IT1TjKGmWTqm2RcGLOZMsy"),
    (12, "Geography",     "Fundamentals of Human Geography", "1Cg1GK225WxhtNxf-jY1MidNwvzmiInho"),
    (12, "Geography",     "India People and Economy",     "1Ulz8WOhQPhAv0t6uehBtT9HRpY1HenH5"),
    (12, "HistoryI",      "Themes in Indian History Part I",   "12KP_xklMpryWK7YwBgU1b24YVX8FsMBJ"),
    (12, "HistoryII",     "Themes in Indian History Part II",  "1yyzLAJRmlcOOwXi8XXsm14ZB6i-_sdW0"),
    (12, "HistoryIII",    "Themes in Indian History Part III", "1i-BNnlFH0wnbF8LcDlIsEbfJoAMjmyYP"),
    (12, "MathematicsI",  "Mathematics Part 1",           "1YYCF9Qohad4cl7o1bx5CAvYA7m8OwYD-"),
    (12, "MathematicsII", "Mathematics Part 2",           "17iGetFTGnA6LhNruYHnHcZg1sYgeGCAI"),
    (12, "PhysicsI",      "Physics Part 1",               "1sJK_TqatLjp1mfkEdY3QsoZrUpXa7ifx"),
    (12, "PhysicsII",     "Physics Part 2",               "1peL54z2uBzDCeAanNBnDdt7OqG-_tk5Z"),
    (12, "PolSciI",       "Contemporary World Politics",  "1ygvvPXzu8GlEgVbk5vQPlbQTNJHmoTqk"),
    (12, "PolSciII",      "Politics in India since Independence", "1bjK3d1Y73eXfCbvNOsJZ-aOxJ6roaGVy"),
    (12, "Psychology",    "Psychology",                   "1UZLNfTHvsJEhVgO-ZDOndUC-c5S4arcu"),
    (12, "Sociology",     "Indian Society",               "1cqoMqnU5sbgE5q_SKqAJdPNoQuslVAWw"),
    (12, "Sociology",     "Social Change and Development","1Fy-0SvaU-Hc-7JxTMBWs_UGtKAylUPMz"),
]


def sanitize(name: str) -> str:
    """Make a filesystem-safe name."""
    return name.replace(" ", "_").replace("/", "-").replace("\\", "-").lower()


def book_path(class_num: int, subject: str, book_name: str) -> Path:
    """Build local path for a book PDF."""
    subj_dir = sanitize(subject)
    filename = sanitize(book_name) + ".pdf"
    return VAULT_DIR / f"class{class_num:02d}" / subj_dir / filename


def download_with_gdown(file_id: str, output_path: Path) -> bool:
    """Download a file from Google Drive using gdown."""
    import gdown
    url = f"https://drive.google.com/uc?id={file_id}"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        result = gdown.download(url, str(output_path), quiet=False, fuzzy=True)
        if result and output_path.exists() and output_path.stat().st_size > 1000:
            return True
        # Sometimes gdown downloads an HTML error page
        if output_path.exists() and output_path.stat().st_size < 1000:
            output_path.unlink()
            return False
        return False
    except Exception as e:
        print(f"    ERROR: {e}")
        if output_path.exists():
            output_path.unlink()
        return False


def download_with_requests(file_id: str, output_path: Path) -> bool:
    """Fallback: download from Google Drive using requests (handles confirmation)."""
    import requests

    output_path.parent.mkdir(parents=True, exist_ok=True)
    session = requests.Session()

    url = f"https://drive.google.com/uc?export=download&id={file_id}"
    resp = session.get(url, stream=True, timeout=60)

    # Check for virus scan confirmation page
    for key, value in resp.cookies.items():
        if key.startswith("download_warning"):
            url = f"https://drive.google.com/uc?export=download&confirm={value}&id={file_id}"
            resp = session.get(url, stream=True, timeout=60)
            break

    if resp.status_code != 200:
        print(f"    HTTP {resp.status_code}")
        return False

    content_type = resp.headers.get("Content-Type", "")
    if "text/html" in content_type:
        # Got HTML instead of PDF — try confirm=t approach
        url = f"https://drive.google.com/uc?export=download&confirm=t&id={file_id}"
        resp = session.get(url, stream=True, timeout=60)
        if "text/html" in resp.headers.get("Content-Type", ""):
            print("    Got HTML instead of PDF, skipping")
            return False

    total = int(resp.headers.get("Content-Length", 0))
    downloaded = 0

    with open(output_path, "wb") as f:
        for chunk in resp.iter_content(chunk_size=65536):
            f.write(chunk)
            downloaded += len(chunk)
            if total > 0:
                pct = downloaded / total * 100
                print(f"\r    Downloading: {pct:.1f}% ({downloaded // 1024}KB / {total // 1024}KB)", end="", flush=True)
    print()

    if output_path.stat().st_size < 1000:
        output_path.unlink()
        return False

    return True


def download_all(class_filter: list[int] | None = None):
    """Download all English-medium NCERT books."""
    books = TEACHOO_BOOKS
    if class_filter:
        books = [b for b in books if b[0] in class_filter]

    total = len(books)
    done = 0
    failed = 0
    skipped = 0

    print(f"\n{'='*60}")
    print(f"  NCERT Textbook Download — English Medium Only")
    print(f"  Total books: {total}")
    print(f"  Vault: {VAULT_DIR}")
    print(f"{'='*60}\n")

    # Try to use gdown first
    use_gdown = False
    try:
        import gdown
        use_gdown = True
        print("  Using gdown for Google Drive downloads\n")
    except ImportError:
        print("  gdown not installed, using requests fallback")
        print("  (Install gdown for better reliability: pip install gdown)\n")

    for i, (class_num, subject, book_name, file_id) in enumerate(books, 1):
        dest = book_path(class_num, subject, book_name)

        # Skip if already downloaded
        if dest.exists() and dest.stat().st_size > 5000:
            size_mb = dest.stat().st_size / (1024 * 1024)
            print(f"  [{i}/{total}] SKIP  Class {class_num:2d} | {subject:16s} | {book_name} ({size_mb:.1f} MB)")
            skipped += 1
            done += 1
            continue

        print(f"  [{i}/{total}] FETCH Class {class_num:2d} | {subject:16s} | {book_name}")

        success = False
        if use_gdown:
            success = download_with_gdown(file_id, dest)

        if not success:
            # Fallback to requests
            success = download_with_requests(file_id, dest)

        if success:
            size_mb = dest.stat().st_size / (1024 * 1024)
            print(f"           OK — {size_mb:.1f} MB")
            done += 1
        else:
            print(f"           FAILED")
            failed += 1

        # Brief pause to avoid rate limiting
        time.sleep(0.5)

    print(f"\n{'='*60}")
    print(f"  DONE: {done} downloaded, {skipped} skipped, {failed} failed")
    print(f"  Vault location: {VAULT_DIR}")
    print(f"{'='*60}\n")

    if failed > 0:
        print("  Some downloads failed. You can re-run the script to retry.")
        print("  Only missing/incomplete files will be re-downloaded.\n")

    return {"total": total, "done": done, "skipped": skipped, "failed": failed}


def list_books(class_filter: list[int] | None = None):
    """Print the book manifest."""
    books = TEACHOO_BOOKS
    if class_filter:
        books = [b for b in books if b[0] in class_filter]

    current_class = 0
    for class_num, subject, book_name, _ in books:
        if class_num != current_class:
            print(f"\n  Class {class_num}:")
            current_class = class_num
        dest = book_path(class_num, subject, book_name)
        status = "✓" if dest.exists() and dest.stat().st_size > 5000 else "✗"
        size = f"({dest.stat().st_size // 1024}KB)" if dest.exists() else ""
        print(f"    {status} {subject:16s} — {book_name} {size}")

    print(f"\n  Total: {len(books)} books")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Download NCERT textbooks (English medium only)")
    parser.add_argument("--class", dest="class_filter", type=int, nargs="*",
                        help="Only download for these class numbers (e.g. --class 9 10)")
    parser.add_argument("--list", action="store_true",
                        help="List all books and their download status")
    args = parser.parse_args()

    if args.list:
        list_books(args.class_filter)
    else:
        download_all(args.class_filter)
