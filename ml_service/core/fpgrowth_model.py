from collections import defaultdict

import pandas as pd
from mlxtend.frequent_patterns import association_rules, fpgrowth
from mlxtend.preprocessing import TransactionEncoder


def generate_rules(rows: list[dict], min_support: float = 0.01, min_lift: float = 1.0, limit: int = 50) -> list[dict]:
    if not rows:
        return []

    name_to_id = {}
    tx_baskets: dict[str, list[str]] = defaultdict(list)
    for row in rows:
        name_to_id[row["product_name"]] = row["product_id"]
        if row["product_name"] not in tx_baskets[row["transaction_id"]]:
            tx_baskets[row["transaction_id"]].append(row["product_name"])

    basket_list = list(tx_baskets.values())
    if len(basket_list) < 2:
        return []

    te = TransactionEncoder()
    te_arr = te.fit(basket_list).transform(basket_list)
    basket_df = pd.DataFrame(te_arr, columns=te.columns_)

    frequent_items = fpgrowth(basket_df, min_support=min_support, use_colnames=True)
    if frequent_items.empty:
        return []

    rules = association_rules(frequent_items, metric="lift", min_threshold=min_lift)
    if rules.empty:
        return []

    # Keep 1-to-1 product rules so each maps cleanly to antecedent_product_id -> consequent_product_id
    rules = rules[
        (rules["antecedents"].apply(len) == 1) & (rules["consequents"].apply(len) == 1)
    ].sort_values(["lift", "confidence"], ascending=False)

    results = []
    for _, row in rules.head(limit).iterrows():
        ant_name = next(iter(row["antecedents"]))
        con_name = next(iter(row["consequents"]))
        results.append(
            {
                "antecedent_id": int(name_to_id[ant_name]),
                "antecedent": ant_name,
                "consequent_id": int(name_to_id[con_name]),
                "consequent": con_name,
                "support": round(float(row["support"]), 6),
                "confidence": round(float(row["confidence"]), 6),
                "lift": round(float(row["lift"]), 6),
            }
        )
    return results
