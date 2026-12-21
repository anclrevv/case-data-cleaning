#!/usr/bin/env python3
"""Compare small, trusted synthetic workbooks, without printing cell contents."""
import argparse
from collections import Counter
from openpyxl import load_workbook

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("golden")
p.add_argument("candidate")
args = p.parse_args()
left, right = [load_workbook(path, data_only=False) for path in (args.golden, args.candidate)]
counts = Counter()
if left.epoch != right.epoch:
    counts["date_system"] += 1
if len(left.worksheets) != len(right.worksheets):
    counts["sheet_count"] += 1
for index, (a, b) in enumerate(zip(left.worksheets, right.worksheets), 1):
    if a.title != b.title:
        counts["sheet_name"] += 1
    if (a.max_row, a.max_column) != (b.max_row, b.max_column):
        counts["range"] += 1
    for r in range(1, max(a.max_row, b.max_row) + 1):
        for c in range(1, max(a.max_column, b.max_column) + 1):
            x, y = a.cell(r, c), b.cell(r, c)
            fields = [k for k in ("value", "data_type", "number_format") if getattr(x, k) != getattr(y, k)]
            if fields:
                counts.update(fields)
                print(f"sheet {index} {x.coordinate} {' '.join(fields)}")
print(dict(counts) if counts else "0 differences")
raise SystemExit(int(bool(counts)))
