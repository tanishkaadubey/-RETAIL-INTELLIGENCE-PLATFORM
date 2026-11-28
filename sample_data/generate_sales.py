#!/usr/bin/env python3
"""
generate_sales.py
-----------------
Builds demo data for the Retail Dashboard from the real Kaggle dataset
"Transactional Retail Dataset of Electronics Store".

REAL (from sample_data/raw/):
  - 3 store names          <- warehouses.csv
  - 10 product names       <- missing_data.csv
  - exact unit prices      <- recovered from missing_data.csv (least squares)
  - store volume shares    <- missing_data.csv

SYNTHETIC (generated here, fixed seed, so everyone gets identical data):
  - ~30 extra products so FP-Growth has a real catalog
  - 24 months of daily orders (Dec 2024 - Nov 2026)
  - weekly pattern, yearly wave, growth trend, Indian festival peaks
  - "bought together" bundles (see bundles_ground_truth.txt)

Outputs (written next to this script):
  sales.csv                 valid data -> load into PostgreSQL / upload page
  sales_invalid.csv         broken rows -> test CSV validation
  sales_invalid_errors.txt  what is wrong on each line of sales_invalid.csv
  bundles_ground_truth.txt  the rules FP-Growth should rediscover

Usage:  python generate_sales.py
"""
import ast
import csv
import random
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 42
HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"

START = date(2024, 12, 1)
END = date(2026, 11, 27)

# Kaggle warehouse name -> store name shown in the app. Edit freely.
STORE_NAMES = {"Thompson": "Indore", "Nickolson": "Bhopal", "Bakers": "Jabalpur"}

# Average daily orders per store at "normal" level (before weekday/festival/trend).
TOTAL_BASE_ORDERS_PER_DAY = 26.0
# Growth over the 24 months (end level / start level), per Kaggle warehouse.
STORE_GROWTH = {"Thompson": 1.15, "Nickolson": 1.25, "Bakers": 1.50}

# Festival dates (verify before final demo; lunar calendar moves every year).
DIWALI = [date(2025, 10, 20), date(2026, 11, 8)]
HOLI = [date(2025, 3, 14), date(2026, 3, 4)]
DUSSEHRA = [date(2025, 10, 2), date(2026, 10, 20)]

WEEKDAY = [0.88, 0.85, 0.90, 0.95, 1.08, 1.30, 1.22]  # Mon..Sun

# ---------------------------------------------------------------------------
# Catalog. price=None means "take the real price recovered from Kaggle".
# role: phone / laptop / tv are "anchor" items that pull bundle companions.
# ---------------------------------------------------------------------------
CATALOG = [
    # name, category, price, popularity, role
    # --- real products (prices recovered from the data) ---
    ("Alcon 10", "Phones", None, 3, "phone"),
    ("Universe Note", "Phones", None, 5, "phone"),
    ("Thunder line", "Phones", None, 7, "phone"),
    ("Lucent 330S", "Phones", None, 9, "phone"),
    ("Toshika 750", "Computing", None, 4, "laptop"),
    ("Olivia x460", "Computing", None, 6, "laptop"),
    ("pearTV", "TVs", None, 5, "tv"),
    ("iAssist Line", "Audio & Smart Home", None, 6, "other"),
    ("Candle Inferno", "Accessories", None, 8, "other"),
    ("iStream", "Accessories", None, 10, "other"),
    # --- synthetic additions ---
    ("Zenith Pro 5G", "Phones", 7800, 2, "phone"),
    ("Vega 5G", "Phones", 6200, 4, "phone"),
    ("Kiwi Lite", "Phones", 1850, 8, "phone"),
    ("Aero Book 14", "Computing", 7200, 3, "laptop"),
    ("Zephyr Gaming 15", "Computing", 9400, 1, "laptop"),
    ("Slate Tab 10", "Computing", 2900, 4, "laptop"),
    ("Lumen 32 HD", "TVs", 2900, 6, "tv"),
    ("Lumen 43 LED", "TVs", 4800, 5, "tv"),
    ("Lumen 55 4K", "TVs", 8400, 2, "tv"),
    ("Echo Pod Mini", "Audio & Smart Home", 1100, 5, "other"),
    ("Beat Soundbar 2.1", "Audio & Smart Home", 2700, 4, "other"),
    ("Pulse Earbuds", "Audio & Smart Home", 950, 8, "other"),
    ("Bass Headphones", "Audio & Smart Home", 1350, 5, "other"),
    ("Spark Smartwatch", "Audio & Smart Home", 1700, 4, "other"),
    ("Bluetooth Speaker", "Audio & Smart Home", 780, 6, "other"),
    ("HDMI Cable 2m", "Accessories", 180, 6, "other"),
    ("Fast Charger 20W", "Accessories", 320, 8, "other"),
    ("USB-C Cable", "Accessories", 120, 9, "other"),
    ("Phone Case", "Accessories", 140, 8, "other"),
    ("Screen Guard", "Accessories", 90, 8, "other"),
    ("Power Bank 10000mAh", "Accessories", 480, 6, "other"),
    ("Wireless Mouse", "Accessories", 260, 7, "other"),
    ("Keyboard", "Accessories", 380, 4, "other"),
    ("Laptop Bag", "Accessories", 410, 4, "other"),
    ("USB Hub 7-port", "Accessories", 290, 3, "other"),
    ("SD Card 64GB", "Accessories", 210, 5, "other"),
    ("TV Wall Mount", "Accessories", 360, 3, "other"),
    ("Surge Protector", "Accessories", 240, 3, "other"),
    ("Webcam HD", "Accessories", 520, 3, "other"),
]

