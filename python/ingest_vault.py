"""
Phase 1 Ingest: process all downloaded PDFs → ChromaDB vector index.
Run from eduvex/python/:   python ingest_vault.py
"""
import os, sys
from pathlib import Path

# Point to ~/.eduvex/ (matches download scripts and pdf_processor defaults)
EDUVEX_HOME = Path.home() / ".eduvex"
os.environ.setdefault("EDUVEX_VAULT_DIR",  str(EDUVEX_HOME / "vault"))
os.environ.setdefault("EDUVEX_CHROMA_DIR", str(EDUVEX_HOME / "chroma"))

from vault.pdf_processor  import process_vault_directory
from vault.chroma_store   import ingest_chunks, vault_index_stats

vault_dir  = Path(os.environ["EDUVEX_VAULT_DIR"])
chroma_dir = Path(os.environ["EDUVEX_CHROMA_DIR"])

print("=" * 55)
print("EduVex Phase 1 — NCERT Vault Ingest")
print("=" * 55)
print(f"Vault  : {vault_dir}")
print(f"Chroma : {chroma_dir}")
print()

# Discover PDFs
pdfs = list(vault_dir.rglob("*.pdf"))
if not pdfs:
    print("❌  No PDFs found in vault. Run download_class9.py first.")
    sys.exit(1)

print(f"PDFs found : {len(pdfs)}")
print("Extracting text chunks and ingesting into ChromaDB…")
print("(First run downloads the sentence-transformers model ~90 MB)\n")

all_chunks = list(process_vault_directory(vault_dir))
print(f"Chunks extracted : {len(all_chunks)}")
print()

result = ingest_chunks(all_chunks)
print(f"Ingested : {result.get('chunks_written', '?')} chunks into {result.get('collections_written', '?')} collections")

print()
print("── Index stats ───────────────────────────────────────")
for stat in vault_index_stats():
    print(f"  {stat['collection']:<35}  {stat['chunks']:>5} chunks")

print()
print("✅  Phase 1 ingest complete! ChromaDB is ready for RAG.")
