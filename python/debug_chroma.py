"""Debug ChromaDB HNSW issues for class 9 Math and Science."""
from vault.chroma_store import _get_client, _get_ef, _resolve_collections

client = _get_client()
ef = _get_ef()

# List class 9 collections
all_cols = client.list_collections()
class9 = [c for c in all_cols if "class09" in str(c)]
print(f"Class 9 collections: {class9}")

# Test each class 9 collection
for name in class9:
    name_str = name if isinstance(name, str) else name.name
    try:
        col = client.get_collection(name_str, embedding_function=ef)
        count = col.count()
        res = col.query(query_texts=["test"], n_results=1, include=["documents", "distances"])
        docs = res["documents"][0]
        print(f"  OK  {name_str}: {count} chunks, query returned {len(docs)} results")
    except Exception as e:
        print(f"  ERR {name_str}: {type(e).__name__}: {e}")

# Also check explore path
print("\nTesting _resolve_collections...")
for subj in ["Mathematics", "Science", "General"]:
    names = _resolve_collections(9, subj)
    print(f"  resolve(9, {subj}): {names}")
    for n in names:
        try:
            col = client.get_collection(n, embedding_function=ef)
            res = col.query(query_texts=["concept"], n_results=1, include=["documents"])
            print(f"    {n}: query OK, {len(res['documents'][0])} docs")
        except Exception as e:
            print(f"    {n}: FAIL {type(e).__name__}: {e}")