# Bundle rules: anchor role -> [(companion product, probability it is added)]
BUNDLES = {
    "tv": [("HDMI Cable 2m", 0.60), ("TV Wall Mount", 0.35), ("Beat Soundbar 2.1", 0.30)],
    "phone": [("Fast Charger 20W", 0.60), ("Phone Case", 0.50),
              ("Screen Guard", 0.50), ("Pulse Earbuds", 0.25)],
    "laptop": [("Wireless Mouse", 0.55), ("Laptop Bag", 0.40), ("USB Hub 7-port", 0.25)],
}
ANCHOR_SHARE = 0.58  # share of orders that start from a phone / laptop / TV


# ---------------------------------------------------------------------------
# 1. Read the real Kaggle files
# ---------------------------------------------------------------------------
def load_real():
    wh = pd.read_csv(RAW / "warehouses.csv")
    miss = pd.read_csv(RAW / "missing_data.csv").dropna(subset=["order_price", "nearest_warehouse"])

    carts = miss["shopping_cart"].apply(ast.literal_eval)
    names = sorted({item for cart in carts for item, _ in cart})
    X = np.zeros((len(miss), len(names)))
    for r, cart in enumerate(carts):
        for item, qty in cart:
            X[r, names.index(item)] += qty
    y = miss["order_price"].to_numpy(dtype=float)
    coef, *_ = np.linalg.lstsq(X, y, rcond=None)
    max_resid = float(np.abs(X @ coef - y).max())
    prices = {n: int(round(c)) for n, c in zip(names, coef)}

    shares = miss["nearest_warehouse"].value_counts(normalize=True).to_dict()
    for n in wh["names"]:
        assert n in shares, f"warehouse {n} missing from orders"
    return prices, shares, max_resid


# ---------------------------------------------------------------------------
# 2. Demand model
# ---------------------------------------------------------------------------
def festival_lift(d):
    lift = 0.0
    for fd in DIWALI:
        k = (d - fd).days
        if -14 <= k <= -2:          # ramp up to Dhanteras
            lift += 0.9 * (k + 15) / 13
        elif k == -1:
            lift += 0.8
        elif k == 0:
            lift += 0.6
        elif k == 1:
            lift += 0.2
        elif k == 2:
            lift += 0.1
        elif 3 <= k <= 10:          # post-festival dip
            lift -= 0.12
    for fd in HOLI:
        k = (d - fd).days
        if -6 <= k <= -1:
            lift += 0.25 * (7 + k) / 6
        elif k == 0:
            lift += 0.15
    for fd in DUSSEHRA:
        if -3 <= (d - fd).days <= 0:
            lift += 0.15
    if d.month == 1 and 22 <= d.day <= 26:   # Republic Day sales
        lift += 0.25
    if d.month == 8 and 11 <= d.day <= 15:   # Independence Day sales
        lift += 0.25
    return lift


