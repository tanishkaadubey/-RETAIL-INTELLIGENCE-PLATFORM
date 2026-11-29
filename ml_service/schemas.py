from datetime import date
from pydantic import BaseModel


class ForecastPoint(BaseModel):
    date: date
    predicted_revenue: float
    lower_bound: float
    upper_bound: float


class ForecastResponse(BaseModel):
    store_id: int
    forecast: list[ForecastPoint]
    accuracy_mape: float | None = None


class ForecastGenerateResponse(BaseModel):
    status: str
    records_saved: int


class ForecastAccuracyResponse(BaseModel):
    store_id: int
    mae: float
    mape: float
    backtest_days: int


class RecommendationRule(BaseModel):
    antecedent_id: int
    antecedent: str
    consequent_id: int
    consequent: str
    support: float
    confidence: float
    lift: float


class RecommendationResponse(BaseModel):
    store_id: int
    rules: list[RecommendationRule]


class AlsoBoughtItem(BaseModel):
    product_id: int
    name: str
    confidence: float
    lift: float


class ProductRecommendationResponse(BaseModel):
    product_id: int
    also_bought: list[AlsoBoughtItem]


class RecommendGenerateResponse(BaseModel):
    status: str
    rules_saved: int
