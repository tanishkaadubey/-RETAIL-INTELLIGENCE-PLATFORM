from fastapi import APIRouter, Depends, HTTPException, Query

from core.prophet_model import compute_accuracy, train_and_forecast
from database import (
    SessionLocal,
    fetch_daily_revenue,
    fetch_stored_forecasts,
    get_store,
    save_forecasts,
)
from schemas import (
    ForecastAccuracyResponse,
    ForecastGenerateResponse,
    ForecastResponse,
)

router = APIRouter(prefix="/forecast", tags=["forecast"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.get("/{store_id}/", response_model=ForecastResponse)
@router.get("/{store_id}", response_model=ForecastResponse, include_in_schema=False)
def get_forecast(store_id: int, days: int = Query(default=30, ge=1, le=90), db=Depends(get_db)):
    store = get_store(db, store_id)
    if not store:
        raise HTTPException(status_code=404, detail=f"Store {store_id} not found.")

    stored = fetch_stored_forecasts(db, store_id, days)
    if len(stored) >= days:
        return {"store_id": store_id, "forecast": stored[:days], "accuracy_mape": None}

    rows = fetch_daily_revenue(db, store_id)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No sales data found for store {store_id}.")

    forecast_points, accuracy_mape = train_and_forecast(rows, store_id=store_id, days=days)
    save_forecasts(db, store_id, forecast_points)
    return {"store_id": store_id, "forecast": forecast_points, "accuracy_mape": accuracy_mape}


@router.post("/{store_id}/generate/", response_model=ForecastGenerateResponse)
@router.post("/{store_id}/generate", response_model=ForecastGenerateResponse, include_in_schema=False)
def generate_forecast(store_id: int, days: int = Query(default=30, ge=1, le=90), db=Depends(get_db)):
    store = get_store(db, store_id)
    if not store:
        raise HTTPException(status_code=404, detail=f"Store {store_id} not found.")

    rows = fetch_daily_revenue(db, store_id)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No sales data found for store {store_id}.")

    forecast_points, _ = train_and_forecast(rows, store_id=store_id, days=days)
    save_forecasts(db, store_id, forecast_points)
    return {"status": "generated", "records_saved": len(forecast_points)}


@router.get("/{store_id}/accuracy/", response_model=ForecastAccuracyResponse)
@router.get("/{store_id}/accuracy", response_model=ForecastAccuracyResponse, include_in_schema=False)
def get_forecast_accuracy(store_id: int, backtest_days: int = Query(default=30, ge=7, le=90), db=Depends(get_db)):
    store = get_store(db, store_id)
    if not store:
        raise HTTPException(status_code=404, detail=f"Store {store_id} not found.")

    rows = fetch_daily_revenue(db, store_id)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No sales data found for store {store_id}.")

    try:
        mae, mape = compute_accuracy(rows, backtest_days=backtest_days)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {"store_id": store_id, "mae": mae, "mape": mape, "backtest_days": backtest_days}
