"""Verify final Class 9 vault state."""
import os
from pathlib import Path

os.environ.setdefault("EDUVEX_VAULT_DIR", str(Path(os.environ["APPDATA"]) / "eduvex" / "vault"))
os.environ.setdefault("EDUVEX_CHROMA_DIR", str(Path(os.environ["APPDATA"]) / "eduvex" / "chroma"))

from vault.ncert_downloader import vault_stats, BOOK_MANIFEST

c9_books = [(s, b, n) for cl, s, b, n, a in BOOK_MANIFEST if cl == 9]
total_c9 = sum(n for _, _, n in c9_books)

vault_dir = Path(os.environ["EDUVEX_VAULT_DIR"]) / "class09"
pdfs_on_disk = list(vault_dir.rglob("*.pdf")) if vault_dir.exists() else []

print("=" * 50)
print("Class 9 Vault Status")
print("=" * 50)
print(f"Vault location : {os.environ['EDUVEX_VAULT_DIR']}")
print()
print(f"{'Subject':<20} {'BookCode':<10} {'Expected'}")
for s, b, n in c9_books:
    subject_dir = vault_dir / s.lower()
    actual = len(list(subject_dir.glob("*.pdf"))) if subject_dir.exists() else 0
    status = "✅" if actual >= n else f"⚠  {actual}/{n}"
    print(f"  {s:<18} {b:<10} {n} chapters  {status}")

print()
print(f"Expected total : {total_c9} chapters")
print(f"On disk        : {len(pdfs_on_disk)} PDFs")
size_mb = sum(f.stat().st_size for f in pdfs_on_disk) / 1_048_576
print(f"Total size     : {size_mb:.1f} MB")
