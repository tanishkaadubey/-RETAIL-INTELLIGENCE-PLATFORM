#!/usr/bin/env python3
"""check_data.py - sanity checks for sample_data/sales.csv (pandas only)."""
from itertools import combinations
from collections import Counter
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
df = pd.read_csv(HERE / "sales.csv", parse_dates=["sale_date"], dtype={"transaction_id": str})

print("=== BASIC ===")
print("lines:", len(df), "| orders:", df.transaction_id.nunique(),
      "| products:", df["product"].nunique(), "| categories:", df.category.nunique())
print("date range:", df.sale_date.min().date(), "->", df.sale_date.max().date())
print("nulls:", int(df.isna().sum().sum()), "| qty<=0:", int((df.quantity <= 0).sum()),
      "| amount<=0:", int((df.amount <= 0).sum()))
print("duplicate (txn, product) lines:", int(df.duplicated(["transaction_id", "product"]).sum()))
print("orders spanning >1 store:", int((df.groupby("transaction_id").store.nunique() > 1).sum()))

print("\n=== STORES ===")
s = df.groupby("store").agg(orders=("transaction_id", "nunique"), revenue=("amount", "sum"))
print(s.round(0).to_string())

orders = df.groupby("transaction_id").agg(d=("sale_date", "first"), v=("amount", "sum"))
print("\nAvg transaction value = SUM(amount)/COUNT(DISTINCT transaction_id):",
      round(df.amount.sum() / df.transaction_id.nunique(), 2))

daily = df.groupby("sale_date").transaction_id.nunique()
print("\n=== DAYS WITH ZERO SALES ===")
full = pd.date_range(daily.index.min(), daily.index.max())
print(len(full.difference(daily.index)), "missing days out of", len(full))

print("\n=== WEEKLY PATTERN (avg orders per day) ===")
print(daily.groupby(daily.index.day_name()).mean().reindex(
    ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]).round(1).to_string())

print("\n=== ORDERS PER MONTH ===")
print(daily.groupby(daily.index.to_period("M")).sum().to_string())

print("\n=== FESTIVAL CHECK (avg orders/day) ===")
def window(a, b):
    return daily[(daily.index >= a) & (daily.index <= b)].mean()
for label, a, b, ref_a, ref_b in [
    ("Diwali 2025 (Oct 6-21)", "2025-10-06", "2025-10-21", "2025-09-01", "2025-09-20"),
    ("Diwali 2026 (Oct 25-Nov 9)", "2026-10-25", "2026-11-09", "2026-09-01", "2026-09-20"),
    ("Holi 2025 (Mar 8-14)", "2025-03-08", "2025-03-14", "2025-02-10", "2025-02-25"),
]:
    print(f"{label}: {window(a, b):.1f}  vs normal {window(ref_a, ref_b):.1f}")

print("\n=== TOP PAIRS BOUGHT TOGETHER (support, confidence, lift) ===")
baskets = df.groupby("transaction_id")["product"].apply(lambda x: sorted(set(x)))
n = len(baskets)
single, pairs = Counter(), Counter()
for b in baskets:
    single.update(b)
    pairs.update(combinations(b, 2))
rows = []
for (a, b), c in pairs.items():
    for x, y in ((a, b), (b, a)):
        rows.append((x, y, c / n, c / single[x], (c / single[x]) / (single[y] / n)))
res = pd.DataFrame(rows, columns=["if_buy", "then_buy", "support", "confidence", "lift"])
res = res[res.support >= 0.01].sort_values("lift", ascending=False)
print(res.head(12).round(3).to_string(index=False))
