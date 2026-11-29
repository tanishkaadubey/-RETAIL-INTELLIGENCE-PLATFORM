"""
data_prep.py — Load and prepare sales.csv for ML experiments.

Usage:
    python data_prep.py
"""
from pathlib import Path

import pandas as pd

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
_HERE = Path(__file__).parent
CSV_PATH = _HERE.parent / "sample_data" / "sales.csv"


# ---------------------------------------------------------------------------
# Core loader
# ---------------------------------------------------------------------------
def load_sales() -> pd.DataFrame:
    """Load sales.csv and parse sale_date. Returns raw DataFrame."""
    df = pd.read_csv(CSV_PATH, parse_dates=["sale_date"])
    df["sale_date"] = pd.to_datetime(df["sale_date"])
    return df


# ---------------------------------------------------------------------------
# Part 1A: Daily sales per store
# ---------------------------------------------------------------------------
def daily_sales(store: str, df: pd.DataFrame | None = None) -> pd.DataFrame:
    """
    Returns a DataFrame with columns ds (date) and y (SUM of amount per day)
    for the given store. Missing days are filled with 0.

    Parameters
    ----------
    store : str   e.g. "Indore", "Bhopal", "Jabalpur"
    df    : optional pre-loaded DataFrame (loads from CSV if None)
    """
    if df is None:
        df = load_sales()

    store_df = df[df["store"] == store].copy()
    daily = (
        store_df.groupby("sale_date")["amount"]
        .sum()
        .reset_index()
        .rename(columns={"sale_date": "ds", "amount": "y"})
    )

    # Fill missing days with 0
    full_range = pd.date_range(daily["ds"].min(), daily["ds"].max(), freq="D")
    daily = daily.set_index("ds").reindex(full_range, fill_value=0).reset_index()
    daily.columns = ["ds", "y"]
    daily["ds"] = pd.to_datetime(daily["ds"])
    return daily


# ---------------------------------------------------------------------------
# Part 1B: Baskets per transaction
# ---------------------------------------------------------------------------
def baskets(df: pd.DataFrame | None = None) -> list[list[str]]:
    """
    Returns one list of product names per unique transaction_id.
    Used as input to FP-Growth.
    """
    if df is None:
        df = load_sales()

    grouped = df.groupby("transaction_id")["product"].apply(list).reset_index()
    return grouped["product"].tolist()


# ---------------------------------------------------------------------------
# Summary (run as script)
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    df = load_sales()

    print("=" * 50)
    print("SALES DATA SUMMARY")
    print("=" * 50)
    print(f"Total rows       : {len(df):,}")
    print(f"Date range       : {df['sale_date'].min().date()} → {df['sale_date'].max().date()}")
    print(f"Distinct txn_ids : {df['transaction_id'].nunique():,}")
    print(f"Stores           : {sorted(df['store'].unique())}")
    print(f"Products         : {df['product'].nunique()}")
    print(f"Categories       : {sorted(df['category'].unique())}")
    print()

    for store in sorted(df["store"].unique()):
        ds_df = daily_sales(store, df)
        print(
            f"  {store:10s}: {len(ds_df)} calendar days  |  "
            f"revenue {ds_df['y'].sum():,.0f}  |  "
            f"avg/day {ds_df['y'].mean():,.0f}"
        )

    print()
    basket_list = baskets(df)
    sizes = [len(b) for b in basket_list]
    print(f"Baskets: {len(basket_list):,}  |  avg size {sum(sizes)/len(sizes):.2f}  |  max {max(sizes)}")
