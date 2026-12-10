"""
recommend_experiment.py — FP-Growth market basket analysis.

Steps:
  1. Build one-hot basket matrix from transaction_id.
  2. Run FP-Growth (mlxtend) + association_rules.
  3. Keep rules with lift > 1.
  4. Save top rules to outputs/rules.csv.
  5. Compare against sample_data/bundles_ground_truth.txt.

Usage:
    python recommend_experiment.py

NOTE: Results are from synthetic data. Do not use as evidence of
      real-world product affinity without validation on actual sales.
"""
from pathlib import Path

import pandas as pd
from mlxtend.frequent_patterns import association_rules, fpgrowth
from mlxtend.preprocessing import TransactionEncoder

from data_prep import baskets, load_sales

# ---------------------------------------------------------------------------
# Output directory
# ---------------------------------------------------------------------------
OUT = Path(__file__).parent / "outputs"
OUT.mkdir(exist_ok=True)

# ---------------------------------------------------------------------------
# Planted bundles from bundles_ground_truth.txt
# Format: (anchor_set, companion) so we can search both directions
# ---------------------------------------------------------------------------
PLANTED_BUNDLES = [
    # TV bundles
    ({"pearTV", "Lumen 32 HD", "Lumen 43 LED", "Lumen 55 4K"}, "HDMI Cable 2m"),
    ({"pearTV", "Lumen 32 HD", "Lumen 43 LED", "Lumen 55 4K"}, "TV Wall Mount"),
    ({"pearTV", "Lumen 32 HD", "Lumen 43 LED", "Lumen 55 4K"}, "Beat Soundbar 2.1"),
    # Phone bundles
    ({"Alcon 10", "Universe Note", "Thunder line", "Lucent 330S", "Zenith Pro 5G", "Vega 5G", "Kiwi Lite"}, "Fast Charger 20W"),
    ({"Alcon 10", "Universe Note", "Thunder line", "Lucent 330S", "Zenith Pro 5G", "Vega 5G", "Kiwi Lite"}, "Phone Case"),
    ({"Alcon 10", "Universe Note", "Thunder line", "Lucent 330S", "Zenith Pro 5G", "Vega 5G", "Kiwi Lite"}, "Screen Guard"),
    ({"Alcon 10", "Universe Note", "Thunder line", "Lucent 330S", "Zenith Pro 5G", "Vega 5G", "Kiwi Lite"}, "Pulse Earbuds"),
    # Laptop bundles
    ({"Toshika 750", "Olivia x460", "Aero Book 14", "Zephyr Gaming 15", "Slate Tab 10"}, "Wireless Mouse"),
    ({"Toshika 750", "Olivia x460", "Aero Book 14", "Zephyr Gaming 15", "Slate Tab 10"}, "Laptop Bag"),
    ({"Toshika 750", "Olivia x460", "Aero Book 14", "Zephyr Gaming 15", "Slate Tab 10"}, "USB Hub 7-port"),
]

BUNDLE_LABELS = [
    "TV → HDMI Cable 2m",
    "TV → TV Wall Mount",
    "TV → Beat Soundbar 2.1",
    "Phone → Fast Charger 20W",
    "Phone → Phone Case",
    "Phone → Screen Guard",
    "Phone → Pulse Earbuds",
    "Laptop → Wireless Mouse",
    "Laptop → Laptop Bag",
    "Laptop → USB Hub 7-port",
]


def rule_covers_bundle(rules_df: pd.DataFrame, anchors: set, companion: str) -> pd.Series | None:
    """
    Return the best matching rule (highest lift) where:
    - antecedents intersect with anchors AND consequents contain companion, OR
    - consequents intersect with anchors AND antecedents contain companion.
    """
    matches = []
    for _, row in rules_df.iterrows():
        ants = set(row["antecedents"])
        cons = set(row["consequents"])
        if (ants & anchors) and (companion in cons):
            matches.append(row)
        elif (cons & anchors) and (companion in ants):
            matches.append(row)
    if not matches:
        return None
    best = max(matches, key=lambda r: r["lift"])
    return best


def run():
    df = load_sales()
    basket_list = baskets(df)
    print(f"Total baskets: {len(basket_list):,}  (avg size {sum(len(b) for b in basket_list)/len(basket_list):.2f})")

    # --- Encode ---
    te = TransactionEncoder()
    te_arr = te.fit(basket_list).transform(basket_list)
    basket_df = pd.DataFrame(te_arr, columns=te.columns_)
    print(f"Basket matrix: {basket_df.shape[0]:,} rows × {basket_df.shape[1]} products")

    # --- FP-Growth ---
    # min_support=0.01 means a product pair appears in ≥1% of orders (~197 orders)
    MIN_SUPPORT = 0.01
    print(f"\nRunning FP-Growth with min_support={MIN_SUPPORT} ...")
    frequent_items = fpgrowth(basket_df, min_support=MIN_SUPPORT, use_colnames=True)
    print(f"Frequent itemsets found: {len(frequent_items)}")

    rules = association_rules(frequent_items, metric="lift", min_threshold=1.0)
    rules = rules.sort_values("lift", ascending=False).reset_index(drop=True)
    print(f"Association rules (lift > 1): {len(rules)}")

    # --- Save top 50 rules ---
    top_rules = rules.head(50).copy()
    top_rules["antecedents"] = top_rules["antecedents"].apply(lambda x: ", ".join(sorted(x)))
    top_rules["consequents"] = top_rules["consequents"].apply(lambda x: ", ".join(sorted(x)))
    csv_path = OUT / "rules.csv"
    top_rules[["antecedents", "consequents", "support", "confidence", "lift"]].to_csv(csv_path, index=False)
    print(f"Saved top {len(top_rules)} rules → {csv_path.name}")

    # --- Compare against planted bundles ---
    print(f"\n{'='*72}")
    print("PLANTED BUNDLE RECOVERY")
    print(f"{'='*72}")
    header = f"{'Bundle':<30} {'Found':>6} {'Support':>9} {'Confidence':>11} {'Lift':>7}"
    print(header)
    print("-" * 72)

    found_count = 0
    missed = []
    for label, (anchors, companion) in zip(BUNDLE_LABELS, PLANTED_BUNDLES):
        match = rule_covers_bundle(rules, anchors, companion)
        if match is not None:
            found_count += 1
            print(
                f"{label:<30} {'YES':>6} {match['support']:>9.4f} "
                f"{match['confidence']:>11.4f} {match['lift']:>7.2f}"
            )
        else:
            missed.append(label)
            print(f"{label:<30} {'NO':>6}  {'—':>9} {'—':>11} {'—':>7}")

    print("-" * 72)
    print(f"Rediscovered: {found_count}/{len(PLANTED_BUNDLES)}")
    if missed:
        print(f"Missed: {missed}")

    # --- Print top 15 rules by lift ---
    print(f"\n{'='*72}")
    print("TOP 15 RULES BY LIFT")
    print(f"{'='*72}")
    top_rules_display = rules.head(15).copy()
    top_rules_display["antecedents"] = top_rules_display["antecedents"].apply(lambda x: ", ".join(sorted(x)))
    top_rules_display["consequents"] = top_rules_display["consequents"].apply(lambda x: ", ".join(sorted(x)))
    for _, row in top_rules_display.iterrows():
        print(
            f"  {row['antecedents']:<28} → {row['consequents']:<20} "
            f"sup={row['support']:.3f} conf={row['confidence']:.3f} lift={row['lift']:.2f}"
        )


if __name__ == "__main__":
    run()
