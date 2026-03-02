"""
Run from  eduvex/python/  with EDUVEX_VAULT_DIR set:
  python download_class9.py
Downloads all Class 9 NCERT chapters to AppData\\Roaming\\eduvex\\vault\\
"""
import os, sys, asyncio
from pathlib import Path

# Point vault to Electron userData path
APPDATA = os.environ.get("APPDATA", str(Path.home() / "AppData" / "Roaming"))
os.environ.setdefault("EDUVEX_VAULT_DIR",  str(Path(APPDATA) / "eduvex" / "vault"))
os.environ.setdefault("EDUVEX_CHROMA_DIR", str(Path(APPDATA) / "eduvex" / "chroma"))

from vault.ncert_downloader import download_vault, vault_stats

def progress_cb(p):
    bar_len = 30
    filled  = int(bar_len * p.done / max(p.total, 1))
    bar     = "█" * filled + "░" * (bar_len - filled)
    curr    = p.current_file or ""
    print(f"\r[{bar}] {p.percent:.0f}%  {p.done}/{p.total}  {curr[:50]:<50}", end="", flush=True)

async def main():
    stats = vault_stats()
    print(f"Vault : {os.environ['EDUVEX_VAULT_DIR']}")
    print(f"Total Class 9 chapters : {stats['total']}")
    print(f"Already downloaded     : {stats['done']}")
    print(f"Pending                : {stats['pending']}")
    print()

    if stats["pending"] == 0:
        print("✅ All Class 9 chapters already downloaded!")
        return

    print("Starting download… (4 parallel connections)")
    print()
    await download_vault(progress_cb=progress_cb, class_filter=[9])
    print()

    final = vault_stats()
    print(f"\n✅ Done — {final['done']}/{final['total']} chapters downloaded")
    print(f"Location: {os.environ['EDUVEX_VAULT_DIR']}")

if __name__ == "__main__":
    asyncio.run(main())
