from fastapi import APIRouter, Depends, HTTPException

from core.fpgrowth_model import generate_rules
from database import (
    SessionLocal,
    fetch_product_recommendations,
    fetch_store_baskets,
    fetch_stored_recommendations,
    get_product,
    get_store,
    save_recommendations,
)
from schemas import (
    ProductRecommendationResponse,
    RecommendationResponse,
    RecommendGenerateResponse,
)

router = APIRouter(prefix="/recommend", tags=["recommendations"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@router.get("/product/{product_id}/", response_model=ProductRecommendationResponse)
@router.get("/product/{product_id}", response_model=ProductRecommendationResponse, include_in_schema=False)
def get_product_recommendations(product_id: int, db=Depends(get_db)):
    product = get_product(db, product_id)
    if not product:
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found.")

    also_bought = fetch_product_recommendations(db, product_id)
    if not also_bought and product["store_id"]:
        rows = fetch_store_baskets(db, product["store_id"])
        rules = generate_rules(rows)
        if rules:
            save_recommendations(db, product["store_id"], rules)
            also_bought = fetch_product_recommendations(db, product_id)

    return {"product_id": product_id, "also_bought": also_bought}


@router.get("/{store_id}/", response_model=RecommendationResponse)
@router.get("/{store_id}", response_model=RecommendationResponse, include_in_schema=False)
def get_store_recommendations(store_id: int, db=Depends(get_db)):
    store = get_store(db, store_id)
    if not store:
        raise HTTPException(status_code=404, detail=f"Store {store_id} not found.")

    rules = fetch_stored_recommendations(db, store_id)
    if not rules:
        rows = fetch_store_baskets(db, store_id)
        if not rows:
            raise HTTPException(status_code=404, detail=f"No sales data found for store {store_id}.")
        rules = generate_rules(rows)
        save_recommendations(db, store_id, rules)

    return {"store_id": store_id, "rules": rules}


@router.post("/{store_id}/generate/", response_model=RecommendGenerateResponse)
@router.post("/{store_id}/generate", response_model=RecommendGenerateResponse, include_in_schema=False)
def generate_store_recommendations(store_id: int, db=Depends(get_db)):
    store = get_store(db, store_id)
    if not store:
        raise HTTPException(status_code=404, detail=f"Store {store_id} not found.")

    rows = fetch_store_baskets(db, store_id)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No sales data found for store {store_id}.")

    rules = generate_rules(rows)
    save_recommendations(db, store_id, rules)
    return {"status": "generated", "rules_saved": len(rules)}
