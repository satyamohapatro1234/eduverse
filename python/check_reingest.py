from vault.chroma_store import vault_index_stats
stats = vault_index_stats()
total = sum(s["chunks"] for s in stats)
print(f"{len(stats)} collections, {total} total chunks")