def yearly_wave(d):
    return 1 + 0.05 * np.sin(2 * np.pi * (d.timetuple().tm_yday - 90) / 365)


def expected_orders(d, store_key, share, n_days, day_idx):
    growth = STORE_GROWTH[store_key]
    # starts at 0.88 of base level and grows by `growth` over the period
    trend = 0.88 * (1 + (growth - 1) * day_idx / (n_days - 1))
    base = TOTAL_BASE_ORDERS_PER_DAY * share
    return base * WEEKDAY[d.weekday()] * (1 + festival_lift(d)) * yearly_wave(d) * trend


# ---------------------------------------------------------------------------
# 3. Basket generation
# ---------------------------------------------------------------------------
def build_basket(rng, products, by_name, anchors_by_role, others):
    lines = {}

    def add(name, qty):
        lines[name] = lines.get(name, 0) + qty

    if rng.random() < ANCHOR_SHARE:
        role = rng.choices(["phone", "laptop", "tv"], weights=[0.50, 0.25, 0.25])[0]
        pool = anchors_by_role[role]
        anchor = rng.choices(pool, weights=[p["pop"] for p in pool])[0]
        add(anchor["name"], 2 if rng.random() < 0.07 else 1)
        for comp, prob in BUNDLES[role]:
            if rng.random() < prob:
                add(comp, 1)
        if rng.random() < 0.12:
            extra = rng.choices(others, weights=[p["pop"] for p in others])[0]
            add(extra["name"], 1)
    else:
        n = rng.choices([1, 2, 3], weights=[0.50, 0.35, 0.15])[0]
        for _ in range(n):
            p = rng.choices(others, weights=[p["pop"] for p in others])[0]
            q = rng.choices([1, 2, 3], weights=[0.75, 0.20, 0.05])[0]
            add(p["name"], q)
    return lines


def money(x):
    return Decimal(x).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


