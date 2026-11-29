import numpy as np
import pandas as pd
from prophet import Prophet

from .model_store import save_model

# Indian festival holidays 2024-2027 (verify against official calendars for production)
INDIAN_FESTIVALS = pd.DataFrame(
    {
        "holiday": [
            "Diwali", "Diwali", "Diwali", "Diwali", "Diwali",
            "Diwali", "Diwali", "Diwali", "Diwali", "Diwali",
            "Holi", "Holi", "Holi", "Holi",
            "Dussehra", "Dussehra", "Dussehra", "Dussehra",
            "Republic Day", "Republic Day", "Republic Day",
            "Independence Day", "Independence Day", "Independence Day",
        ],
        "ds": pd.to_datetime(
            [
                "2024-10-30", "2024-10-31", "2024-11-01", "2024-11-02", "2024-11-03",
                "2025-10-18", "2025-10-19", "2025-10-20", "2025-10-21", "2025-10-22",
                "2025-03-13", "2025-03-14", "2026-03-03", "2026-03-04",
                "2025-10-01", "2025-10-02", "2026-10-19", "2026-10-20",
                "2025-01-25", "2025-01-26", "2026-01-26",
                "2025-08-14", "2025-08-15", "2026-08-15",
            ]
        ),
        "lower_window": 0,
        "upper_window": 1,
    }
)


def _prepare_daily_df(rows: list[dict]) -> pd.DataFrame:
    df = pd.DataFrame(rows)
    df["ds"] = pd.to_datetime(df["ds"])
    df["y"] = df["y"].astype(float)
    full_range = pd.date_range(df["ds"].min(), df["ds"].max(), freq="D")
    df = df.set_index("ds").reindex(full_range, fill_value=0.0).reset_index()
    df.columns = ["ds", "y"]
    df["ds"] = pd.to_datetime(df["ds"])
    return df


def _build_prophet() -> Prophet:
    return Prophet(
        weekly_seasonality=True,
        yearly_seasonality=True,
        holidays=INDIAN_FESTIVALS,
        seasonality_mode="multiplicative",
        changepoint_prior_scale=0.05,
    )


def compute_accuracy(rows: list[dict], backtest_days: int = 30) -> tuple[float, float]:
    df = _prepare_daily_df(rows)
    if len(df) <= backtest_days + 14:
        raise ValueError("Not enough historical days for backtesting.")

    split_date = df["ds"].max() - pd.Timedelta(days=backtest_days)
    train_df = df[df["ds"] <= split_date].copy()
    test_df = df[df["ds"] > split_date].copy()

    model = _build_prophet()
    model.fit(train_df)
    future = model.make_future_dataframe(periods=backtest_days)
    fc = model.predict(future)
    fc_test = fc[fc["ds"].isin(test_df["ds"])][["ds", "yhat"]].reset_index(drop=True)
    test_aligned = test_df.set_index("ds").reindex(fc_test["ds"]).reset_index()

    actual = test_aligned["y"].values
    predicted = fc_test["yhat"].clip(lower=0).values
    mae = float(np.mean(np.abs(actual - predicted)))
    mask = actual != 0
    mape = float(np.mean(np.abs((actual[mask] - predicted[mask]) / actual[mask])) * 100) if mask.any() else 0.0
    return round(mae, 2), round(mape, 2)


def train_and_forecast(rows: list[dict], store_id: int, days: int = 30) -> tuple[list[dict], float | None]:
    df = _prepare_daily_df(rows)
    model = _build_prophet()
    model.fit(df)
    save_model(model, f"store_{store_id}_prophet.pkl")

    future = model.make_future_dataframe(periods=days)
    fc = model.predict(future)
    last_date = df["ds"].max()
    future_fc = fc[fc["ds"] > last_date][["ds", "yhat", "yhat_lower", "yhat_upper"]]

    results = []
    for _, row in future_fc.iterrows():
        results.append(
            {
                "date": row["ds"].date(),
                "predicted_revenue": round(max(0.0, float(row["yhat"])), 2),
                "lower_bound": round(max(0.0, float(row["yhat_lower"])), 2),
                "upper_bound": round(max(0.0, float(row["yhat_upper"])), 2),
            }
        )
    return results, None
