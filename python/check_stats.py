import sys
sys.path.insert(0, '.')
from vault.ncert_downloader import vault_stats, BOOK_MANIFEST

class9 = [e for e in BOOK_MANIFEST if e[0] == 9]
total9 = sum(e[3] for e in class9)
print(f"Class 9 manifest entries: {len(class9)} books, {total9} chapters")

stats_all = vault_stats()
stats_c9  = vault_stats(class_filter=[9])
print(f"vault_stats() no filter   => total={stats_all['total']}, done={stats_all['done']}, percent={stats_all['percent']}%")
print(f"vault_stats(class_filter=[9]) => total={stats_c9['total']}, done={stats_c9['done']}, percent={stats_c9['percent']}%")
