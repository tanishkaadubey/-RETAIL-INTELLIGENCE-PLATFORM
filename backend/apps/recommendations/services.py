import httpx
from django.conf import settings


def _base_url() -> str:
    return settings.ML_SERVICE_URL.rstrip("/")


def fetch_store_recommendations(store_id: int) -> tuple[int, dict]:
    with httpx.Client(timeout=60.0) as client:
        resp = client.get(f"{_base_url()}/recommend/{store_id}/")
    return resp.status_code, resp.json()


def generate_store_recommendations(store_id: int) -> tuple[int, dict]:
    with httpx.Client(timeout=120.0) as client:
        resp = client.post(f"{_base_url()}/recommend/{store_id}/generate/")
    return resp.status_code, resp.json()


def fetch_product_recommendations(product_id: int) -> tuple[int, dict]:
    with httpx.Client(timeout=60.0) as client:
        resp = client.get(f"{_base_url()}/recommend/product/{product_id}/")
    return resp.status_code, resp.json()
