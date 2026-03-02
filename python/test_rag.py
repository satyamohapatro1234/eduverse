"""Quick RAG test — verify ChromaDB queries work across subjects."""
from vault.chroma_store import query_subject

tests = [
    (9, "Mathematics", "Pythagorean theorem proof"),
    (10, "Science", "photosynthesis light reactions"),
    (12, "Physicsi", "electromagnetic induction Faraday law"),
    (11, "Chemistry", "chemical bonding ionic covalent"),  # will fail — subject name mismatch
    (11, "Chemistryi", "chemical bonding ionic covalent"),
    (9, "Economics", "poverty food security India"),
    (12, "Biology", "DNA replication transcription"),
    (10, "History", "nationalism India freedom movement"),
]

for cls, subj, query in tests:
    results = query_subject(class_num=cls, subject=subj, query=query, top_k=2)
    print(f"\n=== Class {cls} {subj}: '{query}' ===")
    if not results:
        print("  (no results)")
    for r in results:
        rel = r["relevance"]
        txt = r["text"][:150].replace("\n", " ")
        print(f"  [{rel:.3f}] {txt}...")