# ---------------------------------------------------------------------------
# 4. Main
# ---------------------------------------------------------------------------
def main():
    prices, shares, max_resid = load_real()
    print(f"Recovered {len(prices)} real unit prices (max fit error {max_resid:.1e})")

    products = []
    for name, cat, price, pop, role in CATALOG:
        if price is None:
            price = prices[name]
        products.append({"name": name, "category": cat, "price": price, "pop": pop, "role": role})
    by_name = {p["name"]: p for p in products}
    anchors_by_role = {r: [p for p in products if p["role"] == r] for r in ("phone", "laptop", "tv")}
    others = [p for p in products if p["role"] == "other"]
    for rule in BUNDLES.values():
        for comp, _ in rule:
            assert comp in by_name, comp

    rng = random.Random(SEED)
    nprng = np.random.default_rng(SEED)

    n_days = (END - START).days + 1
    rows, txn = [], 0
    for i in range(n_days):
        d = START + timedelta(days=i)
        for key, share in shares.items():
            n_orders = int(nprng.poisson(expected_orders(d, key, share, n_days, i)))
            for _ in range(n_orders):
                txn += 1
                tid = f"TXN{txn:06d}"
                basket = build_basket(rng, products, by_name, anchors_by_role, others)
                for pname, qty in basket.items():
                    p = by_name[pname]
                    rows.append({
                        "transaction_id": tid,
                        "store": STORE_NAMES[key],
                        "product": pname,
                        "category": p["category"],
                        "quantity": qty,
                        "amount": str(money(p["price"] * qty)),
                        "sale_date": d.isoformat(),
                    })

    cols = ["transaction_id", "store", "product", "category", "quantity", "amount", "sale_date"]
    with open(HERE / "sales.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"sales.csv: {len(rows):,} lines, {txn:,} orders, {START} -> {END}")

    write_ground_truth()
    write_invalid(rows, cols, rng)


def write_ground_truth():
    lines = ["Bundle rules built into sales.csv (FP-Growth should rediscover these).",
             "Format: anchor group -> companion (chance companion is added to that order)", ""]
    for role, comps in BUNDLES.items():
        members = [p[0] for p in CATALOG if p[4] == role]
        lines.append(f"[{role}] anchors: {', '.join(members)}")
        for comp, prob in comps:
            lines.append(f"    -> {comp}  ({int(prob * 100)}%)")
        lines.append("")
    lines += ["Festival peaks: Diwali (2025-10-20, 2026-11-08), Holi (2025-03-14, 2026-03-04),",
              "Dussehra (2025-10-02, 2026-10-20), Republic Day (Jan 22-26), Independence Day (Aug 11-15).",
              "Weekly pattern: Saturday/Sunday highest, Tuesday lowest. Growth trend on all stores,",
              "strongest for Jabalpur (Bakers)."]
    (HERE / "bundles_ground_truth.txt").write_text("\n".join(lines), encoding="utf-8")


# ---------------------------------------------------------------------------
# 5. Invalid file for testing the CSV validator
# ---------------------------------------------------------------------------
def write_invalid(rows, cols, rng):
    # take 70 complete lines from 25 consecutive-ish orders, copy them, then break some
    sample_ids = []
    seen = set()
    for r in rows[20000:]:
        if r["transaction_id"] not in seen:
            seen.add(r["transaction_id"])
            sample_ids.append(r["transaction_id"])
        if len(sample_ids) == 30:
            break
    data = [dict(r) for r in rows if r["transaction_id"] in set(sample_ids)]
    data = data[:60]

    notes = {}

    def mark(idx, msg):
        notes[idx] = msg

    plan = [
        (3, "transaction_id", "", "ERROR missing transaction_id"),
        (7, "transaction_id", "", "ERROR missing transaction_id"),
        (11, "quantity", "-2", "ERROR negative quantity"),
        (15, "quantity", "0", "ERROR zero quantity"),
        (19, "sale_date", "03-13-2025", "ERROR date format MM-DD-YYYY (expected YYYY-MM-DD)"),
        (23, "sale_date", "06/29/2025", "ERROR date format MM/DD/YYYY"),
        (27, "sale_date", "not a date", "ERROR unparseable date"),
        (31, "amount", "abc", "ERROR amount is not a number"),
        (35, "amount", "-450.00", "ERROR negative amount"),
        (39, "store", "", "ERROR missing store"),
        (43, "product", "", "ERROR missing product"),
        (47, "sale_date", "2031-01-15", "ERROR date in the future"),
        (51, "amount", "9999999.00", "WARNING extreme outlier amount"),
        (55, "store", data[55]["store"].upper(), "WARNING inconsistent store casing (normalize)"),
    ]
    for idx, col, val, msg in plan:
        data[idx][col] = val
        mark(idx, f"{msg}  [{col}]")
    dup = dict(data[5])
    data.insert(6, dup)  # exact duplicate line (transaction_id + product)
    notes = {(k + 1 if k >= 6 else k): v for k, v in notes.items()}
    notes[6] = "ERROR duplicate line (same transaction_id + product)"

    with open(HERE / "sales_invalid.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(data)
    out = ["sales_invalid.csv: expected problems (line number = line in the file, header is line 1)", ""]
    for idx in sorted(notes):
        out.append(f"line {idx + 2}: {notes[idx]}")
    out.append("")
    out.append(f"All other lines are valid. Total data lines: {len(data)}, "
               f"problem lines: {len(notes)}.")
    (HERE / "sales_invalid_errors.txt").write_text("\n".join(out), encoding="utf-8")
    print(f"sales_invalid.csv: {len(data)} lines, {len(notes)} with problems")


if __name__ == "__main__":
    main()
