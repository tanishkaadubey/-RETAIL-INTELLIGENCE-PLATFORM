"""
forecast_experiment.py — Prophet sales forecasting for 3 stores.

For each store:
  1. Backtest: train on all data except last 30 days, predict those 30 days.
     Reports MAE and MAPE.
  2. Full retrain on all data, 30-day forward forecast.
  3. Saves outputs/forecast_<store>.csv and outputs/forecast_<store>.png.
  4. Checks for Saturday peak / Tuesday low in the forecast.

Usage:
    python forecast_experiment.py

NOTE: Festival dates below are from memory and need calendar verification
      before use in production.
"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # headless — no display needed
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from prophet import Prophet

from data_prep import daily_sales, load_sales

# ---------------------------------------------------------------------------
# Output directory
# ---------------------------------------------------------------------------
OUT = Path(__file__).parent / "outputs"
OUT.mkdir(exist_ok=True)

# ---------------------------------------------------------------------------
# Indian festival holidays 2024-2027
# NOTE: Dates are approximate/from memory — verify against official calendars
#       before using in production models.
# ---------------------------------------------------------------------------
INDIAN_FESTIVALS = pd.DataFrame(
    {
        "holiday": [
            # Diwali (5-day window centred on main day)
            "Diwali", "Diwali", "Diwali", "Diwali", "Diwali",
            "Diwali", "Diwali", "Diwali", "Diwali", "Diwali",
            # Holi
            "Holi", "Holi", "Holi", "Holi",
            # Dussehra
            "Dussehra", "Dussehra", "Dussehra", "Dussehra",
            # Republic Day
            "Republic Day", "Republic Day", "Republic Day",
            # Independence Day
            "Independence Day", "Independence Day", "Independence Day",
        ],
        "ds": pd.to_datetime(
            [
                # Diwali 2024: 1 Nov, 2025: 20 Oct, 2026: 8 Nov (5-day windows)
                "2024-10-30", "2024-10-31", "2024-11-01", "2024-11-02", "2024-11-03",
                "2025-10-18", "2025-10-19", "2025-10-20", "2025-10-21", "2025-10-22",
                # Holi 2025, 2026
                "2025-03-13", "2025-03-14", "2026-03-03", "2026-03-04",
                # Dussehra 2025, 2026
                "2025-10-01", "2025-10-02", "2026-10-19", "2026-10-20",
                # Republic Day (Jan 26) ±1 day
                "2025-01-25", "2025-01-26", "2026-01-26",
                # Independence Day (Aug 15) ±1 day
                "2025-08-14", "2025-08-15", "2026-08-15",
            ]
        ),
        "lower_window": 0,
        "upper_window": 1,
    }
)

STORES = ["Bhopal", "Indore", "Jabalpur"]
BACKTEST_DAYS = 30


# ---------------------------------------------------------------------------
# Helper: fit Prophet
# ---------------------------------------------------------------------------
def build_model() -> Prophet:
    return Prophet(
        weekly_seasonality=True,
        yearly_seasonality=True,
        holidays=INDIAN_FESTIVALS,
        seasonality_mode="multiplicative",
        changepoint_prior_scale=0.05,
    )


# ---------------------------------------------------------------------------
# Backtest metrics
# ---------------------------------------------------------------------------
def mae(actual: pd.Series, predicted: pd.Series) -> float:
    return float(np.mean(np.abs(actual.values - predicted.values)))


def mape(actual: pd.Series, predicted: pd.Series) -> float:
    mask = actual.values != 0
    return float(np.mean(np.abs((actual.values[mask] - predicted.values[mask]) / actual.values[mask])) * 100)


# ---------------------------------------------------------------------------
# Check weekday pattern in forecast
# ---------------------------------------------------------------------------
def check_weekday_pattern(forecast_df: pd.DataFrame) -> dict:
    fc = forecast_df.copy()
    fc["weekday"] = pd.to_datetime(fc["date"]).dt.day_name()
    avg_by_day = fc.groupby("weekday")["predicted"].mean()
    ordered = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    avg_by_day = avg_by_day.reindex([d for d in ordered if d in avg_by_day.index])
    peak_day = avg_by_day.idxmax()
    low_day = avg_by_day.idxmin()
    return {
        "peak_day": peak_day,
        "low_day": low_day,
        "saturday_is_peak": peak_day == "Saturday",
        "tuesday_is_low": low_day == "Tuesday",
        "avg_by_day": avg_by_day.to_dict(),
    }


# ---------------------------------------------------------------------------
# Main experiment per store
# ---------------------------------------------------------------------------
def run_store(store: str, df_all: pd.DataFrame) -> dict:
    print(f"\n{'='*55}")
    print(f"  STORE: {store}")
    print(f"{'='*55}")

    ds_df = daily_sales(store, df_all)

    # --- Backtest ---
    split_date = ds_df["ds"].max() - pd.Timedelta(days=BACKTEST_DAYS)
    train_df = ds_df[ds_df["ds"] <= split_date].copy()
    test_df = ds_df[ds_df["ds"] > split_date].copy()

    print(f"  Train: {train_df['ds'].min().date()} → {train_df['ds'].max().date()} ({len(train_df)} days)")
    print(f"  Test : {test_df['ds'].min().date()} → {test_df['ds'].max().date()} ({len(test_df)} days)")

    model_bt = build_model()
    model_bt.fit(train_df)
    future_bt = model_bt.make_future_dataframe(periods=BACKTEST_DAYS)
    fc_bt = model_bt.predict(future_bt)
    fc_test = fc_bt[fc_bt["ds"].isin(test_df["ds"])][["ds", "yhat"]].reset_index(drop=True)
    test_aligned = test_df.set_index("ds").reindex(fc_test["ds"]).reset_index()

    bt_mae = mae(test_aligned["y"], fc_test["yhat"])
    bt_mape = mape(test_aligned["y"], fc_test["yhat"])
    print(f"  Backtest MAE  : {bt_mae:,.0f}")
    print(f"  Backtest MAPE : {bt_mape:.1f}%")

    # --- Full retrain + 30-day future forecast ---
    model_full = build_model()
    model_full.fit(ds_df)
    future_full = model_full.make_future_dataframe(periods=30)
    fc_full = model_full.predict(future_full)

    # Build result DataFrame (future only)
    last_date = ds_df["ds"].max()
    forecast_out = fc_full[fc_full["ds"] > last_date][["ds", "yhat", "yhat_lower", "yhat_upper"]].copy()
    forecast_out.columns = ["date", "predicted", "lower", "upper"]
    forecast_out["predicted"] = forecast_out["predicted"].clip(lower=0)
    forecast_out["lower"] = forecast_out["lower"].clip(lower=0)
    forecast_out["store"] = store

    # Save CSV
    csv_path = OUT / f"forecast_{store.lower()}.csv"
    forecast_out.to_csv(csv_path, index=False)
    print(f"  Saved forecast CSV: {csv_path.name}")

    # --- Plot ---
    fig, ax = plt.subplots(figsize=(14, 5))
    ax.fill_between(fc_full["ds"], fc_full["yhat_lower"].clip(0), fc_full["yhat_upper"].clip(0),
                    alpha=0.3, color="steelblue", label="Confidence interval")
    ax.plot(ds_df["ds"], ds_df["y"], color="black", linewidth=0.6, label="Actual", alpha=0.7)
    ax.plot(fc_full["ds"], fc_full["yhat"].clip(0), color="steelblue", linewidth=1.2, label="Forecast")
    ax.axvline(last_date, color="red", linestyle="--", linewidth=1, label="Forecast start")
    ax.set_title(f"Prophet Forecast — {store}  (MAE={bt_mae:,.0f}, MAPE={bt_mape:.1f}%)")
    ax.set_xlabel("Date")
    ax.set_ylabel("Daily Revenue (₹)")
    ax.legend()
    fig.tight_layout()
    png_path = OUT / f"forecast_{store.lower()}.png"
    fig.savefig(png_path, dpi=100)
    plt.close(fig)
    print(f"  Saved plot     : {png_path.name}")

    # --- Weekday pattern check ---
    pattern = check_weekday_pattern(forecast_out)
    print(f"  Weekday peak   : {pattern['peak_day']}  (Saturday peak ✓={pattern['saturday_is_peak']})")
    print(f"  Weekday low    : {pattern['low_day']}  (Tuesday low ✓={pattern['tuesday_is_low']})")

    return {
        "store": store,
        "mae": bt_mae,
        "mape": bt_mape,
        "saturday_is_peak": pattern["saturday_is_peak"],
        "tuesday_is_low": pattern["tuesday_is_low"],
        "peak_day": pattern["peak_day"],
        "low_day": pattern["low_day"],
    }


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    df_all = load_sales()
    results = []
    for store in STORES:
        results.append(run_store(store, df_all))

    print(f"\n{'='*55}")
    print("BACKTEST SUMMARY")
    print(f"{'='*55}")
    print(f"{'Store':<12} {'MAE':>12} {'MAPE':>8}  {'Sat Peak':>10}  {'Tue Low':>8}")
    print("-" * 55)
    for r in results:
        print(f"{r['store']:<12} {r['mae']:>12,.0f} {r['mape']:>7.1f}%  "
              f"{'✓' if r['saturday_is_peak'] else '✗':>10}  "
              f"{'✓' if r['tuesday_is_low'] else '✗':>8}  "
              f"(peak={r['peak_day']}, low={r['low_day']})")
